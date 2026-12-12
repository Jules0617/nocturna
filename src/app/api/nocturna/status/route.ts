import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { jobLogPath, jobPidPath, sanitizeJobId } from "@/lib/nocturna-server";

export const runtime = "nodejs";

interface StatusResponse {
  status: "running" | "done";
  log: string;
  exitDone: boolean;
  hasReport: boolean;
  failed: boolean;
  pid: number | null;
}

/** Ligne "RAPPORT DE LIVRAISON" imprimée par nocturna.py à la fin d'un run. */
const REPORT_MARKER = "RAPPORT DE LIVRAISON";

export async function GET(request: NextRequest) {
  const id = sanitizeJobId(request.nextUrl.searchParams.get("id"));
  if (!id) {
    return NextResponse.json(
      { error: "Paramètre ?id= manquant ou invalide." },
      { status: 400 }
    );
  }

  const logPath = jobLogPath(id);
  const pidPath = jobPidPath(id);

  let log = "";
  try {
    log = fs.readFileSync(logPath, "utf8");
  } catch {
    return NextResponse.json(
      { error: `Aucun job connu pour id=${id}` },
      { status: 404 }
    );
  }

  // PID sauvegardé au lancement.
  let pid: number | null = null;
  try {
    const raw = fs.readFileSync(pidPath, "utf8").trim();
    pid = Number.parseInt(raw, 10);
    if (!Number.isFinite(pid) || pid <= 0) pid = null;
  } catch {
    pid = null;
  }

  let processAlive = false;
  if (pid !== null) {
    try {
      process.kill(pid, 0);
      processAlive = true;
    } catch (err: unknown) {
      const e = err as NodeJS.ErrnoException;
      processAlive = e.code === "EPERM";
    }
  }

  const hasReport = log.includes(REPORT_MARKER);
  const exitDone = !processAlive;
  const failed = /Traceback|❌|ERREUR DE LANCEMENT/.test(log);

  const status: StatusResponse["status"] = exitDone ? "done" : "running";

  const response: StatusResponse = {
    status,
    log,
    exitDone,
    hasReport,
    failed: exitDone && failed,
    pid,
  };

  return NextResponse.json(response);
}
