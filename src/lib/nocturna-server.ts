import fs from "fs";
import path from "path";

function resolveNocturnaDir(): string {
  if (process.env.NOCTURNA_DIR) return process.env.NOCTURNA_DIR;
  const local = "/home/z/my-project/download/nocturna";
  if (fs.existsSync(path.join(local, "nocturna.py"))) return local;
  // repo cloné (GitHub / Vercel) : l'agent est dans <racine>/nocturna
  return path.join(process.cwd(), "nocturna");
}

function resolveWorkspaceDir(): string {
  // Sur Vercel, le filesystem est éphémère et en lecture seule hors /tmp :
  // définir NOCTURNA_WORKSPACE=/tmp/nocturna-workspace dans les variables d'env.
  return process.env.NOCTURNA_WORKSPACE || path.join(resolveNocturnaDir(), "workspace");
}

/** Chemins du projet Nocturna (agent Python — ne pas modifier). */
export const NOCTURNA_DIR = resolveNocturnaDir();
export const WORKSPACE_DIR = resolveWorkspaceDir();
export const JOBS_DIR = path.join(WORKSPACE_DIR, "_webui_jobs");
export const DB_PATH = path.join(WORKSPACE_DIR, "nocturna.db");
// Binaire Python : override par NOCTURNA_PYTHON ; sinon venv local si présent.
export const PYTHON_BIN =
  process.env.NOCTURNA_PYTHON ||
  (fs.existsSync("/home/z/.venv/bin/python3") ? "/home/z/.venv/bin/python3" : "python3");
export const NOCTURNA_CLI = path.join(NOCTURNA_DIR, "nocturna.py");

export function ensureJobsDir(): void {
  if (!fs.existsSync(JOBS_DIR)) {
    fs.mkdirSync(JOBS_DIR, { recursive: true });
  }
}

export function jobLogPath(jobId: string): string {
  return path.join(JOBS_DIR, `${jobId}.log`);
}

export function jobPidPath(jobId: string): string {
  return path.join(JOBS_DIR, `${jobId}.pid`);
}

/** Nettoie un identifiant de job (anti path-traversal). */
export function sanitizeJobId(raw: string | null): string | null {
  if (!raw) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  return raw;
}

/** Slug simple pour le nom d'un projet. */
export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "projet_nocturna"
  );
}

/** Vérifie si un pid est encore vivant. */
export function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === "EPERM") return true; // vivant mais non accessible
    return false; // ESRCH → mort
  }
}
