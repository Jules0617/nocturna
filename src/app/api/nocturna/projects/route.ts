import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { WORKSPACE_DIR, DB_PATH, PYTHON_BIN } from "@/lib/nocturna-server";

export const runtime = "nodejs";

interface ProjectEntry {
  name: string;
  files: number;
  size: number;
  modified: string;
}

interface DbStats {
  projects: number | null;
  missions: number | null;
  runs: number | null;
  successRate: number | null;
  insights: Array<Record<string, unknown>>;
  error?: string;
}

const MAX_WALK_NODES = 20000;

/** Compte fichiers et taille totale d'un dossier (équivalent rglob, borné). */
function dirStats(dir: string): { files: number; size: number } {
  let files = 0;
  let size = 0;
  let nodes = 0;
  const stack: string[] = [dir];
  while (stack.length > 0 && nodes < MAX_WALK_NODES) {
    const current = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      nodes++;
      if (nodes >= MAX_WALK_NODES) break;
      const full = path.join(current, entry.name);
      try {
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.isFile()) {
          files++;
          size += fs.statSync(full).size;
        }
      } catch {
        // fichier disparu entre-temps → ignorer
      }
    }
  }
  return { files, size };
}

const DB_SCRIPT = `
import sqlite3, json, os, sys
db = ${JSON.stringify(DB_PATH)}
out = None
if os.path.exists(db):
    try:
        con = sqlite3.connect("file:" + db + "?mode=ro", uri=True)
        con.row_factory = sqlite3.Row
        cur = con.cursor()
        def count(table):
            try:
                return cur.execute("SELECT COUNT(*) FROM " + table).fetchone()[0]
            except Exception:
                return None
        projects = count("projects")
        missions = count("missions")
        runs = count("runs")
        success_rate = None
        try:
            total, ok = cur.execute(
                "SELECT COUNT(*), SUM(CASE WHEN exit_code = 0 THEN 1 ELSE 0 END) FROM runs"
            ).fetchone()
            if total:
                success_rate = round(100.0 * (ok or 0) / total, 1)
        except Exception:
            pass
        insights = []
        try:
            rows = cur.execute("SELECT * FROM insights ORDER BY rowid DESC LIMIT 6").fetchall()
            insights = [dict(r) for r in rows]
        except Exception:
            pass
        out = {
            "projects": projects,
            "missions": missions,
            "runs": runs,
            "successRate": success_rate,
            "insights": insights,
        }
        con.close()
    except Exception as e:
        out = {"error": str(e), "projects": None, "missions": None, "runs": None, "successRate": None, "insights": []}
print(json.dumps(out))
`;

function readDbStats(): DbStats | null {
  if (!fs.existsSync(DB_PATH)) return null;
  try {
    const stdout = execFileSync(PYTHON_BIN, ["-c", DB_SCRIPT], {
      encoding: "utf8",
      timeout: 10000,
    });
    return JSON.parse(stdout.trim()) as DbStats;
  } catch (err) {
    return {
      projects: null,
      missions: null,
      runs: null,
      successRate: null,
      insights: [],
      error: (err as Error).message,
    };
  }
}

export async function GET() {
  let projects: ProjectEntry[] = [];

  try {
    const entries = fs.readdirSync(WORKSPACE_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith("_")) continue; // exclut _exec, _webui_jobs, etc.
      const full = path.join(WORKSPACE_DIR, entry.name);
      let mtimeMs = 0;
      try {
        mtimeMs = fs.statSync(full).mtimeMs;
      } catch {
        continue;
      }
      const { files, size } = dirStats(full);
      projects.push({
        name: entry.name,
        files,
        size,
        modified: new Date(mtimeMs).toISOString(),
      });
    }
    projects.sort((a, b) => b.modified.localeCompare(a.modified));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // Workspace pas encore créé (installation fraîche) : liste vide, pas d'erreur.
    if (code === "ENOENT") {
      return NextResponse.json({ projects: [], db: null });
    }
    return NextResponse.json(
      { projects: [], db: null, error: `Lecture du workspace impossible : ${(err as Error).message}` },
      { status: 500 }
    );
  }

  const db = readDbStats();
  return NextResponse.json({ projects, db });
}
