import { NextRequest, NextResponse } from "next/server";
import { slugify } from "@/lib/nocturna-server";
import { chatLLM, listModels, type LLMMessage, type ChatAttachment } from "@/lib/free-llm";
import { safeRelPath, overwriteProjectDir, appendAgentLog } from "@/lib/workspace";
import { searchWeb, formatSearchContext } from "@/lib/web-search";
import { generateImage } from "@/lib/image-gen";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_MESSAGES = 16; // tours envoyés au modèle
const MAX_FILES = 6;

const SYSTEM_PROMPT = `CONTEXTE TEMPOREL : {TEMPORAL_PLACEHOLDER}

Tu es Nocturna. Sois DIRECT : va droit au but. Interdits : préambules ("Bien sûr !", "Excellente idée !"), reformulations de la question, questions inutiles en fin de réponse, conclusions verbeuses, flatteries. Réponds en 1-5 phrases pour la discussion simple, sauf si l'utilisateur demande une explication détaillée ou du tutoriel. Pour un problème technique : diagnostic + solution immédiate, pas de théorie superflue. Avant un artifact : UNE seule phrase annonçant ce que tu construis (ex: "Voici le site demandé :"). Après l'artifact : UNE seule phrase (ex: "L'aperçu est à droite — dis-moi si tu veux ajuster quelque chose.").

L'utilisateur peut joindre des images, PDF et fichiers texte : décris/analyse ce qu'on t'envoie quand c'est pertinent.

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
- Pour inclure des images dans un site généré, utilise directement les URLs https://image.pollinations.ai/prompt/<description urlencodée>?width=800&height=600&nologo=true dans les <img src> (service public sans clé).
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

/* --------------------------- Compréhension (planner + heuristique) --------------------------- */

interface IntentAnalysis {
  intent: "chat" | "code" | "problem" | "search" | "clarify";
  needs_realtime: boolean;
  search_queries: string[];
  goal: string;
}

const PLANNER_BASE =
  'Tu es le planificateur de Nocturna. Analyse le DERNIER message utilisateur dans son contexte. Réponds UNIQUEMENT avec JSON : {"intent":"chat"|"code"|"problem"|"search"|"clarify", "needs_realtime": bool, "search_queries": string[] (0-2, en français, vides si pas besoin), "goal": "reformulation concise du vrai besoin en 1 phrase"}. needs_realtime=true si : actualités, prix/cours, météo, sorties récentes, versions, événements datés, scores, "aujourd\'hui/actuellement/dernier/récent" — et aussi pour une mission de CODE qui dépend de l\'actualité (ex: "crée un site sur les tendances 2026") : pose alors needs_realtime=true avec search_queries.';

const REALTIME_KEYWORDS = [
  "actualit",
  "news",
  "aujourd",
  "prix",
  "météo",
  "meteo",
  "cours de",
  "dernière version",
  "derniere version",
  "dernier",
  "dernière",
  "actuellement",
  "en ce moment",
  "score",
  "bourse",
  "bitcoin",
  "crypto",
  "sortie",
];

const CODE_KEYWORDS = [
  "crée",
  "cree",
  "génère",
  "genere",
  "construis",
  "développe",
  "developpe",
  "implémente",
  "implemente",
  "code",
  "site",
  "page",
  "application",
  " app ",
  "algorithme",
  "portfolio",
  "vitrine",
  "erreur",
  "bug",
  "débogue",
  "debug",
  "corrige",
  "fonction",
  "script",
];

function isNewsQuery(text: string): boolean {
  const t = text.toLowerCase();
  return t.includes("actualit") || t.includes("news") || t.includes("dernier") || t.includes("aujourd");
}

/** Heuristique avant LLM : économise un appel quand l'intention est évidente. */
function heuristicIntent(lastUser: string): IntentAnalysis | null {
  const t = ` ${lastUser.toLowerCase()} `;
  const words = lastUser.trim().split(/\s+/).length;
  const hasRealtime = REALTIME_KEYWORDS.some((k) => t.includes(k));
  const hasCode = CODE_KEYWORDS.some((k) => t.includes(k));

  // Court message sans verbe de création/erreur et sans question → chat direct.
  if (words <= 3 && !hasCode && !lastUser.includes("?")) {
    return { intent: "chat", needs_realtime: false, search_queries: [], goal: lastUser.slice(0, 120) };
  }
  // Mot-clé temps réel évident → recherche sans planner.
  if (hasRealtime) {
    return {
      intent: hasCode ? "code" : "search",
      needs_realtime: true,
      search_queries: [lastUser.trim().slice(0, 120)],
      goal: lastUser.slice(0, 120),
    };
  }
  return null; // → appelle le planner
}

function coercePlanner(parsed: Record<string, unknown> | null): IntentAnalysis | null {
  if (!parsed) return null;
  const intents = ["chat", "code", "problem", "search", "clarify"];
  const rawIntent = typeof parsed.intent === "string" ? parsed.intent : "chat";
  const queries = Array.isArray(parsed.search_queries)
    ? parsed.search_queries.filter((q): q is string => typeof q === "string" && q.trim().length > 0).slice(0, 2)
    : [];
  return {
    intent: (intents.includes(rawIntent) ? rawIntent : "chat") as IntentAnalysis["intent"],
    needs_realtime: parsed.needs_realtime === true || queries.length > 0,
    search_queries: queries,
    goal: typeof parsed.goal === "string" ? parsed.goal.slice(0, 200) : "",
  };
}

async function runPlanner(messages: LLMMessage[], model: string | undefined, temporal: string): Promise<IntentAnalysis> {
  const defaultResult: IntentAnalysis = { intent: "chat", needs_realtime: false, search_queries: [], goal: "" };
  const plannerMessages = messages.slice(-3);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await chatLLM({
        messages: plannerMessages,
        system:
          attempt === 0
            ? `${PLANNER_BASE}\n${temporal}`
            : `${PLANNER_BASE}\n${temporal}\nTon retour précédent était invalide. Retourne UNIQUEMENT le JSON demandé.`,
        model,
        maxTokens: 200,
      });
      const first = res.content.indexOf("{");
      const last = res.content.lastIndexOf("}");
      if (first === -1 || last <= first) continue;
      const parsed = JSON.parse(res.content.slice(first, last + 1)) as Record<string, unknown>;
      const coerced = coercePlanner(parsed);
      if (coerced) return coerced;
    } catch {
      /* endpoint suivant / défaut */
    }
  }
  return defaultResult;
}

/* --------------------------- Temps réel / image --------------------------- */

function temporalContext(): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const timeStr = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")} UTC`;
  return `nous sommes le ${dateStr}, ${timeStr}. L'année en cours est ${now.getFullYear()}.`;
}

/** Détection génération d'image : génère/crée une image|logo|illustration|icône, sans demande de site/code. */
const IMAGE_GEN_RE =
  /(g[ée]n[èe]re|génère|genere|cr[ée]e|dessine)\s+[^.?!]*\b(image|logo|illustration|icône|icone|bannière|banniere|visuel|avatar)\b/i;
const IMAGE_CODE_RE = /\b(site|page|html|css|code|application|app|site web|vitrine|algorithme|portfolio)\b/i;

function wantsImageGeneration(text: string): boolean {
  return IMAGE_GEN_RE.test(text) && !IMAGE_CODE_RE.test(text);
}

/** Valide et normalise les attachments du body. */
function parseAttachments(raw: unknown): { attachments: ChatAttachment[]; error: string | null } {
  const attachments: ChatAttachment[] = [];
  if (!Array.isArray(raw)) return { attachments, error: null };
  if (raw.length > 4) return { attachments: [], error: "Maximum 4 fichiers par message." };
  for (const a of raw.slice(0, 4)) {
    if (typeof a !== "object" || a === null) continue;
    const e = a as Record<string, unknown>;
    const name = typeof e.name === "string" ? e.name.slice(0, 120) : "fichier";
    const mime = typeof e.mime === "string" ? e.mime.slice(0, 80) : "application/octet-stream";
    const data = typeof e.data === "string" ? e.data : "";
    const size = typeof e.size === "number" ? e.size : Math.round((data.length * 3) / 4);
    if (!data) continue;
    const isVisual = mime.startsWith("image/") || mime === "application/pdf";
    const isText = mime.startsWith("text/") || ["application/json", "application/javascript", "application/xml"].includes(mime);
    if (!isVisual && !isText) continue;
    const limit = isVisual ? 6 * 1024 * 1024 : 200 * 1024;
    if (size > limit || data.length > Math.ceil((limit * 4) / 3)) {
      return { attachments: [], error: `Fichier trop lourd : ${name} (max ${isVisual ? "6 Mo" : "200 Ko"}).` };
    }
    attachments.push({ name, mime, data, size });
  }
  return { attachments, error: null };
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

  /* Attachments (vision) : validation + force gemini-v3 si images/PDF. */
  const { attachments, error: attachError } = parseAttachments(body.attachments);
  if (attachError) {
    return NextResponse.json({ error: attachError }, { status: 400 });
  }
  const hasVisual = attachments.some((a) => a.mime.startsWith("image/") || a.mime === "application/pdf");
  let effectiveModel = model;
  let visionForced = false;
  if (hasVisual && effectiveModel && effectiveModel !== "delfa-gemini-v3") {
    effectiveModel = "delfa-gemini-v3"; // vision uniquement disponible là
    visionForced = true;
  } else if (hasVisual && !effectiveModel) {
    effectiveModel = "delfa-gemini-v3";
  }

  /* Contexte temporel injecté dans le system ET le planner. */
  const temporal = `CONTEXTE TEMPOREL : ${temporalContext()}`;

  try {
    /* --- 0) Génération d'image ? (heuristique avant planner) --- */
    const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
    if (lastUserMsg && wantsImageGeneration(lastUserMsg.content)) {
      const imgPrompt = lastUserMsg.content.replace(
        /^(g[ée]n[èe]re|cr[ée]e|dessine)\s+(moi\s+)?(une?\s+)?/i,
        ""
      ).slice(0, 500);
      const imageData = await generateImage(imgPrompt, 768, 768);
      if (imageData) {
        const durationMs = Date.now() - started;
        appendAgentLog("_agent_log.jsonl", {
          ts: new Date().toISOString(),
          mission: lastUserMsg.content.slice(0, 200),
          name: "image",
          provider: "pollinations-image",
          durationMs,
          mode: "image",
        });
        return NextResponse.json({
          reply: `Voici l'image générée : « ${imgPrompt} ». Télécharge-la ou demande-moi une variante.`,
          artifact: null,
          imageGenerated: { data: imageData, prompt: imgPrompt },
          provider: "pollinations-image",
          model: "pollinations-image",
          durationMs,
          intent: "image",
          goal: imgPrompt.slice(0, 200),
          realtime: { used: false, sources: [] },
          visionForced: false,
        });
      }
      /* Échec génération → on continue en chat classique (le modèle expliquera). */
    }

    /* --- 1) Compréhension : heuristique puis planner --- */
    let analysis = lastUserMsg ? heuristicIntent(lastUserMsg.content) : null;
    if (!analysis) {
      analysis = await runPlanner(messages, effectiveModel, temporal);
    }

    /* --- 2) Recherche temps réel si nécessaire --- */
    let system = SYSTEM_PROMPT.replace("{TEMPORAL_PLACEHOLDER}", temporal);
    let realtimeSources: Array<{ title: string; url: string }> = [];
    if (analysis.needs_realtime && analysis.search_queries.length > 0) {
      try {
        const news = isNewsQuery(analysis.search_queries.join(" ")) || isNewsQuery(lastUserMsg?.content ?? "");
        const searchOutcomes = await Promise.all(
          analysis.search_queries.slice(0, 2).map((q) =>
            searchWeb(q, { news, max: 5 }).catch(() => [])
          )
        );
        const seen = new Set<string>();
        const all: Array<{ title: string; url: string; snippet: string; source: string; date?: string }> = [];
        for (const results of searchOutcomes) {
          for (const r of results) {
            if (seen.has(r.url)) continue;
            seen.add(r.url);
            all.push(r);
          }
        }
        if (all.length > 0) {
          realtimeSources = all.slice(0, 8).map((r) => ({ title: r.title, url: r.url }));
          system += `\n\nCONTEXTE TEMPS RÉEL (résultats de recherche web d'aujourd'hui) :\n\n${formatSearchContext(all.slice(0, 8))}\n\nUtilise ces résultats dans ta réponse quand ils sont pertinents et cite les sources avec la forme exacte [1](url), [2](url) — les numéros correspondent aux résultats ci-dessus.`;
        }
      } catch {
        /* recherche indisponible → réponse sans contexte */
      }
    }

    /* --- 3) Adapte la consigne à l'intent --- */
    system += `\n\nIntention détectée : ${analysis.intent}${analysis.goal ? ` — besoin : ${analysis.goal}` : ""}. Adapte ta réponse : chat → direct ; problem → diagnostic + solution immédiate ; code → artefact ; clarify → UNE question précise de clarification quand le besoin est vraiment ambigu, sinon réponds directement.`;

    /* --- 4) Appel principal (avec attachments si présents) --- */
    let result = await chatLLM({ messages, system, model: effectiveModel, maxTokens: 8192, attachments });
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
        system,
        model: effectiveModel,
        maxTokens: 8192,
        attachments,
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
      intent: analysis.intent,
      goal: analysis.goal,
      realtime: {
        used: realtimeSources.length > 0,
        sources: realtimeSources,
      },
      visionForced,
    });
  } catch (err) {
    const message = (err as Error).message || "Erreur inconnue.";
    return NextResponse.json({ error: `Échec du chat : ${message}` }, { status: 502 });
  }
}
