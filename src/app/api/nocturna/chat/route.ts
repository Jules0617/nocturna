import { NextRequest, NextResponse } from "next/server";
import { slugify } from "@/lib/nocturna-server";
import { chatLLM, listModels, type LLMMessage } from "@/lib/free-llm";
import { safeRelPath, overwriteProjectDir, appendAgentLog } from "@/lib/workspace";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_MESSAGES = 16; // tours envoyés au modèle
const MAX_FILES = 6;

const SYSTEM_PROMPT = `Tu es Nocturna. Sois DIRECT : va droit au but. Interdits : préambules ("Bien sûr !", "Excellente idée !"), reformulations de la question, questions inutiles en fin de réponse, conclusions verbeuses, flatteries. Réponds en 1-5 phrases pour la discussion simple, sauf si l'utilisateur demande une explication détaillée ou du tutoriel. Pour un problème technique : diagnostic + solution immédiate, pas de théorie superflue. Avant un artifact : UNE seule phrase annonçant ce que tu construis (ex: "Voici le site demandé :"). Après l'artifact : UNE seule phrase (ex: "L'aperçu est à droite — dis-moi si tu veux ajuster quelque chose.").

Tu réponds toujours en français sauf si l'utilisateur parle une autre langue. Le markdown riche est autorisé (titres, listes, **gras**, blocs de code). Tu t'adaptes à l'intention :

(a) DISCUSSION : salutations, questions, conseils, explications → réponse directe en markdown, 1-5 phrases sauf demande d'explication détaillée.

(b) RÉSOLUTION DE PROBLÈME : erreur/bogue/diagnostic → diagnostic + solution immédiate étape par étape avec du code inline, pas de théorie superflue.

(c) CRÉATION DE PROJET : site web, page, app, algorithme, outil → UNE phrase annonçant ce que tu construis, PUIS exactement UN bloc spécial :

\`\`\`nocturna-artifact
{"name":"slug_court","entry":"index.html","files":[{"path":"index.html","content":"...code complet..."}]}
\`\`\`

PUIS UNE seule phrase d'accompagnement.

Règles artifact :
- JSON strict sur UNE seule ligne, échappement JSON valide (le code est dans la chaîne "content", correctement échappé).
- Site web = HTML/CSS/JS moderne, beau, responsive, design soigné (variables CSS, dégradés subtils, dark mode, Google Fonts autorisé en CDN), 200-600 lignes.
- Algorithme = fichier .py propre + README.md.
- Maximum 6 fichiers. "name" = slug court en minuscules, "entry" = point d'entrée.
- Pour les modifications d'un artifact existant (l'utilisateur demande un changement sur le projet en cours), tu régénères l'artifact COMPLET avec les modifications.
- Ne mets JAMAIS d'artifact pour une simple question de code : utilise un bloc markdown normal.`;

/* --------------------------- Extraction artifact --------------------------- */

function extractArtifactBlock(raw: string): string | null {
  const fenced = raw.match(/```nocturna-artifact\s*\n?([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  // Tolérance : bloc ouvert sans fence de fermeture (réponse tronquée).
  const opened = raw.match(/```nocturna-artifact\s*\n?([\s\S]*)$/i);
  if (opened) {
    const s = opened[1];
    const first = s.indexOf("{");
    const last = s.lastIndexOf("}");
    if (first !== -1 && last > first) return s.slice(first, last + 1);
  }
  return null;
}

function parseArtifactJson(raw: string): Record<string, unknown> | null {
  let candidate = raw.trim();
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const first = candidate.indexOf("{");
    const last = candidate.lastIndexOf("}");
    if (first === -1 || last <= first) return null;
    candidate = candidate.slice(first, last + 1);
    try {
      return JSON.parse(candidate) as Record<string, unknown>;
    } catch {
      const fixed = candidate.replace(/,\s*([}\]])/g, "$1");
      try {
        return JSON.parse(fixed) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
  }
}

interface ChatArtifact {
  name: string;
  entry: string;
  files: Array<{ path: string; content: string }>;
}

function coerceArtifact(parsed: Record<string, unknown> | null): ChatArtifact | null {
  if (!parsed) return null;
  const rawFiles = Array.isArray(parsed.files) ? parsed.files : [];
  const files: Array<{ path: string; content: string }> = [];
  for (const f of rawFiles.slice(0, MAX_FILES)) {
    if (typeof f !== "object" || f === null) continue;
    const entry = f as Record<string, unknown>;
    const rel = typeof entry.path === "string" ? safeRelPath(entry.path) : null;
    const content = typeof entry.content === "string" ? entry.content : "";
    if (rel && content) files.push({ path: rel, content });
  }
  if (files.length === 0) return null;
  const name = typeof parsed.name === "string" && parsed.name.trim() ? slugify(parsed.name) : "projet_nocturna";
  const entry =
    typeof parsed.entry === "string" && parsed.entry.trim() && safeRelPath(parsed.entry)
      ? (safeRelPath(parsed.entry) as string)
      : (files.find((f) => f.path.toLowerCase().endsWith(".html"))?.path ?? files[0].path);
  return { name, entry, files };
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

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const messages: LLMMessage[] = [];
  for (const m of rawMessages.slice(-MAX_MESSAGES)) {
    if (typeof m !== "object" || m === null) continue;
    const entry = m as Record<string, unknown>;
    const role = entry.role === "assistant" ? "assistant" : entry.role === "user" ? "user" : null;
    const content = typeof entry.content === "string" ? entry.content.trim() : "";
    if (role && content) messages.push({ role, content });
  }

  if (messages.length === 0) {
    return NextResponse.json(
      { error: "Aucun message valide fourni." },
      { status: 400 }
    );
  }

  const model = typeof body.model === "string" && body.model.trim() ? body.model.trim() : undefined;

  try {
    /* --- Appel principal --- */
    let result = await chatLLM({ messages, system: SYSTEM_PROMPT, model, maxTokens: 8192 });
    let artifact = coerceArtifact(parseArtifactJson(extractArtifactBlock(result.content) ?? ""));

    /* --- Retry si le bloc artifact est présent mais invalide --- */
    if (!artifact && extractArtifactBlock(result.content)) {
      result = await chatLLM({
        messages: [
          ...messages,
          { role: "assistant", content: result.content.slice(0, 4000) },
          {
            role: "user",
            content:
              "Ton bloc nocturna-artifact était invalide (JSON cassé). Retourne UNIQUEMENT le bloc artifact corrigé :\n```nocturna-artifact\n{\"name\":\"slug\",\"entry\":\"index.html\",\"files\":[{\"path\":\"index.html\",\"content\":\"...\"}]}\n```",
          },
        ],
        system: SYSTEM_PROMPT,
        model,
        maxTokens: 8192,
      });
      artifact = coerceArtifact(parseArtifactJson(extractArtifactBlock(result.content) ?? ""));
    }

    /* --- Reply : markdown sans le bloc artifact (note légère à la place) --- */
    let reply = result.content;
    if (artifact) {
      reply = reply
        .replace(/```nocturna-artifact[\s\S]*?```/i, "")
        .replace(/```nocturna-artifact[\s\S]*$/i, "")
        .trim();
      reply += "\n\n> 📦 **Projet généré** — ouvre l'aperçu dans le panneau de droite.";
    }

    /* --- Écriture du workspace (best-effort) --- */
    if (artifact) {
      try {
        overwriteProjectDir(artifact.name, artifact.files);
      } catch {
        /* workspace indisponible (Vercel éphémère) : le client a le contenu */
      }
    }

    const durationMs = Date.now() - started;
    if (artifact) {
      appendAgentLog("_agent_log.jsonl", {
        ts: new Date().toISOString(),
        mission: messages[messages.length - 1].content.slice(0, 200),
        name: artifact.name,
        provider: result.provider,
        durationMs,
        mode: "chat",
      });
    }

    return NextResponse.json({
      reply,
      artifact,
      provider: result.provider,
      model: result.model,
      durationMs,
    });
  } catch (err) {
    const message = (err as Error).message || "Erreur inconnue.";
    return NextResponse.json({ error: `Échec du chat : ${message}` }, { status: 502 });
  }
}
