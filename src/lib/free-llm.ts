/**
 * Client LLM gratuit avec chaîne de providers de secours.
 *
 * ⚠️ Runtime nodejs uniquement — ne jamais importer ce module côté client.
 *
 * Ordre de priorité (tous SANS clé API) :
 *   1. Delfa Gemini v3  (https://delfaapi.vercel.app/api/ai/gemini-v3 — natif Gemini, multi-tours)
 *   2. Delfa Gemini     (https://delfaapi.vercel.app/api/ai/gemini)
 *   3. Delfa DeepSeek V4 (https://delfaapi.vercel.app/api/ai/deepseek/v4)
 *   4. Pollinations      (https://text.pollinations.ai/openai — OpenAI-compatible)
 *   5. OpenRouter        (si OPENROUTER_API_KEY)
 *   6. Endpoint générique (si LLM_BASE_URL + LLM_API_KEY)
 */

export interface LLMMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LLMResult {
  content: string;
  provider: string;
  model: string;
}

export interface LLMModelInfo {
  id: string;
  label: string;
  provider: string;
  available: boolean;
}

export interface ChatParams {
  messages: LLMMessage[];
  system?: string;
  model?: string;
  maxTokens?: number;
  /** Pièces jointes (base64) — vision images/PDF supportée par delfa-gemini-v3 uniquement. */
  attachments?: ChatAttachment[];
}

export interface ChatAttachment {
  name: string;
  mime: string;
  /** Contenu en base64. */
  data: string;
  size: number;
}

const DELFA_BASE = "https://delfaapi.vercel.app";
const REQUEST_TIMEOUT_MS = 280_000; // le codage peut prendre 2-5 min
const RETRIES_PER_ENDPOINT = 1;
const RETRY_DELAY_MS = 1_500;

class LLMError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly retryable = false
  ) {
    super(message);
    this.name = "LLMError";
  }
}

/** POST JSON avec timeout (AbortController) — retourne le body décodé. */
async function postJson(url: string, body: unknown, provider: string, headers: Record<string, string> = {}): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.status === 429 || res.status >= 500) {
      throw new LLMError(`HTTP ${res.status} du provider ${provider}`, provider, true);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new LLMError(
        `HTTP ${res.status} du provider ${provider} : ${text.slice(0, 200)}`,
        provider
      );
    }
    return (await res.json()) as Record<string, unknown>;
  } catch (err) {
    if (err instanceof LLMError) throw err;
    throw new LLMError(`Erreur réseau vers ${provider} : ${(err as Error).message}`, provider, true);
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Pièces jointes                                                      */
/* ------------------------------------------------------------------ */

const MAX_TEXT_ATTACHMENT_CHARS = 200_000;

function isTextMime(mime: string): boolean {
  return (
    mime.startsWith("text/") ||
    ["application/json", "application/javascript", "application/xml"].includes(mime)
  );
}

function isVisualMime(mime: string): boolean {
  return mime.startsWith("image/") || mime === "application/pdf";
}

/** Parts Gemini pour les attachments : inline_data pour images/PDF, texte décodé sinon. */
function buildAttachmentParts(attachments?: ChatAttachment[]): Array<Record<string, unknown>> {
  const parts: Array<Record<string, unknown>> = [];
  for (const a of attachments ?? []) {
    if (isVisualMime(a.mime)) {
      parts.push({ inline_data: { mime_type: a.mime, data: a.data } });
    } else if (isTextMime(a.mime)) {
      const decoded = Buffer.from(a.data, "base64").toString("utf8").slice(0, MAX_TEXT_ATTACHMENT_CHARS);
      parts.push({ text: `\n\n[FICHIER ${a.name}]\n${decoded}` });
    } else {
      parts.push({ text: `\n\n[Fichier joint: ${a.name} (${a.mime})]` });
    }
  }
  return parts;
}

/** Injection texte des attachments pour les providers non-Gemini. */
function appendAttachmentsToText(
  messages: LLMMessage[],
  attachments?: ChatAttachment[]
): LLMMessage[] {
  const parts = attachments && attachments.length > 0 ? buildAttachmentParts(attachments) : [];
  if (parts.length === 0) return messages;
  const texts = parts
    .map((p) => (typeof p.text === "string" ? p.text : "\n\n[fichier joint non analysable par ce modèle]"))
    .join("");
  const out = [...messages];
  if (out.length > 0 && out[out.length - 1].role === "user") {
    const last = { ...out[out.length - 1] };
    last.content += texts;
    out[out.length - 1] = last;
  } else {
    // Dernier message = assistant (ou historique vide) : les pièces jointes
    // ne doivent jamais être perdues silencieusement.
    out.push({ role: "user", content: `Pièces jointes :${texts}` });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Conversion de l'historique                                          */
/* ------------------------------------------------------------------ */

interface GeminiPart {
  text?: string;
  inline_data?: { mime_type: string; data: string };
}

interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

/** Historique → format natif Gemini (role user/model, parts [{text}]).
 *  Gemini exige des rôles alternés : les messages consécutifs de même rôle
 *  sont fusionnés (sinon l'API renvoie 400). */
function toGeminiContents(messages: LLMMessage[]): GeminiContent[] {
  const out: GeminiContent[] = [];
  for (const m of messages) {
    const role = m.role === "assistant" ? ("model" as const) : ("user" as const);
    const last = out[out.length - 1];
    if (last && last.role === role) {
      last.parts.push({ text: m.content });
    } else {
      out.push({ role, parts: [{ text: m.content }] });
    }
  }
  // Gemini exige que la conversation commence par "user".
  if (out.length > 0 && out[0].role === "model") out.shift();
  return out;
}

/** system + historique → prompt texte unique (endpoints 1-tour). */
function toFlatPrompt(system: string | undefined, messages: LLMMessage[]): string {
  const parts: string[] = [];
  if (system) parts.push(system);
  for (const m of messages) {
    parts.push(m.role === "user" ? `Utilisateur : ${m.content}` : `Assistant : ${m.content}`);
  }
  parts.push("Assistant :");
  return parts.join("\n\n");
}

function toOpenAIMessages(system: string | undefined, messages: LLMMessage[]) {
  const out: Array<{ role: string; content: string }> = [];
  if (system) out.push({ role: "system", content: system });
  for (const m of messages) out.push({ role: m.role, content: m.content });
  return out;
}

/* ------------------------------------------------------------------ */
/* Providers                                                           */
/* ------------------------------------------------------------------ */

function geminiText(data: Record<string, unknown>): string {
  const candidates = data.candidates as Array<Record<string, unknown>> | undefined;
  const content = candidates?.[0]?.content as Record<string, unknown> | undefined;
  const parts = content?.parts as Array<Record<string, unknown>> | undefined;
  const text = parts
    ?.map((p) => (typeof p.text === "string" ? p.text : ""))
    .filter(Boolean)
    .join("\n");
  if (!text) throw new Error("Réponse Gemini sans texte.");
  return text;
}

async function delfaGeminiV3(params: ChatParams): Promise<LLMResult> {
  const contents = toGeminiContents(params.messages);
  // Vision : les attachments vont dans le DERNIER message user (inline_data).
  const attachParts = buildAttachmentParts(params.attachments);
  if (attachParts.length > 0 && contents.length > 0) {
    const last = contents[contents.length - 1];
    last.parts = [...last.parts, ...attachParts];
  }
  const body: Record<string, unknown> = { contents };
  if (params.system) {
    body.systemInstruction = { parts: [{ text: params.system }] };
  }
  if (typeof params.maxTokens === "number") body.generationConfig = { maxOutputTokens: params.maxTokens };
  const data = await postJson(`${DELFA_BASE}/api/ai/gemini-v3`, body, "delfa-gemini-v3");
  return { content: geminiText(data), provider: "delfa-gemini-v3", model: "gemini-v3" };
}

async function delfaGemini(params: ChatParams): Promise<LLMResult> {
  const data = await postJson(
    `${DELFA_BASE}/api/ai/gemini`,
    { prompt: toFlatPrompt(params.system, appendAttachmentsToText(params.messages, params.attachments)) },
    "delfa-gemini"
  );
  const result = data.result as Record<string, unknown> | undefined;
  const answer = typeof result?.answer === "string" ? result.answer : null;
  if (!answer) throw new Error("Réponse Delfa Gemini sans answer.");
  return { content: answer, provider: "delfa-gemini", model: "gemini" };
}

async function delfaDeepseekV4(params: ChatParams): Promise<LLMResult> {
  const data = await postJson(
    `${DELFA_BASE}/api/ai/deepseek/v4`,
    { message: toFlatPrompt(params.system, appendAttachmentsToText(params.messages, params.attachments)) },
    "delfa-deepseek-v4"
  );
  const result = data.result as Record<string, unknown> | undefined;
  const content = typeof result?.content === "string" ? result.content : null;
  if (!content) throw new Error("Réponse Delfa DeepSeek sans content.");
  return { content, provider: "delfa-deepseek-v4", model: "deepseek-v4" };
}

async function pollinationsChat(params: ChatParams): Promise<LLMResult> {
  const data = await postJson(
    "https://text.pollinations.ai/openai",
    {
      model: "openai-fast",
      messages: toOpenAIMessages(params.system, appendAttachmentsToText(params.messages, params.attachments)),
      max_tokens: params.maxTokens ?? 8192,
    },
    "pollinations"
  );
  const choices = data.choices as Array<Record<string, unknown>> | undefined;
  const message = choices?.[0]?.message as Record<string, unknown> | undefined;
  const content = typeof message?.content === "string" ? message.content : null;
  if (!content) throw new Error("Réponse Pollinations sans contenu.");
  return { content, provider: "pollinations", model: "openai-fast" };
}

async function openRouterChat(params: ChatParams): Promise<LLMResult> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new LLMError("OPENROUTER_API_KEY manquante", "openrouter");
  const model = params.model?.startsWith("openrouter/")
    ? params.model.slice("openrouter/".length)
    : "openrouter/free";
  const data = await postJson(
    "https://openrouter.ai/api/v1/chat/completions",
    { model, messages: toOpenAIMessages(params.system, appendAttachmentsToText(params.messages, params.attachments)), max_tokens: params.maxTokens ?? 8192 },
    "openrouter",
    { Authorization: `Bearer ${key}` }
  );
  const choices = data.choices as Array<Record<string, unknown>> | undefined;
  const message = choices?.[0]?.message as Record<string, unknown> | undefined;
  const content = typeof message?.content === "string" ? message.content : null;
  if (!content) throw new Error("Réponse OpenRouter sans contenu.");
  return { content, provider: "openrouter", model };
}

async function customChat(params: ChatParams): Promise<LLMResult> {
  const baseUrl = process.env.LLM_BASE_URL;
  const key = process.env.LLM_API_KEY;
  if (!baseUrl || !key) throw new LLMError("LLM_BASE_URL / LLM_API_KEY manquantes", "custom");
  const base = baseUrl.replace(/\/+$/, "");
  const model =
    params.model && params.model.startsWith("custom/")
      ? params.model.slice("custom/".length)
      : process.env.LLM_MODEL || "gpt-4o-mini";
  const data = await postJson(
    `${base}/chat/completions`,
    { model, messages: toOpenAIMessages(params.system, appendAttachmentsToText(params.messages, params.attachments)), max_tokens: params.maxTokens ?? 8192 },
    "custom",
    { Authorization: `Bearer ${key}` }
  );
  const choices = data.choices as Array<Record<string, unknown>> | undefined;
  const message = choices?.[0]?.message as Record<string, unknown> | undefined;
  const content = typeof message?.content === "string" ? message.content : null;
  if (!content) throw new Error("Réponse endpoint personnalisé sans contenu.");
  return { content, provider: "custom", model };
}

/* ------------------------------------------------------------------ */
/* Chaîne de providers                                                 */
/* ------------------------------------------------------------------ */

type ProviderFn = (params: ChatParams) => Promise<LLMResult>;

interface ProviderEntry {
  name: string;
  id: string;
  fn: ProviderFn;
  available: () => boolean;
}

const PROVIDERS: ProviderEntry[] = [
  { name: "delfa-gemini-v3", id: "delfa-gemini-v3", fn: delfaGeminiV3, available: () => true },
  { name: "delfa-gemini", id: "delfa-gemini", fn: delfaGemini, available: () => true },
  { name: "delfa-deepseek-v4", id: "delfa-deepseek-v4", fn: delfaDeepseekV4, available: () => true },
  { name: "pollinations", id: "pollinations", fn: pollinationsChat, available: () => true },
  { name: "openrouter", id: "openrouter/free", fn: openRouterChat, available: () => !!process.env.OPENROUTER_API_KEY },
  {
    name: "custom",
    id: "custom/default",
    fn: customChat,
    available: () => !!process.env.LLM_BASE_URL && !!process.env.LLM_API_KEY,
  },
];

function providerChain(model: string | undefined): ProviderEntry[] {
  const configured = PROVIDERS.filter((p) => p.available());
  if (model) {
    const selected = configured.find(
      (p) => p.id === model || p.name === model || model.startsWith(`${p.name}/`)
    );
    if (selected) {
      // Le provider demandé d'abord, puis le reste dans l'ordre par défaut.
      return [selected, ...configured.filter((p) => p !== selected)];
    }
  }
  return configured;
}

/**
 * Appel LLM avec chaîne de secours : essaie chaque provider configuré dans
 * l'ordre (1 retry réseau par endpoint) jusqu'à succès. Lève une erreur
 * claire si tous échouent.
 */
export async function chatLLM(params: ChatParams): Promise<LLMResult> {
  const chain = providerChain(params.model);
  if (chain.length === 0) {
    throw new Error("Aucun provider LLM disponible.");
  }
  const errors: string[] = [];

  for (const provider of chain) {
    for (let attempt = 1; attempt <= 1 + RETRIES_PER_ENDPOINT; attempt++) {
      try {
        return await provider.fn(params);
      } catch (err) {
        // Les erreurs simples (ex. "Réponse Gemini sans texte") sont
        // considérées comme transitoires : on retente avant de basculer.
        const retryable = err instanceof LLMError ? err.retryable : true;
        const message = err instanceof Error ? err.message : String(err);
        errors.push(`${provider.name}: ${message}`);
        if (!retryable || attempt > RETRIES_PER_ENDPOINT) break;
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      }
    }
  }

  throw new Error(
    `Tous les providers LLM ont échoué.\n${errors.join("\n")}\nLes APIs Delfa et Pollinations sont gratuites et sans clé — vérifie la connexion réseau.`
  );
}

/** Liste des modèles disponibles pour l'UI (chip "Modèle"). */
export async function listModels(): Promise<LLMModelInfo[]> {
  return [
    { id: "delfa-gemini-v3", label: "Gemini v3 — Delfa API (gratuit)", provider: "delfa-gemini-v3", available: true },
    { id: "delfa-gemini", label: "Gemini — Delfa API", provider: "delfa-gemini", available: true },
    { id: "delfa-deepseek-v4", label: "DeepSeek V4 — Delfa API", provider: "delfa-deepseek-v4", available: true },
    { id: "pollinations", label: "GPT-6 Luna — Pollinations", provider: "pollinations", available: true },
    { id: "openrouter/free", label: "OpenRouter Free — auto-router (clé requise)", provider: "openrouter", available: !!process.env.OPENROUTER_API_KEY },
    { id: "custom/default", label: "Endpoint personnalisé (LLM_BASE_URL)", provider: "custom", available: !!process.env.LLM_BASE_URL && !!process.env.LLM_API_KEY },
  ];
}
