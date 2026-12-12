"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, ScrollText, Terminal, CheckCircle2, AlertTriangle } from "lucide-react";
import type { JobInfo } from "./MissionForm";

interface StatusData {
  status: "running" | "done";
  log: string;
  exitDone: boolean;
  hasReport: boolean;
  failed: boolean;
}

/** Retire les séquences ANSI du log. */
function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
}

/** Extrait le bloc "RAPPORT DE LIVRAISON" du log. */
function extractReport(log: string): string | null {
  const clean = stripAnsi(log);
  const lines = clean.split("\n");
  const idx = lines.findIndex((l) => l.includes("RAPPORT DE LIVRAISON"));
  if (idx === -1) return null;
  let end = lines.length - 1;
  for (let i = lines.length - 1; i > idx; i--) {
    if (/^═+\s*$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(Math.max(0, idx - 1), end + 1).join("\n").trim();
}

interface LiveConsoleProps {
  job: JobInfo | null;
  onFinished?: () => void;
}

export default function LiveConsole({ job, onFinished }: LiveConsoleProps) {
  const [status, setStatus] = useState<StatusData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const finishedRef = useRef(false);
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  const running = status?.status === "running";
  const report = status?.status === "done" ? extractReport(status.log) : null;

  // Polling toutes les 2 s quand un job est actif.
  useEffect(() => {
    if (!job) return;
    finishedRef.current = false;
    // Réinitialise l'affichage avant le premier poll du nouveau job.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStatus(null);
    setError(null);

    let cancelled = false;
    let interval: ReturnType<typeof setInterval> | null = null;

    const tick = async () => {
      try {
        const res = await fetch(`/api/nocturna/status?id=${encodeURIComponent(job.jobId)}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error ?? `HTTP ${res.status}`);
        }
        const data = (await res.json()) as StatusData;
        if (cancelled) return;
        setStatus(data);
        setError(null);
        if (data.status === "done" && !finishedRef.current) {
          finishedRef.current = true;
          if (interval) clearInterval(interval);
          onFinishedRef.current?.();
        }
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    };

    void tick();
    interval = setInterval(() => {
      if (!finishedRef.current) void tick();
    }, 2000);

    return () => {
      cancelled = true;
      if (interval) clearInterval(interval);
    };
  }, [job?.jobId]);

  // Auto-scroll de la console.
  useEffect(() => {
    const el = preRef.current;
    if (el && running) {
      el.scrollTop = el.scrollHeight;
    }
  }, [status?.log, running]);

  return (
    <section
      aria-labelledby="console-title"
      className="animate-fade-in-up-delayed rounded-2xl border border-[#E5E3DB] bg-white p-4 shadow-xl shadow-black/20 backdrop-blur-sm sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="console-title" className="flex items-center gap-2 text-lg font-semibold text-[#1F1E1D]">
          <Terminal className="h-5 w-5 text-[#D97757]" aria-hidden />
          Console en direct
        </h2>
        <div className="flex items-center gap-2">
          {job && (
            <span className="rounded-full border border-[#E5E3DB] bg-[#F5F4ED] px-3 py-1 font-mono text-xs text-[#6B6B66]">
              job {job.jobId} · {job.mode} · {job.name}
            </span>
          )}
          {running && (
            <span className="animate-soft-pulse inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              en cours
            </span>
          )}
          {status?.status === "done" && (
            <span
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${
                status.failed
                  ? "border border-red-500/40 bg-red-500/10 text-red-300"
                  : "border border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              }`}
            >
              {status.failed ? (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              )}
              {status.failed ? "terminé (erreurs)" : "terminé"}
            </span>
          )}
        </div>
      </div>

      {!job && !status && (
        <p className="rounded-xl border border-dashed border-[#E5E3DB] px-4 py-8 text-center text-sm text-[#A3A099]">
          Aucun job en cours. Lance une mission pour voir la sortie de l&apos;agent ici.
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300">
          {error}
        </p>
      )}

      {status && (
        <>
          <pre
            ref={preRef}
            aria-label="Sortie du job Nocturna"
            className="max-h-96 overflow-y-auto rounded-xl border border-[#E5E3DB] bg-[#FFFFFF] p-4 font-mono text-xs leading-relaxed text-[#3D3D3A] [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#E5E3DB] [&::-webkit-scrollbar-track]:bg-transparent"
          >
            {stripAnsi(status.log) || "(en attente de sortie...)"}
          </pre>

          {status.status === "done" && report && (
            <div className="mt-4 rounded-xl border border-[#D97757]/40 bg-[#D97757]/10 p-4 shadow-[0_0_24px_rgba(124,108,255,0.12)]">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-[#D97757]">
                <ScrollText className="h-4 w-4" aria-hidden />
                Rapport de livraison
              </h3>
              <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#1F1E1D] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#E5E3DB] [&::-webkit-scrollbar-track]:bg-transparent">
                {report}
              </pre>
            </div>
          )}
        </>
      )}
    </section>
  );
}
