"use client";

import { useCallback, useEffect, useState } from "react";
import { Database, FolderOpen } from "lucide-react";
import ArenaInputCard, {
  AGENT_MODES,
  type AgentMode,
  type ModelOption,
} from "@/components/nocturna/ArenaInputCard";
import MissionProgress from "@/components/nocturna/MissionProgress";
import MissionResult, { type AgentResult } from "@/components/nocturna/MissionResult";
import SideDrawer from "@/components/nocturna/SideDrawer";
import ProjectExplorer, { type ProjectEntry } from "@/components/nocturna/ProjectExplorer";
import DatabasePanel, { type DbStats } from "@/components/nocturna/DatabasePanel";

interface ProjectsResponse {
  projects: ProjectEntry[];
  db: DbStats | null;
  error?: string;
}

interface AgentResponse {
  ok: boolean;
  project: AgentResult;
  provider: string;
  model: string;
  durationMs: number;
  error?: string;
}

interface ModelsResponse {
  models: ModelOption[];
}

const SUGGESTIONS = [
  { icon: "globe", text: "Crée un site vitrine moderne pour une librairie" },
  { icon: "code", text: "Écris un algorithme de tri rapide optimisé en Python" },
  { icon: "globe2", text: "Clone l'interface d'une page web que je décris" },
  { icon: "database", text: "Construis une API REST de gestion de tâches" },
];

type Phase = "home" | "running" | "done" | "error";

export default function NocturnaPage() {
  const [phase, setPhase] = useState<Phase>("home");
  const [mission, setMission] = useState("");
  const [activeMission, setActiveMission] = useState("");
  const [agentMode, setAgentMode] = useState<AgentMode>(AGENT_MODES[0]);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState("openai-fast");

  const [result, setResult] = useState<AgentResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [improving, setImproving] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [db, setDb] = useState<DbStats | null>(null);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [highlight, setHighlight] = useState<string | undefined>(undefined);

  /* Chargement des modèles pour la chip "Modèle". */
  useEffect(() => {
    fetch("/api/nocturna/agent")
      .then((res) => res.json())
      .then((data: ModelsResponse) => {
        setModels(data.models ?? []);
        const firstAvailable = (data.models ?? []).find((m) => m.available);
        if (firstAvailable) setSelectedModel(firstAvailable.id);
      })
      .catch(() => {
        /* défaut : openai-fast */
      });
  }, []);

  const loadProjects = useCallback(async () => {
    setProjectsLoading(true);
    try {
      const res = await fetch("/api/nocturna/projects");
      const data = (await res.json()) as ProjectsResponse;
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setProjects(data.projects ?? []);
      setDb(data.db ?? null);
    } catch {
      /* silencieux : le drawer affiche l'état vide */
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const runMission = useCallback(
    async (
      rawMission: string,
      improve: boolean,
      model: string,
      mode: AgentMode,
      files?: Array<{ path: string; content: string }>,
      prevName?: string,
      prevEntry?: string
    ) => {
      const text = rawMission.trim();
      if (!text) return;
      setActiveMission(text);
      setPhase("running");
      setErrorMsg(null);
      setImproving(improve);
      try {
        const res = await fetch("/api/nocturna/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mission: text,
            model,
            improve: improve || mode.improve,
            ...(files && files.length > 0 ? { files } : {}),
            ...(prevName ? { name: prevName } : {}),
            ...(prevEntry ? { entry: prevEntry } : {}),
          }),
        });
        const data = (await res.json()) as AgentResponse;
        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? `HTTP ${res.status}`);
        }
        setResult(data);
        setPhase("done");
        setHighlight(data.project.name);
        void loadProjects();
      } catch (err) {
        setErrorMsg((err as Error).message);
        setPhase("error");
      }
    },
    [loadProjects]
  );

  const handleSubmit = useCallback(() => {
    void runMission(mission, false, selectedModel, agentMode);
  }, [mission, selectedModel, agentMode, runMission]);

  const handleSuggestion = useCallback(
    (text: string) => {
      setMission(text);
      void runMission(text, false, selectedModel, agentMode);
    },
    [selectedModel, agentMode, runMission]
  );

  const handleImprove = useCallback(
    (files: Array<{ path: string; content: string }>) => {
      if (!result) return;
      void runMission(
        activeMission,
        true,
        selectedModel,
        agentMode,
        files,
        result.project.name,
        result.project.entry
      );
    },
    [result, activeMission, selectedModel, agentMode, runMission]
  );

  const handleNewMission = useCallback(() => {
    setPhase("home");
    setMission("");
    setResult(null);
    setErrorMsg(null);
  }, []);

  const suggestionIcon = (key: string) => {
    switch (key) {
      case "globe":
        return (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4" aria-hidden>
            <circle cx="12" cy="12" r="9" />
            <path d="M3.6 9h16.8M3.6 15h16.8M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
          </svg>
        );
      case "code":
        return (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4" aria-hidden>
            <path d="M9 8l-5 4 5 4M15 8l5 4-5 4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        );
      case "globe2":
        return (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4" aria-hidden>
            <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />
            <path d="M12 3c-2.5 2.5-4 5.5-4 9s1.5 6.5 4 9M12 3c2.5 2.5 4 5.5 4 9s-1.5 6.5-4 9M4 12h16" strokeLinecap="round" />
          </svg>
        );
      default:
        return (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4" aria-hidden>
            <ellipse cx="12" cy="5.5" rx="8" ry="2.8" />
            <path d="M4 5.5V12c0 1.55 3.58 2.8 8 2.8s8-1.25 8-2.8V5.5M4 12v6.5C4 20.05 7.58 21.3 12 21.3s8-1.25 8-2.8V12" strokeLinecap="round" />
          </svg>
        );
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#faf9f7] text-[#2d2a26]">
      {/* Header minimal */}
      <header className="flex items-center justify-between px-5 py-4 sm:px-8">
        <div className="flex items-center gap-2">
          <span aria-hidden className="text-xl leading-none">
            🌙
          </span>
          <span className="text-[15px] font-medium tracking-tight">Nocturna</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Ouvrir le panneau des projets"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#2d2a26]/60 transition-colors duration-150 hover:bg-black/[0.05] hover:text-[#2d2a26]"
          >
            <FolderOpen className="h-[18px] w-[18px]" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Ouvrir le panneau de la base de données"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#2d2a26]/60 transition-colors duration-150 hover:bg-black/[0.05] hover:text-[#2d2a26]"
          >
            <Database className="h-[18px] w-[18px]" aria-hidden />
          </button>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        {phase === "home" && (
          <>
            {/* Titre + suggestions */}
            <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-5 pb-8 pt-10 sm:px-0">
              <h1 className="text-center font-serif font-normal leading-tight text-[#2d2a26] [font-size:clamp(40px,8vw,64px)]">
                Que souhaitez-vous faire ?
              </h1>

              <div className="mt-12 sm:mt-16">
                <ul aria-label="Suggestions de missions">
                  {SUGGESTIONS.map((s, i) => (
                    <li key={s.text} className={i === 0 ? "" : "border-t border-black/[0.08]"}>
                      <button
                        type="button"
                        onClick={() => handleSuggestion(s.text)}
                        className="group flex w-full items-center gap-4 py-4 text-left transition-colors duration-150 hover:bg-black/[0.02] sm:px-2"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/[0.08] text-[#2d2a26]/60 transition-colors duration-150 group-hover:border-black/20 group-hover:text-[#2d2a26]">
                          {suggestionIcon(s.icon)}
                        </span>
                        <span className="text-[15px] text-[#2d2a26]/80 transition-colors duration-150 group-hover:text-[#2d2a26] sm:text-base">
                          {s.text}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Carte de saisie sticky en bas */}
            <div className="sticky bottom-0 z-10 bg-gradient-to-t from-[#faf9f7] via-[#faf9f7] to-transparent px-4 pb-4 pt-6 sm:px-6">
              <div className="mx-auto max-w-2xl">
                <ArenaInputCard
                  value={mission}
                  onChange={setMission}
                  onSubmit={handleSubmit}
                  disabled={false}
                  agentMode={agentMode}
                  onAgentModeChange={setAgentMode}
                  models={models}
                  selectedModel={selectedModel}
                  onModelChange={setSelectedModel}
                />
              </div>
            </div>
          </>
        )}

        {phase === "running" && (
          <MissionProgress mission={activeMission} modelId={selectedModel} />
        )}

        {phase === "done" && result && (
          <MissionResult
            result={result.project}
            provider={result.provider}
            durationMs={result.durationMs}
            onNewMission={handleNewMission}
            onImprove={handleImprove}
            improving={improving}
          />
        )}

        {phase === "error" && (
          <div className="mx-auto flex w-full max-w-md flex-col items-center px-5 py-16 text-center">
            <p className="mb-2 font-serif text-2xl text-[#2d2a26]">La mission a échoué</p>
            <p role="alert" className="mb-8 text-sm leading-relaxed text-[#2d2a26]/65">
              {errorMsg ?? "Une erreur inconnue est survenue."}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => void runMission(activeMission, false, selectedModel, agentMode)}
                className="inline-flex min-h-[44px] items-center rounded-full bg-[#2d2a26] px-5 py-2.5 text-sm font-medium text-white transition-opacity duration-150 hover:opacity-90"
              >
                Réessayer
              </button>
              <button
                type="button"
                onClick={handleNewMission}
                className="inline-flex min-h-[44px] items-center rounded-full border border-black/[0.15] px-5 py-2.5 text-sm font-medium text-[#2d2a26] transition-colors duration-150 hover:bg-black/[0.04]"
              >
                Nouvelle mission
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Drawer projets + DB (composants existants réutilisés) */}
      <SideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        projects={projects}
        projectsLoading={projectsLoading}
        onRefresh={() => void loadProjects()}
        db={db}
        highlight={highlight}
      />
    </div>
  );
}
