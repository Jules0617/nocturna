import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { WORKSPACE_DIR, slugify } from "@/lib/nocturna-server";
import { chatLLM, listModels, type LLMMessage } from "@/lib/free-llm";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_MISSION_CHARS = 2000;
const MAX_FILES = 8;
const MAX_FILE_BYTES = 300 * 1024;
const MAX_DEPTH = 3;

interface GeneratedFile {
  path: string;
  content: string;
}

interface GeneratedProject {
  name: string;
  description: string;
  entry: string;
  files: GeneratedFile[];
}

const MAX_TOTAL_CONTENT = 400 * 1024; // cap global du contenu renvoyé au client
const MAX_SINGLE_CONTENT = 60 * 1024; // cap par fichier quand le cap global est dépassé

const SYSTEM_PROMPT = `Nocturna est un agent IA codeur qui génère des projets complets.
Tu DOIS retourner UNIQUEMENT un JSON valide, sans texte avant ni après, au format exact :
{"name": "slug-court", "description": "une phrase", "entry": "index.html", "files": [{"path":"index.html","content":"..."}]}

Règles impératives :
- Site web : HTML + CSS (+ JS) moderne et BEAU. Design system : variables CSS, dégradés, responsive, dark-mode, typographie soignée (Google Fonts si besoin). Tout inline ou fichiers locaux. IMPORTANT : code COMPACT (CSS minifié ou très dense), maximum ~150 lignes.
- Algorithme : un fichier .py propre, commenté, avec exemples d'usage + README.md.
- API : app.py (Flask) ou server.js (Node) + README.md.
- Maximum 8 fichiers, maximum 300 Ko par fichier.
- Pas de CDN externe (seule exception : Google Fonts).
- "name" : slug court en minuscules (lettre/chiffres/underscores), "entry" : point d'entrée du projet.
Retourne UNIQUEMENT le JSON, rien d'autre.`;

const META_PROMPT = `Tu es Nocturna, un agent qui planifie des projets de code.
Retourne UNIQUEMENT un petit JSON valide (sans texte autour, sans fences) :
{"name": "slug-court", "description": "une phrase", "entry": "index.html", "files": [{"path": "index.html", "role": "rôle du fichier en une phrase"}]}
Règles : maximum 4 fichiers ; pour un site web : index.html (avec CSS inline dans <style>) + éventuellement style.css ou script.js ; pour un algorithme : solution.py + README.md ; pour une API : app.py ou server.js + README.md.
Retourne UNIQUEMENT le JSON.`;

const FILE_PROMPT = `Tu es Nocturna, un agent qui écrit du code de qualité.
Écris UNIQUEMENT le contenu brut et COMPLET du fichier demandé, sans explication, sans fences markdown, sans texte avant ni après.
Contraintes : code moderne, propre et BEAU ; site web = HTML+CSS(+JS) avec design soigné (variables CSS, responsive, dark-mode, dégradés, Google Fonts si besoin, tout inline dans le HTML si possible) ; code compact mais complet ; pas de CDN externe (Google Fonts accepté).`;

/* --------------------------- Extraction JSON --------------------------- */

function stripCodeFences(raw: string): string {
  return raw
    .replace(/```(?:json)?\s*([\s\S]*?)```/gi, "$1")
    .replace(/```(?:json)?\s*/gi, "")
    .trim();
}

function extractJson(raw: string): string | null {
  const cleaned = stripCodeFences(raw);
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first === -1 || last === -1 || last <= first) return null;
  let candidate = cleaned.slice(first, last + 1);
  try {
    JSON.parse(candidate);
    return candidate;
  } catch {
    // Nettoyage des virgules traînantes puis nouvel essai.
    const fixed = candidate.replace(/,\s*([}\]])/g, "$1");
    try {
      JSON.parse(fixed);
      return fixed;
    } catch {
      return null;
    }
  }
}

/** Retire d'éventuelles fences markdown autour d'une réponse "code brut". */
function cleanRawCode(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```[a-zA-Z0-9]*\s*\n([\s\S]*?)\n```\s*$/);
  return fenced ? fenced[1] : trimmed;
}

/** Génère un projet : essai JSON complet, puis fallback planification + fichiers. */
async function generateProject(
  mission: string,
  improve: boolean,
  model: string | undefined,
  fallbackSlug: string
): Promise<{ project: GeneratedProject; provider: string; model: string }> {
  const baseMessages: LLMMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: improve
        ? `${mission}\n\n(Contexte : c'est une passe d'amélioration d'un projet existant. Génère la version complète et améliorée.)`
        : mission,
    },
  ];

  let provider = "";
  let usedModel = "";

  /* --- Voie 1 : JSON complet en une seule réponse (+ 1 retry) --- */
  for (let attempt = 0; attempt < 2; attempt++) {
    const gen = await chatLLM(
      attempt === 0
        ? baseMessages
        : [
            ...baseMessages,
            {
              role: "user",
              content:
                "Ton retour n'était pas un JSON valide. Retourne UNIQUEMENT le JSON, sans texte ni fences markdown. Code compact.",
            },
          ],
      { model, maxTokens: 8192, temperature: attempt === 0 ? 0.7 : 0.4 }
    );
    provider = gen.provider;
    usedModel = gen.model;

    const candidate = extractJson(gen.content);
    if (candidate) {
      try {
        const parsed = coerceProject(JSON.parse(candidate), fallbackSlug);
        if (parsed && gen.truncated !== true) return { project: parsed, provider, model: usedModel };
        // Même parseable : si tronqué, le JSON est incomplet → on retente via fallback.
        if (parsed && !gen.truncated) return { project: parsed, provider, model: usedModel };
      } catch {
        /* on continue */
      }
    }
    if (!gen.truncated) break; // réponse complète mais inexploitable → le retry JSON ne suffira pas toujours
  }

  /* --- Voie 2 (fallback) : planification puis génération fichier par fichier --- */
  const meta = await chatLLM(
    [
      { role: "system", content: META_PROMPT },
      { role: "user", content: mission },
    ],
    { model, maxTokens: 1024, temperature: 0.5 }
  );
  provider = meta.provider;
  usedModel = meta.model;

  const metaCandidate = extractJson(meta.content);
  if (!metaCandidate) {
    throw new Error("le modèle n'a pas réussi à planifier le projet (JSON de planification invalide).");
  }
  const metaObj = JSON.parse(metaCandidate) as Record<string, unknown>;
  const rawFiles = Array.isArray(metaObj.files) ? metaObj.files : [];
  const plan: Array<{ path: string; role: string }> = [];
  for (const f of rawFiles.slice(0, 4)) {
    if (typeof f !== "object" || f === null) continue;
    const entry = f as Record<string, unknown>;
    const p = typeof entry.path === "string" ? entry.path : "";
    if (!p) continue;
    plan.push({
      path: p,
      role: typeof entry.role === "string" ? entry.role : "fichier du projet",
    });
  }
  if (plan.length === 0) {
    plan.push({ path: "index.html", role: "page principale du projet" });
  }

  const name = typeof metaObj.name === "string" && metaObj.name.trim() ? metaObj.name.trim() : fallbackSlug;
  const description =
    typeof metaObj.description === "string" && metaObj.description.trim()
      ? metaObj.description.trim()
      : "Projet généré par Nocturna.";
  const entry =
    typeof metaObj.entry === "string" && metaObj.entry.trim() ? metaObj.entry.trim() : plan[0].path;

  const files: GeneratedFile[] = [];
  for (const item of plan) {
    const fileGen = await chatLLM(
      [
        { role: "system", content: FILE_PROMPT },
        {
          role: "user",
          content: `Mission : ${mission}\nProjet : ${name}\nFichier à écrire : ${item.path}\nRôle : ${item.role}\n\nÉcris UNIQUEMENT le contenu brut complet de ce fichier.`,
        },
      ],
      { model, maxTokens: 8192, temperature: 0.7 }
    );
    const content = cleanRawCode(fileGen.content);
    if (content) files.push({ path: item.path, content });
  }

  if (files.length === 0) {
    throw new Error("aucun fichier n'a pu être généré (réponses vides).");
  }

  return {
    project: {
      name: slugify(name),
      description: description.slice(0, 300),
      entry,
      files,
    },
    provider,
    model: usedModel,
  };
}

function coerceProject(parsed: unknown, fallbackSlug: string): GeneratedProject | null {
  if (typeof parsed !== "object" || parsed === null) return null;
  const obj = parsed as Record<string, unknown>;
  const rawFiles = obj.files;
  if (!Array.isArray(rawFiles) || rawFiles.length === 0) return null;

  const files: GeneratedFile[] = [];
  for (const f of rawFiles.slice(0, MAX_FILES)) {
    if (typeof f !== "object" || f === null) continue;
    const entry = f as Record<string, unknown>;
    const p = typeof entry.path === "string" ? entry.path : "";
    const c = typeof entry.content === "string" ? entry.content : "";
    if (!p || !c) continue;
    files.push({ path: p, content: c });
  }
  if (files.length === 0) return null;

  const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : fallbackSlug;
  const description =
    typeof obj.description === "string" && obj.description.trim()
      ? obj.description.trim()
      : "Projet généré par Nocturna.";
  const entry =
    typeof obj.entry === "string" && obj.entry.trim() ? obj.entry.trim() : files[0].path;

  return { name: slugify(name), description: description.slice(0, 300), entry, files };
}

/* --------------------------- Écriture fichiers --------------------------- */

/** Sanitise un chemin relatif : pas de "..", pas d'absolu, max 3 niveaux. */
function safeRelPath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!normalized || normalized.includes("\0") || normalized.includes("..")) return null;
  const segments = normalized.split("/").filter((s) => s && s !== "." && s !== "..");
  if (segments.length === 0 || segments.length > MAX_DEPTH) return null;
  for (const seg of segments) {
    if (!/^[A-Za-z0-9._-]+$/.test(seg)) return null;
  }
  return segments.join("/");
}

/** Trouve un nom de dossier libre : name, name_2, name_3... */
function resolveTargetDir(baseName: string): { dir: string; name: string } {
  let candidate = baseName;
  let counter = 2;
  let dir = path.join(WORKSPACE_DIR, baseName);
  while (fs.existsSync(dir)) {
    candidate = `${baseName}_${counter}`;
    dir = path.join(WORKSPACE_DIR, candidate);
    counter++;
  }
  return { dir, name: candidate };
}

function writeProjectFiles(projectDir: string, files: GeneratedFile[]): number {
  let written = 0;
  for (const file of files) {
    const rel = safeRelPath(file.path);
    if (!rel) continue;
    const content =
      file.content.length > MAX_FILE_BYTES ? file.content.slice(0, MAX_FILE_BYTES) : file.content;
    const abs = path.resolve(projectDir, rel);
    if (!abs.startsWith(path.resolve(projectDir) + path.sep)) continue;
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
    written++;
  }
  return written;
}

/** Incrémente la version d'un nom de projet : cafe_parisien → cafe_parisien_v2 → _v3... */
function nextVersionName(prevName: string): string {
  const m = prevName.match(/^(.*)_v(\d+)$/);
  if (m) return `${m[1]}_v${parseInt(m[2], 10) + 1}`;
  return `${prevName}_v2`;
}

/* --------------------------- Log JSONL --------------------------- */

function appendAgentLog(entry: Record<string, unknown>): void {
  try {
    fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
    fs.appendFileSync(
      path.join(WORKSPACE_DIR, "_agent_log.jsonl"),
      JSON.stringify(entry) + "\n",
      "utf8"
    );
  } catch {
    /* best-effort, silencieux */
  }
}

/* --------------------------- Route handlers --------------------------- */

export async function GET() {
  const models = await listModels();
  return NextResponse.json({ models });
}

export async function POST(request: NextRequest) {
  const started = Date.now();

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const mission = typeof body.mission === "string" ? body.mission.trim() : "";
  const improve = body.improve === true;
  const model =
    typeof body.model === "string" && body.model.trim() ? body.model.trim() : undefined;
  const clientName = typeof body.name === "string" && body.name.trim() ? slugify(body.name) : null;
  const clientEntry = typeof body.entry === "string" && body.entry.trim() ? body.entry.trim() : null;

  // Fichiers fournis par le client (source de vérité en improve, le workspace peut être vide).
  const clientFiles: GeneratedFile[] = [];
  if (Array.isArray(body.files)) {
    for (const f of body.files.slice(0, MAX_FILES)) {
      if (typeof f !== "object" || f === null) continue;
      const entry = f as Record<string, unknown>;
      const rel = typeof entry.path === "string" ? safeRelPath(entry.path) : null;
      const content = typeof entry.content === "string" ? entry.content : "";
      if (rel && content) clientFiles.push({ path: rel, content });
    }
  }

  if (!mission) {
    return NextResponse.json(
      { error: "Mission vide : décris ce que tu veux construire." },
      { status: 400 }
    );
  }
  if (mission.length > MAX_MISSION_CHARS) {
    return NextResponse.json(
      { error: `Mission trop longue (max ${MAX_MISSION_CHARS} caractères).` },
      { status: 400 }
    );
  }

  const fallbackSlug = slugify(mission.slice(0, 60));
  const useClientFiles = improve && clientFiles.length > 0;

  try {
    /* --- Source du projet : fichiers client (improve) ou génération LLM --- */
    let parsed: GeneratedProject;
    let genProvider = "client";
    let genModel = "fichiers-client";

    if (useClientFiles) {
      const baseName = clientName ? nextVersionName(clientName) : nextVersionName(fallbackSlug);
      const entry =
        clientEntry && clientFiles.some((f) => f.path === clientEntry)
          ? clientEntry
          : (clientFiles.find((f) => f.path.toLowerCase().endsWith(".html"))?.path ??
            clientFiles[0].path);
      parsed = {
        name: baseName,
        description: `Version améliorée — ${mission.slice(0, 250)}`,
        entry,
        files: clientFiles,
      };
    } else {
      const generated = await generateProject(mission, improve, model, fallbackSlug);
      parsed = generated.project;
      genProvider = generated.provider;
      genModel = generated.model;
    }

    /* --- Écriture des fichiers (best-effort en mode fichiers client) --- */
    let written = 0;
    let targetDir: string | null = null;
    let finalName = parsed.name;
    try {
      const target = resolveTargetDir(parsed.name);
      targetDir = target.dir;
      finalName = target.name;
      fs.mkdirSync(targetDir, { recursive: true });
      written = writeProjectFiles(targetDir, parsed.files);
    } catch {
      /* Workspace indisponible (Vercel éphémère) : on continue, le client a le contenu. */
    }

    if (!useClientFiles && written === 0 && targetDir) {
      fs.rmSync(targetDir, { recursive: true, force: true });
      return NextResponse.json(
        { error: "Aucun fichier valide n'a été généré (chemins invalides ?). Réessaie." },
        { status: 502 }
      );
    }

    /* --- Revue (improve=true) : les corrections sont fusionnées dans parsed.files --- */
    if (improve) {
      try {
        const filesSummary = parsed.files
          .filter((f) => safeRelPath(f.path))
          .slice(0, MAX_FILES)
          .map((f) => `--- ${f.path} ---\n${f.content.slice(0, 8000)}`)
          .join("\n\n");

        const review = await chatLLM(
          [
            {
              role: "system",
              content:
                'Tu es un reviewer de code senior. On te donne les fichiers d\'un projet. Corrige les bugs, améliore le design, la lisibilité et la performance. Réponds UNIQUEMENT avec un JSON valide : {"files": [{"path": "...", "content": "..."}]} contenant UNIQUEMENT les fichiers que tu modifies ou ajoutes, avec le contenu COMPLET de chaque fichier modifié.',
            },
            {
              role: "user",
              content: `Mission : ${mission}\n\nFichiers actuels :\n\n${filesSummary}`,
            },
          ],
          { model, maxTokens: 8192, temperature: 0.5 }
        );

        const reviewCandidate = extractJson(review.content);
        if (reviewCandidate) {
          const reviewParsed = JSON.parse(reviewCandidate) as Record<string, unknown>;
          if (Array.isArray(reviewParsed.files)) {
            const corrections: GeneratedFile[] = [];
            for (const f of reviewParsed.files.slice(0, MAX_FILES)) {
              if (typeof f !== "object" || f === null) continue;
              const entry = f as Record<string, unknown>;
              const rel = typeof entry.path === "string" ? safeRelPath(entry.path) : null;
              const content = typeof entry.content === "string" ? entry.content : "";
              if (rel && content) corrections.push({ path: rel, content });
            }
            // Fusion : remplace le contenu des fichiers existants, ajoute les nouveaux.
            for (const c of corrections) {
              const existing = parsed.files.find((f) => f.path === c.path);
              if (existing) existing.content = c.content;
              else parsed.files.push(c);
            }
            if (targetDir) {
              try {
                writeProjectFiles(targetDir, corrections);
              } catch {
                /* best-effort */
              }
            }
          }
        }
      } catch {
        /* La revue est best-effort : on garde le projet courant. */
      }
    }

    /* --- Réponse : fichiers avec contenu (caps de sécurité) --- */
    const finalFiles = parsed.files.slice(0, MAX_FILES).map((f) => ({
      path: f.path,
      content: f.content,
      size: Buffer.byteLength(f.content, "utf8"),
    }));
    const totalBytes = finalFiles.reduce((acc, f) => acc + f.size, 0);
    const includeAll = totalBytes <= MAX_TOTAL_CONTENT;
    const filesOut = finalFiles.map((f) => ({
      path: f.path,
      size: f.size,
      content: includeAll || f.size <= MAX_SINGLE_CONTENT ? f.content : null,
    }));

    const previewable = parsed.entry.toLowerCase().endsWith(".html");
    const durationMs = Date.now() - started;

    appendAgentLog({
      ts: new Date().toISOString(),
      mission: mission.slice(0, 200),
      name: finalName,
      provider: genProvider,
      durationMs,
    });

    return NextResponse.json({
      ok: true,
      project: {
        name: finalName,
        description: parsed.description,
        entry: parsed.entry,
        files: filesOut,
        previewable,
      },
      provider: genProvider,
      model: genModel,
      durationMs,
      improved: improve,
    });
  } catch (err) {
    const message = (err as Error).message || "Erreur inconnue.";
    appendAgentLog({
      ts: new Date().toISOString(),
      mission: mission.slice(0, 200),
      name: fallbackSlug,
      provider: "error",
      durationMs: Date.now() - started,
      error: message.slice(0, 300),
    });
    return NextResponse.json({ error: `Échec de la mission : ${message}` }, { status: 502 });
  }
}
