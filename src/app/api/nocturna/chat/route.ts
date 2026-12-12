import { NextRequest, NextResponse } from "next/server";
import { slugify } from "@/lib/nocturna-server";
import { chatLLM, listModels, type LLMMessage } from "@/lib/free-llm";
import { safeRelPath, overwriteProjectDir, appendAgentLog } from "@/lib/workspace";
import { searchWeb, formatSearchContext } from "@/lib/web-search";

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

/* --------------------------- Compréhension (planner + heuristique) --------------------------- */

interface IntentAnalysis {
  intent: "chat" | "code" | "problem" | "search" | "clarify";
  needs_realtime: boolean;
  search_queries: string[];
  goal: string;
}

const PLANNER_SYSTEM =
  'Tu es le planificateur de Nocturna. Analyse le DERNIER message utilisateur dans son contexte. Réponds UNIQUEMENT avec JSON : {"intent":"chat"|"code"|"problem"|"search"|"clarify", "needs_realtime": bool, "search_queries": string[] (0-2, en français, vides si pas besoin), "goal": "reformulation concise du vrai besoin en 1 phrase"}. needs_realtime=true si : actualités, prix/cours, météo, sorties récentes, versions, événements datés, scores, "aujourd\'hui/actuellement/dernier".';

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

async function runPlanner(messages: LLMMessage[], model: string | undefined): Promise<IntentAnalysis> {
  const defaultResult: IntentAnalysis = { intent: "chat", needs_realtime: false, search_queries: [], goal: "" };
  const plannerMessages = messages.slice(-3);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await chatLLM({
        messages: plannerMessages,
        system:
          attempt === 0
            ? PLANNER_SYSTEM
            : `${PLANNER_SYSTEM}\nTon retour précédent était invalide. Retourne UNIQUEMENT le JSON demandé.`,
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
    /* --- 1) Compréhension : heuristique puis planner --- */
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    let analysis = lastUser ? heuristicIntent(lastUser.content) : null;
    if (!analysis) {
      analysis = await runPlanner(messages, model);
    }

    /* --- 2) Recherche temps réel si nécessaire --- */
    let system = SYSTEM_PROMPT;
    let realtimeSources: Array<{ title: string; url: string }> = [];
    if (analysis.needs_realtime && analysis.search_queries.length > 0) {
      try {
        const news = isNewsQuery(analysis.search_queries.join(" ")) || isNewsQuery(lastUser?.content ?? "");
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

    /* --- 4) Appel principal --- */
    let result = await chatLLM({ messages, system, model, maxTokens: 8192 });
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
      intent: analysis.intent,
      goal: analysis.goal,
      realtime: {
        used: realtimeSources.length > 0,
        sources: realtimeSources,
      },
    });
  } catch (err) {
    const message = (err as Error).message || "Erreur inconnue.";
    return NextResponse.json({ error: `Échec du chat : ${message}` }, { status: 502 });
  }
}
