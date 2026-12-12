/**
 * Helpers partagés d'écriture de projets dans le workspace Nocturna.
 * Utilisé par /api/nocturna/agent et /api/nocturna/chat.
 */
import fs from "fs";
import path from "path";
import { WORKSPACE_DIR } from "@/lib/nocturna-server";

const MAX_FILE_BYTES = 300 * 1024;
const MAX_DEPTH = 8;

export interface WorkspaceFile {
  path: string;
  content: string;
}

/** Sanitise un chemin relatif : pas de "..", pas d'absolu, max 8 niveaux.
 *  Les segments Unicode (accents, etc.) sont acceptés. */
export function safeRelPath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!normalized || normalized.includes("\0") || normalized.includes("..")) return null;
  const segments = normalized.split("/").filter((s) => s && s !== "." && s !== "..");
  if (segments.length === 0 || segments.length > MAX_DEPTH) return null;
  for (const seg of segments) {
    if (!/^[\p{L}\p{N}._-]+$/u.test(seg)) return null;
  }
  return segments.join("/");
}

/** Trouve un nom de dossier libre : name, name_2, name_3... */
export function resolveTargetDir(baseName: string): { dir: string; name: string } {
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

/** Écrit les fichiers dans projectDir ; retourne le nombre écrit. */
export function writeProjectFiles(projectDir: string, files: WorkspaceFile[]): number {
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

/** Écrit un projet dans WORKSPACE_DIR/<name> en écrasant (mode conversationnel). */
export function overwriteProjectDir(name: string, files: WorkspaceFile[]): void {
  const dir = path.join(WORKSPACE_DIR, name);
  fs.mkdirSync(dir, { recursive: true });
  writeProjectFiles(dir, files);
}

/** Append une ligne JSONL best-effort (log d'agent). */
export function appendAgentLog(fileName: string, entry: Record<string, unknown>): void {
  try {
    fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
    fs.appendFileSync(path.join(WORKSPACE_DIR, fileName), JSON.stringify(entry) + "\n", "utf8");
  } catch {
    /* best-effort, silencieux */
  }
}
