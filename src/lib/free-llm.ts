/**
 * Client LLM gratuit avec chaîne de providers de secours.
 *
 * ⚠️ Runtime nodejs uniquement — ne jamais importer ce module côté client.
 *
 * Ordre de priorité :
 *   1. Pollinations (défaut, SANS clé API) — endpoint vérifié fonctionnel.
 *   2. OpenRouter (optionnel, si OPENROUTER_API_KEY).
 *   3. Endpoint générique OpenAI-compatible (optionnel, si LLM_BASE_URL + LLM_API_KEY).
 */

export interface LLMMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LLMResult {
  content: string;
  provider: string;
  model: string;
  truncated: boolean;
}

export interface LLMModelInfo {
  id: string;
  label: string;
  provider: string;
  available: boolean;
}

export interface ChatOpts {
  model?: string;
  maxTokens?: number;
  temperature?: number;
}

const POLLINATIONS_URL = "https://text.pollinations.ai/openai";
const POLLINATIONS_MODEL = "openai-fast";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const REQUEST_TIMEOUT_MS = 180_000;
const RETRY_COUNT = 4;
const RETRY_BACKOFF_MS = 3_000;
const MAX_RATE_LIMIT_WAIT_MS = 50_000;

class LLMError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly status?: number,
    readonly retryable = false,
    readonly suggestedWaitMs = 0
  ) {
    super(message);
    this.name = "LLMError";
  }
}

/** Détecte une erreur de rate-limit (429, ou 402 FREE_LIMIT chez Pollinations). */
function parseRateLimit(status: number, bodyText: string): { retryable: boolean; waitMs: number } | null {
  if (status !== 429 && !(status === 402 && bodyText.includes("FREE_LIMIT"))) return null;
  // Extrait "Retry after 40s" si présent.
  const m = bodyText.match(/retry\s+after\s+(\d+)s/i);
  const waitMs = m ? (parseInt(m[1], 10) + 3) * 1000 : RETRY_BACKOFF_MS;
  return { retryable: true, waitMs: Math.min(waitMs, MAX_RATE_LIMIT_WAIT_MS) };
}

/** POST OpenAI-compatible générique avec timeout + retry sur 429/5xx. */
async function fetchChatCompletion(params: {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  provider: string;
}): Promise<Record<string, unknown>> {
  const { url, headers, body, provider } = params;

  let lastError: LLMError | null = null;
  for (let attempt = 1; attempt <= RETRY_COUNT; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const bodyText = res.ok ? "" : await res.text().catch(() => "");
      const rateLimit = res.ok ? null : parseRateLimit(res.status, bodyText);

      if (res.status === 429 || res.status >= 500 || rateLimit) {
        lastError = new LLMError(
          `HTTP ${res.status} du provider ${provider}${rateLimit ? " (rate-limit)" : ""} : ${bodyText.slice(0, 200)}`,
          provider,
          res.status,
          true,
          rateLimit?.waitMs ?? 0
        );
      } else if (!res.ok) {
        throw new LLMError(
          `HTTP ${res.status} du provider ${provider} : ${bodyText.slice(0, 200)}`,
          provider,
          res.status
        );
      } else {
        const data = (await res.json()) as Record<string, unknown>;
        const choices = data.choices as Array<Record<string, unknown>> | undefined;
        const message = choices?.[0]?.message as Record<string, unknown> | undefined;
        const content = typeof message?.content === "string" ? message.content : null;
        if (!content) {
          throw new LLMError(`Réponse sans contenu du provider ${provider}`, provider);
        }
        return data;
      }
    } catch (err) {
      if (err instanceof LLMError && !err.retryable) throw err;
      lastError =
        err instanceof LLMError
          ? err
          : new LLMError(
              `Erreur réseau vers ${provider} : ${(err as Error).message}`,
              provider,
              undefined,
              true
            );
    } finally {
      clearTimeout(timer);
    }

    if (attempt < RETRY_COUNT) {
      const wait = Math.max(RETRY_BACKOFF_MS * attempt, lastError?.suggestedWaitMs ?? 0);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  throw lastError ?? new LLMError(`Provider ${provider} indisponible`, provider);
}

function extractContent(data: Record<string, unknown>): { content: string; truncated: boolean } {
  const choices = data.choices as Array<Record<string, unknown>> | undefined;
  const message = choices?.[0]?.message as Record<string, unknown> | undefined;
  const finish = choices?.[0]?.finish_reason;
  if (typeof message?.content === "string") {
    return { content: message.content, truncated: finish === "length" };
  }
  throw new Error("Réponse sans contenu exploitable.");
}

/* ------------------------------------------------------------------ */
/* Providers                                                           */
/* ------------------------------------------------------------------ */

async function pollinationsChat(messages: LLMMessage[], opts: ChatOpts): Promise<LLMResult> {
  const data = await fetchChatCompletion({
    url: POLLINATIONS_URL,
    headers: {},
    body: {
      model: POLLINATIONS_MODEL,
      messages,
      max_tokens: opts.maxTokens ?? 8192,
      ...(typeof opts.temperature === "number" ? { temperature: opts.temperature } : {}),
    },
    provider: "pollinations",
  });
  const { content, truncated } = extractContent(data);
  return { content, provider: "pollinations", model: POLLINATIONS_MODEL, truncated };
}

async function openRouterChat(messages: LLMMessage[], opts: ChatOpts): Promise<LLMResult> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new LLMError("OPENROUTER_API_KEY manquante", "openrouter");
  const model = opts.model?.startsWith("openrouter/") ? opts.model.slice("openrouter/".length) : "openrouter/free";
  const data = await fetchChatCompletion({
    url: OPENROUTER_URL,
    headers: { Authorization: `Bearer ${key}` },
    body: {
      model,
      messages,
      max_tokens: opts.maxTokens ?? 8192,
      ...(typeof opts.temperature === "number" ? { temperature: opts.temperature } : {}),
    },
    provider: "openrouter",
  });
  const { content, truncated } = extractContent(data);
  return { content, provider: "openrouter", model, truncated };
}

async function customChat(messages: LLMMessage[], opts: ChatOpts): Promise<LLMResult> {
  const baseUrl = process.env.LLM_BASE_URL;
  const key = process.env.LLM_API_KEY;
  if (!baseUrl || !key) throw new LLMError("LLM_BASE_URL / LLM_API_KEY manquantes", "custom");
  const base = baseUrl.replace(/\/+$/, "");
  const model = opts.model && opts.model.startsWith("custom/") ? opts.model.slice("custom/".length) : process.env.LLM_MODEL || "gpt-4o-mini";
  const data = await fetchChatCompletion({
    url: `${base}/chat/completions`,
    headers: { Authorization: `Bearer ${key}` },
    body: {
      model,
      messages,
      max_tokens: opts.maxTokens ?? 8192,
      ...(typeof opts.temperature === "number" ? { temperature: opts.temperature } : {}),
    },
    provider: "custom",
  });
  const { content, truncated } = extractContent(data);
  return { content, provider: "custom", model, truncated };
}

/* ------------------------------------------------------------------ */
/* API publique                                                        */
/* ------------------------------------------------------------------ */

type ProviderFn = (messages: LLMMessage[], opts: ChatOpts) => Promise<LLMResult>;

function providerChain(opts: ChatOpts): Array<{ name: string; fn: ProviderFn }> {
  const chain: Array<{ name: string; fn: ProviderFn }> = [];

  // Si l'utilisateur demande explicitement un provider via opts.model,
  // on le met en premier, sinon Pollinations reste le défaut.
  const requested = opts.model ?? "";
  const entries = [
    { name: "pollinations", fn: pollinationsChat, configured: true, matches: requested.startsWith("openai") || requested === "" },
    { name: "openrouter", fn: openRouterChat, configured: !!process.env.OPENROUTER_API_KEY, matches: requested.startsWith("openrouter") },
    { name: "custom", fn: customChat, configured: !!process.env.LLM_BASE_URL && !!process.env.LLM_API_KEY, matches: requested.startsWith("custom") },
  ];

  const configured = entries.filter((e) => e.configured);
  const selected = configured.filter((e) => e.matches);
  const rest = configured.filter((e) => !e.matches);
  for (const e of [...selected, ...rest]) chain.push({ name: e.name, fn: e.fn });

  if (chain.length === 0) chain.push({ name: "pollinations", fn: pollinationsChat });
  return chain;
}

/**
 * Appel LLM avec chaîne de secours : essaie chaque provider configuré dans
 * l'ordre jusqu'à succès. Lève une erreur claire si tous échouent.
 */
export async function chatLLM(messages: LLMMessage[], opts: ChatOpts = {}): Promise<LLMResult> {
  const chain = providerChain(opts);
  const errors: string[] = [];

  for (const { name, fn } of chain) {
    try {
      return await fn(messages, opts);
    } catch (err) {
      errors.push(`${name}: ${(err as Error).message}`);
    }
  }

  throw new Error(
    `Tous les providers LLM ont échoué.\n${errors.join("\n")}\nAucune clé API n'est requise pour le chemin par défaut (Pollinations) — vérifie la connexion réseau.`
  );
}

/** Liste des modèles disponibles pour l'UI (chips de sélection). */
export async function listModels(): Promise<LLMModelInfo[]> {
  return [
    {
      id: "openai-fast",
      label: "GPT-6 Luna — gratuit, sans clé",
      provider: "pollinations",
      available: true,
    },
    {
      id: "openrouter/free",
      label: "OpenRouter Free — auto-router (clé requise)",
      provider: "openrouter",
      available: !!process.env.OPENROUTER_API_KEY,
    },
    {
      id: "custom/default",
      label: "Endpoint personnalisé (LLM_BASE_URL)",
      provider: "custom",
      available: !!process.env.LLM_BASE_URL && !!process.env.LLM_API_KEY,
    },
  ];
}
