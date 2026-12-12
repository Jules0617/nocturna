import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { WORKSPACE_DIR } from "@/lib/nocturna-server";

export const runtime = "nodejs";

interface TreeEntry {
  path: string;
  size: number;
  isDir: boolean;
}

const MAX_ENTRIES = 300;
const MAX_FILE_BYTES = 50 * 1024;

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

/** Liste récursive bornée à MAX_ENTRIES, dossiers d'abord. */
function walkTree(root: string): TreeEntry[] {
  const out: TreeEntry[] = [];
  const queue: Array<{ abs: string; rel: string }> = [{ abs: root, rel: "" }];

  while (queue.length > 0 && out.length < MAX_ENTRIES) {
    // Tri à chaque niveau : dossiers d'abord, puis alpha.
    const level = queue.shift()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(level.abs, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const entry of entries) {
      if (out.length >= MAX_ENTRIES) break;
      const rel = level.rel ? `${level.rel}/${entry.name}` : entry.name;
      const abs = path.join(level.abs, entry.name);
      if (entry.isDirectory()) {
        out.push({ path: rel, size: 0, isDir: true });
        queue.push({ abs, rel });
      } else if (entry.isFile()) {
        let size = 0;
        try {
          size = fs.statSync(abs).size;
        } catch {
          /* ignore */
        }
        out.push({ path: rel, size, isDir: false });
      }
    }
  }
  return out;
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

  // --- Mode lecture d'un fichier ---
  if (file !== null) {
    const rel = file.replace(/^\/+/, "");
    if (!rel || rel.includes("\0")) {
      return NextResponse.json({ error: "Chemin de fichier invalide." }, { status: 400 });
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
    const truncated = stat.size > MAX_FILE_BYTES;
    let buffer: Buffer;
    try {
      const fd = fs.openSync(resolved, "r");
      buffer = Buffer.alloc(Math.min(stat.size, MAX_FILE_BYTES));
      fs.readSync(fd, buffer, 0, buffer.length, 0);
      fs.closeSync(fd);
    } catch (err) {
      return NextResponse.json(
        { error: `Lecture impossible : ${(err as Error).message}` },
        { status: 500 }
      );
    }
    if (buffer.includes(0)) {
      return NextResponse.json({
        path: rel,
        content: "",
        binary: true,
        truncated,
        size: stat.size,
      });
    }
    return NextResponse.json({
      path: rel,
      content: buffer.toString("utf8"),
      binary: false,
      truncated,
      size: stat.size,
    });
  }

  // --- Mode arborescence ---
  const files = walkTree(projectDir);
  return NextResponse.json({
    name,
    files,
    truncated: files.length >= MAX_ENTRIES,
  });
}
