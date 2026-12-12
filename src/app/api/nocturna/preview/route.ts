import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { WORKSPACE_DIR } from "@/lib/nocturna-server";

export const runtime = "nodejs";

const MAX_HTML_BYTES = 200 * 1024;
const MAX_ASSET_BYTES = 200 * 1024;

/** Valide le nom de projet : simple segment de dossier, sans traversal. */
function safeProjectDir(rawName: string | null): string | null {
  if (!rawName) return null;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(rawName)) return null;
  if (rawName.includes("..")) return null;
  const full = path.join(WORKSPACE_DIR, rawName);
  const resolved = path.resolve(full);
  if (!resolved.startsWith(path.resolve(WORKSPACE_DIR) + path.sep)) return null;
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) return null;
  return resolved;
}

/** Un href/src est externe si protocole absolu ou protocol-relative. */
function isExternalAsset(ref: string): boolean {
  return /^(https?:)?\/\//i.test(ref) || /^(data|mailto|blob|javascript):/i.test(ref);
}

/** Résout un chemin local de façon sûre : reste dans projectDir. */
function resolveLocalAsset(projectDir: string, baseDirRel: string, ref: string): string | null {
  const clean = ref.split(/[?#]/)[0].replace(/^\/+/, "");
  if (!clean || clean.includes("\0") || clean.includes("..")) return null;
  const resolved = path.resolve(path.join(projectDir, baseDirRel, clean));
  if (resolved !== projectDir && !resolved.startsWith(projectDir + path.sep)) return null;
  return resolved;
}

function readAsset(absPath: string | null): { content: string | null; missing: boolean } {
  if (!absPath) return { content: null, missing: true };
  try {
    const stat = fs.statSync(absPath);
    if (!stat.isFile()) return { content: null, missing: true };
    if (stat.size > MAX_ASSET_BYTES) return { content: null, missing: false };
    const buffer = fs.readFileSync(absPath);
    if (buffer.includes(0)) return { content: null, missing: false }; // binaire → on n'inline pas
    return { content: buffer.toString("utf8"), missing: false };
  } catch {
    return { content: null, missing: true };
  }
}

/** Extrait la valeur d'un attribut dans une chaîne de tags. */
function extractAttr(attrs: string, name: string): string | null {
  const m = attrs.match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, "i"));
  return m ? m[1] : null;
}

/** Inline les <link rel="stylesheet"> et <script src> locaux dans le HTML. */
function inlineAssets(html: string, projectDir: string, htmlRelPath: string): string {
  const dirName = path.dirname(htmlRelPath);
  const baseDirRel = dirName === "." ? "" : dirName;

  // 1) <link rel="stylesheet" href="X"> locaux → <style>…</style>
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel\s*=\s*["']?stylesheet["']?/i.test(tag)) return tag;
    const href = extractAttr(tag, "href");
    if (!href || isExternalAsset(href)) return tag;
    const resolved = resolveLocalAsset(projectDir, baseDirRel, href);
    const asset = readAsset(resolved);
    if (asset.content === null) {
      return `<!-- asset manquant: ${href} -->`;
    }
    return `<style>\n${asset.content}\n</style>`;
  });

  // 2) <script src="X">…</script> locaux → <script>…</script>
  html = html.replace(
    /<script\b([^>]*)\ssrc\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\/script>/gi,
    (match, before: string, src: string, after: string) => {
      if (isExternalAsset(src)) return match;
      const allAttrs = `${before} ${after}`;
      const typeAttr = extractAttr(allAttrs, "type");
      const keepType = typeAttr ? ` type="${typeAttr}"` : "";
      const resolved = resolveLocalAsset(projectDir, baseDirRel, src);
      const asset = readAsset(resolved);
      if (asset.content === null) {
        return `<!-- asset manquant: ${src} -->`;
      }
      return `<script${keepType}>\n${asset.content}\n</script>`;
    }
  );

  return html;
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const name = sp.get("name");
  const file = sp.get("file");

  const projectDir = safeProjectDir(name);
  if (!projectDir || !name) {
    return NextResponse.json(
      { error: "Paramètre ?name= manquant ou nom de projet invalide." },
      { status: 400 }
    );
  }

  const rel = (file ?? "").replace(/^\/+/, "");
  if (!rel || !rel.toLowerCase().endsWith(".html") || rel.includes("\0")) {
    return NextResponse.json(
      { error: "Paramètre ?file= requis : doit pointer vers un fichier .html du projet." },
      { status: 400 }
    );
  }

  const resolved = path.resolve(projectDir, rel);
  if (resolved !== projectDir && !resolved.startsWith(projectDir + path.sep)) {
    return NextResponse.json(
      { error: "Chemin interdit (path traversal)." },
      { status: 403 }
    );
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolved);
  } catch {
    return NextResponse.json({ error: "Fichier introuvable." }, { status: 404 });
  }
  if (!stat.isFile()) {
    return NextResponse.json({ error: "Ce chemin n'est pas un fichier." }, { status: 400 });
  }
  if (stat.size > MAX_HTML_BYTES) {
    return NextResponse.json(
      { error: `Fichier HTML trop volumineux (${stat.size} octets, max ${MAX_HTML_BYTES}).` },
      { status: 413 }
    );
  }

  let buffer: Buffer;
  try {
    buffer = fs.readFileSync(resolved);
  } catch (err) {
    return NextResponse.json(
      { error: `Lecture impossible : ${(err as Error).message}` },
      { status: 500 }
    );
  }
  if (buffer.includes(0)) {
    return NextResponse.json(
      { error: "Fichier binaire : aperçu HTML impossible." },
      { status: 415 }
    );
  }

  const html = inlineAssets(buffer.toString("utf8"), projectDir, rel);

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      // Le HTML généré est du code non fiable : il ne doit jamais tourner
      // dans l'origine de l'app (vol de localStorage, etc.), même en
      // navigation directe. "sandbox" sans allow-same-origin = origine opaque.
      "Content-Security-Policy": "sandbox",
      "X-Frame-Options": "SAMEORIGIN",
    },
  });
}
