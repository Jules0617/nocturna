/**
 * Recherche web temps réel + lecture de page (server-side only).
 * Sources vérifiées sans clé : Bing RSS, Google News RSS, Delfa suggest.
 */

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
  date?: string;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const TIMEOUT_MS = 15_000;

/* --------------------------- Utilitaires --------------------------- */

function unescapeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function stripCdata(s: string): string {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}

function tagText(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  if (!m) return "";
  return unescapeEntities(stripCdata(m[1])).trim();
}

async function fetchWithTimeout(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml, */*" },
      signal: controller.signal,
    });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

/** Parse un flux RSS (Bing ou Google News) → SearchResult[]. */
function parseRss(xml: string, max: number, fallbackSource: string): SearchResult[] {
  const out: SearchResult[] = [];
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
  for (const item of items.slice(0, max)) {
    const title = tagText(item, "title");
    const link = tagText(item, "link");
    if (!title || !link) continue;
    const description = tagText(item, "description");
    const sourceTag = tagText(item, "source");
    const pubDate = tagText(item, "pubDate");
    let date: string | undefined;
    if (pubDate) {
      const parsed = new Date(pubDate);
      if (!isNaN(parsed.getTime())) date = parsed.toLocaleDateString("fr-FR");
    }
    out.push({
      title: title.slice(0, 200),
      url: link,
      snippet: description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300),
      source: sourceTag || fallbackSource,
      date,
    });
  }
  return out;
}

/* --------------------------- API publique --------------------------- */

/**
 * Recherche web générale (Bing RSS puis Google News RSS) ou actualités
 * (Google News RSS puis Bing RSS). Échec silencieux → [].
 */
export async function searchWeb(
  query: string,
  opts?: { news?: boolean; max?: number }
): Promise<SearchResult[]> {
  const max = opts?.max ?? 6;
  const q = encodeURIComponent(query);

  const bing = async (): Promise<SearchResult[]> => {
    const xml = await fetchWithTimeout(`https://www.bing.com/search?q=${q}&format=rss&count=10`);
    return xml ? parseRss(xml, max, "Bing") : [];
  };

  const gnews = async (): Promise<SearchResult[]> => {
    const xml = await fetchWithTimeout(
      `https://news.google.com/rss/search?q=${q}&hl=fr&gl=FR&ceid=FR:fr`
    );
    return xml ? parseRss(xml, max, "Google News") : [];
  };

  const primary = opts?.news ? gnews : bing;
  const secondary = opts?.news ? bing : gnews;

  try {
    const first = await primary();
    if (first.length > 0) return first.slice(0, max);
    const second = await secondary();
    return second.slice(0, max);
  } catch {
    return [];
  }
}

/** SSRF guard : refuse non-http(s), localhost et IP privées. */
function isSafeUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) return false;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      const parts = host.split(".").map((p) => parseInt(p, 10));
      if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return false;
      if (parts[0] === 192 && parts[1] === 168) return false;
      if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return false;
      if (parts[0] === 169 && parts[1] === 254) return false;
    }
    if (host === "[::1]" || host === "0.0.0.0") return false;
    return true;
  } catch {
    return false;
  }
}

/** Lit une page web : strip script/style/tags, max 4000 chars. */
export async function fetchPage(url: string): Promise<{ title: string; text: string } | null> {
  if (!isSafeUrl(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,*/*" },
      signal: controller.signal,
      redirect: "follow",
    });
    if (!res.ok) return null;
    // Le timeout couvre aussi la lecture du corps (res.text).
    const html = (await res.text()).slice(0, 300_000);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? unescapeEntities(titleMatch[1]).trim().slice(0, 200) : url;
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 4000);
    return { title, text };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Proxy Delfa suggest (https://delfaapi.vercel.app/api/search/suggest). */
export async function suggestQueries(q: string): Promise<string[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://delfaapi.vercel.app/api/search/suggest?q=${encodeURIComponent(q)}`,
      { signal: controller.signal, headers: { "User-Agent": UA } }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { success?: boolean; result?: unknown };
    if (Array.isArray(data.result)) {
      return data.result.filter((s): s is string => typeof s === "string").slice(0, 10);
    }
    return [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** Contexte structuré injecté dans le prompt du modèle. */
export function formatSearchContext(results: SearchResult[]): string {
  return results
    .map((r, i) => {
      const date = r.date ? ` (${r.date})` : "";
      return `[${i + 1}] ${r.title} — ${r.source}${date}\n${r.url}\n${r.snippet}`;
    })
    .join("\n\n");
}
