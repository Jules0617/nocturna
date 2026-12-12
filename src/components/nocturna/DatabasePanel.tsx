"use client";

import { Database, Lightbulb, RefreshCw } from "lucide-react";

export interface DbStats {
  projects: number | null;
  missions: number | null;
  runs: number | null;
  successRate: number | null;
  insights: Array<Record<string, unknown>>;
  error?: string;
}

interface DatabasePanelProps {
  db: DbStats | null;
  loading: boolean;
  onRefresh: () => void;
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#0a0d18] p-4 transition hover:border-[#7c6cff]/40">
      <p className="text-xs uppercase tracking-wide text-[#5c6389]">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-[#e8eaf6]">{value}</p>
    </div>
  );
}

function insightText(item: Record<string, unknown>): string {
  const candidates = ["text", "content", "summary", "insight", "message", "title", "body"];
  for (const key of candidates) {
    if (typeof item[key] === "string" && (item[key] as string).trim()) {
      return item[key] as string;
    }
  }
  return JSON.stringify(item).slice(0, 200);
}

export default function DatabasePanel({ db, loading, onRefresh }: DatabasePanelProps) {
  return (
    <section
      aria-labelledby="db-title"
      className="animate-fade-in-up rounded-2xl border border-white/10 bg-white/[0.03] p-4 shadow-xl shadow-black/20 backdrop-blur-sm sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="db-title" className="flex items-center gap-2 text-lg font-semibold text-[#e8eaf6]">
          <Database className="h-5 w-5 text-[#a99dff]" aria-hidden />
          Mémoire de l&apos;agent
        </h2>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-[#9aa1c9] transition hover:-translate-y-0.5 hover:border-[#7c6cff]/50 hover:text-[#a99dff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c6cff]/50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden />
          Rafraîchir
        </button>
      </div>

      {!db && (
        <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-[#5c6389]">
          Base de données nocturna.db absente — elle sera créée par l&apos;agent lors des
          premières missions complètes (build / algo / apk).
        </p>
      )}

      {db && (
        <>
          {db.error && (
            <p role="alert" className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300">
              Lecture DB : {db.error}
            </p>
          )}

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <StatCard label="Projets" value={db.projects === null ? "—" : String(db.projects)} />
            <StatCard label="Missions" value={db.missions === null ? "—" : String(db.missions)} />
            <StatCard label="Exécutions" value={db.runs === null ? "—" : String(db.runs)} />
            <StatCard
              label="Taux de succès"
              value={db.successRate === null ? "—" : `${db.successRate} %`}
            />
          </div>

          <div className="mt-4">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-[#9aa1c9]">
              <Lightbulb className="h-4 w-4 text-[#a99dff]" aria-hidden />
              Dernières insights
            </h3>
            {db.insights.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 px-4 py-3 text-sm text-[#5c6389]">
                Aucune insight enregistrée pour l&apos;instant.
              </p>
            ) : (
              <ul className="max-h-48 space-y-2 overflow-y-auto pr-1 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/10 [&::-webkit-scrollbar-track]:bg-transparent">
                {db.insights.map((item, i) => (
                  <li
                    key={i}
                    className="rounded-lg border border-white/10 bg-[#0a0d18] px-3 py-2 text-sm text-[#c9cdf1]"
                  >
                    {insightText(item)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
