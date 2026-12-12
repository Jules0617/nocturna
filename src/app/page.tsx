"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Code2,
  Database,
  FolderOpen,
  Gauge,
  MessageCircle,
  Package,
  RotateCcw,
  Sparkles,
  Wrench,
} from "lucide-react";
import ChatInput from "@/components/nocturna/chat/ChatInput";
import ArtifactPanel, { type Artifact } from "@/components/nocturna/chat/ArtifactPanel";
import Markdown from "@/components/nocturna/chat/Markdown";
import SideDrawer from "@/components/nocturna/SideDrawer";
import ProjectExplorer, { type ProjectEntry } from "@/components/nocturna/ProjectExplorer";
import DatabasePanel, { type DbStats } from "@/components/nocturna/DatabasePanel";
import type { ModelOption } from "@/components/nocturna/ArenaInputCard";

/* --------------------------- Types & constantes --------------------------- */

interface DisplayMessage {
  role: "user" | "assistant";
  content: string;
  artifact?: Artifact | null;
}

interface ChatResponse {
  reply: string;
  artifact: Artifact | null;
  provider: string;
  model: string;
  durationMs: number;
  error?: string;
}

interface ProjectsResponse {
  projects: ProjectEntry[];
  db: DbStats | null;
  error?: string;
}

const STORAGE_KEY = "nocturna_chat";
const CONTEXT_CHAR_CAP = 20000; // par fichier, dans le contexte artifact envoyé au modèle

const SUGGESTIONS = [
  {
    icon: Code2,
    title: "Crée un site vitrine pour mon café",
    sub: "Site web complet avec aperçu live",
  },
  {
    icon: MessageCircle,
    title: "Parlons architecture",
    sub: "Conseils sur ton stack ou ton projet",
  },
  {
    icon: Wrench,
    title: "Débogue mon erreur",
    sub: "Colle ton erreur, je la résous étape par étape",
  },
  {
    icon: Sparkles,
    title: "Écris un algorithme",
    sub: "Tri rapide, fibonacci, avec explications",
  },
];

function loadStoredMessages(): DisplayMessage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as DisplayMessage[];
    return Array.isArray(parsed)
      ? parsed.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      : [];
  } catch {
    return [];
  }
}

/** JSON compact de l'artifact courant, injecté dans le dernier message utilisateur. */
function artifactContext(artifact: Artifact): string {
  const files = artifact.files.map((f) => ({
    path: f.path,
    content: f.content.length > CONTEXT_CHAR_CAP ? f.content.slice(0, CONTEXT_CHAR_CAP) + "\n...[tronqué]" : f.content,
  }));
  return `[Contexte — artifact courant du projet "${artifact.name}" (entry: ${artifact.entry}) :\n${JSON.stringify({ files })}\n]\n\n`;
}

/* --------------------------- Page --------------------------- */

export default function NocturnaPage() {
  const [messages, setMessages] = useState<DisplayMessage[]>(() =>
    typeof window === "undefined" ? [] : loadStoredMessages()
  );
  const [input, setInput] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [models, setModels] = useState<ModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState("delfa-gemini-v3");

  const [artifact, setArtifact] = useState<Artifact | null>(null);
  const [artifactVersion, setArtifactVersion] = useState(1);
  const [panelOpen, setPanelOpen] = useState(false);
  const [mobileView, setMobileView] = useState<"chat" | "artifact">("chat");
  const [improving, setImproving] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [db, setDb] = useState<DbStats | null>(null);
  const [projectsLoading, setProjectsLoading] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);

  /* Persistance localStorage */
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {
      /* quota dépassé — tant pis */
    }
  }, [messages]);

  /* Restaure l'artifact courant depuis l'historique (une fois). */
  useEffect(() => {
    const stored = loadStoredMessages();
    for (let i = stored.length - 1; i >= 0; i--) {
      if (stored[i].artifact) {
        setArtifact(stored[i].artifact as Artifact);
        setArtifactVersion(1);
        break;
      }
    }
  }, []);

  /* Modèles disponibles */
  useEffect(() => {
    fetch("/api/nocturna/chat")
      .then((res) => res.json())
      .then((data: { models?: ModelOption[] }) => {
        setModels(data.models ?? []);
        const first = (data.models ?? []).find((m) => m.available);
        if (first) setSelectedModel(first.id);
      })
      .catch(() => {
        /* défaut : delfa-gemini-v3 */
      });
  }, []);

  /* Chrono pendant l'attente */
  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  /* Auto-scroll doux */
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, waiting]);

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

  /* --- Envoi d'un message --- */
  const send = useCallback(
    async (apiMessages: Array<{ role: "user" | "assistant"; content: string }>) => {
      setWaiting(true);
      setErrorMsg(null);
      setElapsed(0);
      try {
        const res = await fetch("/api/nocturna/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: apiMessages, model: selectedModel }),
        });
        const data = (await res.json()) as ChatResponse;
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        setMessages((prev) => {
          const next = [...prev, { role: "assistant" as const, content: data.reply, artifact: data.artifact }];
          return next;
        });
        if (data.artifact) {
          setArtifact((prev) => {
            setArtifactVersion((v) => (prev && prev.name === data.artifact!.name ? v + 1 : 1));
            return data.artifact;
          });
          setPanelOpen(true);
        }
      } catch (err) {
        setErrorMsg((err as Error).message);
      } finally {
        setWaiting(false);
      }
    },
    [selectedModel]
  );

  const handleSubmit = useCallback(() => {
    const text = input.trim();
    if (!text || waiting) return;
    const withContext =
      artifact && artifact.files.length > 0
        ? { role: "user" as const, content: artifactContext(artifact) + text }
        : { role: "user" as const, content: text };

    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setInput("");
    void send([
      ...messages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({ role: m.role, content: m.content })),
      withContext,
    ]);
  }, [input, waiting, artifact, messages, send]);

  const handleSuggestion = useCallback(
    (title: string) => {
      if (waiting) return;
      setMessages((prev) => [...prev, { role: "user", content: title }]);
      void send([{ role: "user", content: title }]);
    },
    [waiting, send]
  );

  const handleImprove = useCallback(() => {
    if (!artifact || waiting) return;
    setImproving(true);
    const text = "Améliore et corrige ce code : relis le projet, corrige les bugs, peaufine le design et la lisibilité, puis régénère l'artifact complet.";
    void send([{ role: "user", content: artifactContext(artifact) + text }]).finally(() =>
      setImproving(false)
    );
  }, [artifact, waiting, send]);

  const handleNewConversation = useCallback(() => {
    if (messages.length > 0 && !window.confirm("Démarrer une nouvelle conversation ? L'historique actuel sera effacé.")) {
      return;
    }
    setMessages([]);
    setArtifact(null);
    setArtifactVersion(1);
    setPanelOpen(false);
    setMobileView("chat");
    setErrorMsg(null);
    setInput("");
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, [messages.length]);

  /* Cartes-artifact cliquables dans le flux */
  const openArtifact = useCallback(
    (a: Artifact) => {
      setArtifact(a);
      setArtifactVersion(1);
      setPanelOpen(true);
      setMobileView("artifact");
    },
    []
  );

  const conversationBody = useMemo(() => {
    if (messages.length === 0 && !waiting) return null;
    return (
      <div className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        {messages.map((m, i) => (
          <div key={i} className="mb-5">
            {m.role === "user" ? (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-[18px] bg-[#2d2a26] px-4 py-2.5 text-[15px] leading-relaxed text-white">
                  {m.content}
                </div>
              </div>
            ) : (
              <div>
                <Markdown>{m.content}</Markdown>
                {m.artifact && (
                  <button
                    type="button"
                    onClick={() => openArtifact(m.artifact as Artifact)}
                    className="mt-2 flex w-full items-center gap-3 rounded-2xl border border-black/[0.08] bg-white px-4 py-3 text-left transition-colors duration-150 hover:border-black/20"
                  >
                    <Package className="h-5 w-5 shrink-0 text-[#2d2a26]/60" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif text-[15px] text-[#2d2a26]">
                        📦 {m.artifact.name}
                      </span>
                      <span className="block text-xs text-[#2d2a26]/55">
                        {m.artifact.files.length} fichier{m.artifact.files.length > 1 ? "s" : ""} · Aperçu / Ouvrir
                      </span>
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {waiting && (
          <div className="mb-5 flex items-center gap-3" aria-live="polite">
            <div className="flex items-center gap-1.5 py-2">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-2 w-2 animate-bounce rounded-full bg-[#2d2a26]/40"
                  style={{ animationDelay: `${i * 150}ms` }}
                  aria-hidden
                />
              ))}
            </div>
            <span className="text-xs text-[#2d2a26]/50">
              Nocturna réfléchit... {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
            </span>
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="mb-5 rounded-2xl border border-black/[0.1] bg-white px-4 py-3">
            <p className="text-sm text-[#2d2a26]/75">Oups, un souci est survenu : {errorMsg}</p>
            <button
              type="button"
              onClick={handleSubmit}
              className="mt-2 inline-flex min-h-[36px] items-center rounded-full bg-[#2d2a26] px-4 py-1.5 text-sm font-medium text-white transition-opacity duration-150 hover:opacity-90"
            >
              Réessayer
            </button>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    );
  }, [messages, waiting, elapsed, errorMsg, handleSubmit, openArtifact]);

  const isEmpty = messages.length === 0 && !waiting;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#faf9f7] text-[#2d2a26]">
      {/* Header minimal */}
      <header className="flex shrink-0 items-center justify-between border-b border-black/[0.05] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleNewConversation}
            className="flex items-center gap-2 rounded-full px-2 py-1 transition-colors duration-150 hover:bg-black/[0.04]"
            aria-label="Nocturna — nouvelle conversation"
          >
            <span aria-hidden className="text-xl leading-none">
              🌙
            </span>
            <span className="font-serif text-[17px] font-medium">Nocturna</span>
          </button>
          <button
            type="button"
            onClick={handleNewConversation}
            aria-label="Nouvelle conversation"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#2d2a26]/55 transition-colors duration-150 hover:bg-black/[0.05] hover:text-[#2d2a26]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
          </button>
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

      {/* Corps */}
      <div className="relative flex min-h-0 flex-1">
        {/* Colonne conversation */}
        <section
          aria-label="Conversation"
          className={`flex min-w-0 flex-1 flex-col ${
            mobileView === "artifact" && artifact ? "hidden md:flex" : "flex"
          }`}
        >
          {isEmpty ? (
            /* État initial façon Claude */
            <div className="flex flex-1 flex-col items-center justify-center px-5 pb-6">
              <span aria-hidden className="text-5xl">
                🌙
              </span>
              <h1 className="mt-4 text-center font-serif font-normal text-[#2d2a26] [font-size:clamp(32px,6vw,44px)]">
                Nocturna
              </h1>
              <p className="mt-2 text-center text-[15px] text-[#2d2a26]/60">
                Ton agent qui discute, conseille et code avec toi.
              </p>

              <div className="mt-10 grid w-full max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => {
                  const Icon = s.icon;
                  return (
                    <button
                      key={s.title}
                      type="button"
                      onClick={() => handleSuggestion(s.title)}
                      className="group flex items-start gap-3 rounded-2xl border border-black/[0.08] bg-white px-4 py-3.5 text-left transition-all duration-150 hover:border-black/20 hover:shadow-[0_4px_16px_rgba(0,0,0,0.05)]"
                    >
                      <Icon className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#2d2a26]/55 transition-colors duration-150 group-hover:text-[#2d2a26]" aria-hidden />
                      <span className="min-w-0">
                        <span className="block text-[14px] font-medium text-[#2d2a26]">{s.title}</span>
                        <span className="block text-xs text-[#2d2a26]/55">{s.sub}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            conversationBody
          )}

          {/* Saisie */}
          <div className="shrink-0 bg-gradient-to-t from-[#faf9f7] via-[#faf9f7] to-transparent px-4 pb-4 pt-2 sm:px-6">
            <div className="mx-auto max-w-2xl">
              <ChatInput
                value={input}
                onChange={setInput}
                onSubmit={handleSubmit}
                disabled={waiting}
                models={models}
                selectedModel={selectedModel}
                onModelChange={setSelectedModel}
              />
            </div>
          </div>
        </section>

        {/* Panneau artifact — desktop (45 %) */}
        {artifact && panelOpen && (
          <div className="hidden w-[45%] md:flex md:min-w-0">
            <div className="flex h-full w-full">
              <ArtifactPanel
                artifact={artifact}
                version={artifactVersion}
                onClose={() => setPanelOpen(false)}
                onImprove={handleImprove}
                improving={improving}
              />
            </div>
          </div>
        )}

        {/* Panneau artifact — mobile plein écran */}
        {artifact && mobileView === "artifact" && (
          <div className="fixed inset-0 z-40 flex md:hidden">
            <div className="flex h-full w-full bg-[#faf9f7]">
              <div className="flex h-full w-full">
                <ArtifactPanel
                  artifact={artifact}
                  version={artifactVersion}
                  onClose={() => setMobileView("chat")}
                  onImprove={handleImprove}
                  improving={improving}
                />
              </div>
            </div>
          </div>
        )}

        {/* Bouton flottant mobile "Aperçu" */}
        {artifact && mobileView === "chat" && (
          <button
            type="button"
            onClick={() => setMobileView("artifact")}
            className="fixed bottom-24 right-4 z-30 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#2d2a26] px-4 py-2.5 text-sm font-medium text-white shadow-lg transition-opacity duration-150 hover:opacity-90 md:hidden"
          >
            <Package className="h-4 w-4" aria-hidden />
            Aperçu
          </button>
        )}
      </div>

      {/* Drawer projets + DB (existant) */}
      <SideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        projects={projects}
        projectsLoading={projectsLoading}
        onRefresh={() => void loadProjects()}
        db={db}
      />
    </div>
  );
}
