import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import fs from "fs";
import {
  ensureJobsDir,
  jobLogPath,
  jobPidPath,
  slugify,
  NOCTURNA_CLI,
  NOCTURNA_DIR,
  PYTHON_BIN,
} from "@/lib/nocturna-server";

export const runtime = "nodejs";
export const maxDuration = 60;

type StartMode = "scaffold" | "build" | "algo" | "apk" | "clone";

interface StartBody {
  mode?: StartMode;
  mission?: string;
  stack?: string;
  name?: string;
  url?: string;
  maxSteps?: number;
}

const VALID_MODES: StartMode[] = ["scaffold", "build", "algo", "apk", "clone"];
const VALID_STACKS = [
  "web_html",
  "web_react",
  "flask_api",
  "node_api",
  "algorithm_python",
  "android_apk",
];

export async function POST(request: NextRequest) {
  let body: StartBody;
  try {
    body = (await request.json()) as StartBody;
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const mode = body.mode;
  if (!mode || !VALID_MODES.includes(mode)) {
    return NextResponse.json(
      { error: `Mode invalide. Attendu un de : ${VALID_MODES.join(", ")}` },
      { status: 400 }
    );
  }

  const mission = (body.mission ?? "").trim();
  if (mode !== "clone" && !mission) {
    return NextResponse.json(
      { error: "La mission ne peut pas être vide." },
      { status: 400 }
    );
  }

  const url = (body.url ?? "").trim();
  if (mode === "clone") {
    if (!url) {
      return NextResponse.json(
        { error: "Une URL est requise pour le mode clone." },
        { status: 400 }
      );
    }
    if (!/^https?:\/\//i.test(url)) {
      return NextResponse.json(
        { error: "L'URL doit commencer par http:// ou https://" },
        { status: 400 }
      );
    }
  }

  const stack = (body.stack ?? "").trim();
  if (mode === "scaffold" && !VALID_STACKS.includes(stack)) {
    return NextResponse.json(
      { error: `Stack invalide pour scaffold. Attendu un de : ${VALID_STACKS.join(", ")}` },
      { status: 400 }
    );
  }

  const maxSteps =
    typeof body.maxSteps === "number" && Number.isFinite(body.maxSteps)
      ? Math.min(10, Math.max(2, Math.round(body.maxSteps)))
      : 6;

  const rawName = (body.name ?? "").trim();
  const name = rawName ? slugify(rawName) : slugify(mission || url || "projet_nocturna");

  // Construction des arguments du CLI (pas de shell → pas d'injection).
  const args: string[] = [];
  switch (mode) {
    case "scaffold":
      args.push("scaffold", stack, mission, "--name", name);
      break;
    case "build":
      args.push("build", mission, "--name", name, "--max-steps", String(maxSteps), "--no-review");
      break;
    case "algo":
      args.push("algo", mission, "--name", name, "--max-steps", String(maxSteps), "--no-review");
      break;
    case "apk":
      args.push(
        "apk", mission,
        "--package", "com.nocturna.app",
        "--name", name,
        "--max-steps", String(maxSteps),
        "--no-review"
      );
      break;
    case "clone":
      args.push("clone", url, "--name", name, "--max-steps", String(maxSteps), "--no-review");
      break;
  }

  ensureJobsDir();
  const jobId = `${Date.now()}${Math.floor(Math.random() * 9000 + 1000)}`;
  const logPath = jobLogPath(jobId);
  const pidPath = jobPidPath(jobId);

  let logFd: number;
  try {
    logFd = fs.openSync(logPath, "w");
  } catch (err) {
    return NextResponse.json(
      { error: `Impossible de créer le fichier de log : ${(err as Error).message}` },
      { status: 500 }
    );
  }

  try {
    fs.writeSync(logFd, `[nocturna-webui] job ${jobId}\n[nocturna-webui] mode=${mode} name=${name} stack=${stack || "-"} maxSteps=${maxSteps}\n[nocturna-webui] cmd: ${PYTHON_BIN} ${NOCTURNA_CLI} ${args.join(" ")}\n\n`);
  } catch (err) {
    try { fs.closeSync(logFd); } catch { /* ignore */ }
    return NextResponse.json(
      { error: `Impossible d'écrire le log : ${(err as Error).message}` },
      { status: 500 }
    );
  }

  try {
    const child = spawn(PYTHON_BIN, [NOCTURNA_CLI, ...args], {
      cwd: NOCTURNA_DIR,
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: { ...process.env, PYTHONUNBUFFERED: "1" },
    });
    // Le child a hérité du fd : le parent peut le fermer immédiatement
    // (sinon un descripteur fuit à chaque job).
    try { fs.closeSync(logFd); } catch { /* ignore */ }

    if (child.pid) {
      fs.writeFileSync(pidPath, String(child.pid), "utf8");
    }
    // Marqueur de fin : évite de dépendre uniquement du PID (réutilisable).
    child.on("exit", (code) => {
      try {
        fs.writeFileSync(`${pidPath}.done`, String(code ?? 0), "utf8");
      } catch { /* best-effort */ }
    });

    // Sur Vercel (serverless), les process détachés sont tués à la fin de la
    // fonction : pour les modes rapides (scaffold), on attend la fin en synchrone.
    const SYNC_MODES = ["scaffold"];
    if (SYNC_MODES.includes(mode)) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 25000);
        child.on("exit", () => {
          clearTimeout(timer);
          resolve();
        });
        child.on("error", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    } else {
      child.unref();
    }
  } catch (err) {
    try { fs.writeSync(logFd, `\n[nocturna-webui] ERREUR DE LANCEMENT : ${(err as Error).message}\n`); } catch { /* ignore */ }
    try { fs.closeSync(logFd); } catch { /* ignore */ }
    return NextResponse.json(
      { error: `Échec du lancement du process : ${(err as Error).message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ jobId, name, mode });
}
