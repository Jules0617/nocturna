"use client";

import { useCallback, useEffect, useState } from "react";
import MissionForm, { type JobInfo } from "@/components/nocturna/MissionForm";
import LiveConsole from "@/components/nocturna/LiveConsole";
import ProjectExplorer, { type ProjectEntry } from "@/components/nocturna/ProjectExplorer";
import DatabasePanel, { type DbStats } from "@/components/nocturna/DatabasePanel";

interface ProjectsResponse {
  projects: ProjectEntry[];
  db: DbStats | null;
  error?: string;
}

const SOURCE_LINKS = [
  { name: "gpt4free", url: "https://github.com/xtekky/gpt4free" },
  { name: "bolt.diy", url: "https://github.com/stackblitz-labs/bolt.diy" },
  { name: "open-lovable", url: "https://github.com/firecrawl/open-lovable" },
  {
    name: "claude-relay-service",
    url: "https://github.com/Wei-Shaw/claude-relay-service",
  },
];

export default function NocturnaPage() {
  const [job, setJob] = useState<JobInfo | null>(null);
  const [highlight, setHighlight] = useState<string | undefined>(undefined);
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [db, setDb] = useState<DbStats | null>(null);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setProjectsLoading(true);
    setProjectsError(null);
    try {
      const res = await fetch("/api/nocturna/projects");
      const data = (await res.json()) as ProjectsResponse;
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setProjects(data.projects ?? []);
      setDb(data.db ?? null);
    } catch (err) {
      setProjectsError((err as Error).message);
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const handleStarted = useCallback((started: JobInfo) => {
    setJob(started);
    setHighlight(started.name);
  }, []);

  const handleFinished = useCallback(() => {
    // Le job est terminé : recharger la liste des projets et les stats DB.
    void loadProjects();
  }, [loadProjects]);

  return (
    <div className="flex min-h-screen flex-col bg-[#0f1220] text-[#e8eaf6]">
      {/* Header — dégradé radial nocturne */}
      <header className="border-b border-white/10 bg-[radial-gradient(ellipse_60%_120%_at_25%_-20%,rgba(124,108,255,0.22),transparent_65%),radial-gradient(ellipse_50%_100%_at_85%_-30%,rgba(91,75,219,0.14),transparent_60%)] backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#7c6cff]/30 bg-[#7c6cff]/15 text-2xl shadow-[0_0_24px_rgba(124,108,255,0.35)]"
            >
              🌙
            </span>
            <div>
              <h1 className="bg-gradient-to-r from-[#e8eaf6] via-[#a99dff] to-[#7c6cff] bg-clip-text text-xl font-bold tracking-[0.25em] text-transparent">
                NOCTURNA
              </h1>
              <p className="text-sm text-[#9aa1c9]">Agent IA de développement autonome</p>
            </div>
          </div>
          <span className="rounded-full border border-[#7c6cff]/40 bg-[#7c6cff]/10 px-3 py-1.5 text-xs font-medium text-[#a99dff] shadow-[0_0_16px_rgba(124,108,255,0.15)]">
            v2 · Sandbox + DB
          </span>
        </div>
      </header>

      {/* Contenu principal */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {projectsError && (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300"
          >
            Erreur chargement des projets : {projectsError}
          </p>
        )}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <MissionForm onStarted={handleStarted} />
          <LiveConsole job={job} onFinished={handleFinished} />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6">
          <ProjectExplorer
            projects={projects}
            loading={projectsLoading}
            onRefresh={() => void loadProjects()}
            highlight={highlight}
          />
          <DatabasePanel
            db={db}
            loading={projectsLoading}
            onRefresh={() => void loadProjects()}
          />
        </div>
      </main>

      {/* Footer collé en bas quand le contenu est court */}
      <footer className="mt-auto border-t border-white/10 bg-[#1a1f36]/50 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <p className="text-xs text-[#5c6389]">
            Nocturna — construit sur les épaules de projets open source :
          </p>
          <nav aria-label="Repos sources" className="flex flex-wrap gap-x-4 gap-y-1">
            {SOURCE_LINKS.map((link) => (
              <a
                key={link.name}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-[#9aa1c9] underline-offset-4 transition hover:text-[#a99dff] hover:underline"
              >
                {link.name}
              </a>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
