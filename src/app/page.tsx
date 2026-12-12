"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Database,
  Download,
  FolderOpen,
  Image as ImageIcon,
  MessageCircle,
  Package,
  PanelLeft,
  Plus,
  RotateCcw,
  Sparkles,
  Wrench,
} from "lucide-react";
import ChatInput, { type UploadAttachment } from "@/components/nocturna/chat/ChatInput";
import ArtifactPanel, { type Artifact } from "@/components/nocturna/chat/ArtifactPanel";
import Markdown from "@/components/nocturna/chat/Markdown";
import TerminalLoader from "@/components/nocturna/chat/TerminalLoader";
import Sidebar from "@/components/nocturna/chat/Sidebar";
import SideDrawer from "@/components/nocturna/SideDrawer";
import ProjectExplorer, { type ProjectEntry } from "@/components/nocturna/ProjectExplorer";
import DatabasePanel, { type DbStats } from "@/components/nocturna/DatabasePanel";
import type { ModelOption } from "@/components/nocturna/ArenaInputCard";
import { useChatSessions, type SessionMessage } from "@/lib/use-chat-sessions";

/* --------------------------- Types & constantes --------------------------- */

interface ChatResponse {
  reply: string;
  artifact: Artifact | null;
  provider: string;
  model: string;
  durationMs: number;
  intent?: string;
  goal?: string;
  realtime?: { used: boolean; sources: Array<{ title: string; url: string }> };
  imageGenerated?: { data: string; prompt: string };
  visionForced?: boolean;
  error?: string;
}

interface ProjectsResponse {
  projects: ProjectEntry[];
  db: DbStats | null;
  error?: string;
}

const CONTEXT_CHAR_CAP = 20000; // par fichier, dans le contexte artifact envoyé au modèle
const MAX_ATTACHMENTS = 4;
const VISUAL_MAX_BYTES = 6 * 1024 * 1024; // images/PDF ≤ 6 Mo
const TEXT_MAX_BYTES = 200 * 1024; // texte ≤ 200 Ko

const ACCEPTED_ATTR =
  ".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.md,.json,.csv,.py,.js,.html,.css,.ts";

/* Heuristique client pour prédire la recherche temps réel (affichage des étapes). */
const REALTIME_HINTS = [
  "actualit",
  "news",
  "aujourd",
  "prix",
  "météo",
  "meteo",
  "cours de",
  "dernière version",
  "derniere version",
  "dernier",
  "actuellement",
  "en ce moment",
  "score",
  "bourse",
  "bitcoin",
  "crypto",
];

const SUGGESTIONS = [
  { icon: Code2, title: "Crée un site vitrine pour mon café", sub: "Site web complet avec aperçu live" },
  { icon: MessageCircle, title: "Parlons architecture", sub: "Conseils sur ton stack ou ton projet" },
  { icon: Wrench, title: "Débogue mon erreur", sub: "Colle ton erreur, je la résous étape par étape" },
  { icon: Sparkles, title: "Écris un algorithme", sub: "Tri rapide, fibonacci, avec explications" },
  { icon: ImageIcon, title: "Génère une image de lune violette", sub: "Illustration IA, sans clé" },
];

/** JSON compact de l'artifact courant, injecté dans le dernier message utilisateur. */
function artifactContext(artifact: Artifact): string {
  const files = artifact.files.map((f) => ({
    path: f.path,
    content:
      f.content.length > CONTEXT_CHAR_CAP
        ? f.content.slice(0, CONTEXT_CHAR_CAP) + "\n...[tronqué]"
        : f.content,
  }));
  return `[Contexte — artifact courant du projet "${artifact.name}" (entry: ${artifact.entry}) :\n${JSON.stringify({ files })}\n]\n\n`;
}

function mimeFromFile(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    pdf: "application/pdf",
    txt: "text/plain",
    md: "text/markdown",
    json: "application/json",
    csv: "text/csv",
    py: "text/x-python",
    js: "text/javascript",
    html: "text/html",
    css: "text/css",
    ts: "text/typescript",
  };
  return map[ext] ?? "application/octet-stream";
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve(result.slice(result.indexOf(",") + 1)); // strip data:...;base64,
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/* --------------------------- Page --------------------------- */

export default function NocturnaPage() {
  const {
    hydrated,
    sessions,
    activeId,
    activeSession,
    newSession,
    sendMessage,
    appendAssistant,
    replaceLastAssistant,
    deleteSession,
    renameSession,
    clearAll,
    loadSession,
  } = useChatSessions();

  const [input, setInput] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [expectRealtime, setExpectRealtime] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<UploadAttachment[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const [models, setModels] = useState<ModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState("delfa-gemini-v3");

  const [panelOpen, setPanelOpen] = useState(false);
  const [mobileView, setMobileView] = useState<"chat" | "artifact">("chat");
  const [improving, setImproving] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(true); // desktop
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false); // mobile overlay
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [db, setDb] = useState<DbStats | null>(null);
  const [projectsLoading, setProjectsLoading] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const artifact = activeSession?.artifact ?? null;

  /* Modèles disponibles (défaut : Gemini v3 — Delfa API) */
  useEffect(() => {
    fetch("/api/nocturna/chat")
      .then((res) => res.json())
      .then((data: { models?: ModelOption[] }) => {
        setModels(data.models ?? []);
        const def = (data.models ?? []).find((m) => m.id === "delfa-gemini-v3" && m.available);
        const first = (data.models ?? []).find((m) => m.available);
        if (def) setSelectedModel(def.id);
        else if (first) setSelectedModel(first.id);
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
  }, [activeSession?.messages.length, waiting]);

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

  /* Version de l'artifact : nombre d'artifacts du même nom dans la session. */
  const artifactVersion = useMemo(() => {
    if (!activeSession || !artifact) return 1;
    let count = 0;
    for (const m of activeSession.messages) {
      if (m.role === "assistant" && m.artifact?.name === artifact.name) count++;
    }
    return Math.max(count, 1);
  }, [activeSession, artifact]);

  /* --- Uploads : validation + base64 côté client --- */
  const handleAddFiles = useCallback(
    (files: FileList | null) => {
      if (!files) return;
      setAttachments((prev) => {
        const next = [...prev];
        const errors: string[] = [];
        for (const file of Array.from(files)) {
          if (next.length >= MAX_ATTACHMENTS) {
            errors.push(`Maximum ${MAX_ATTACHMENTS} fichiers par message.`);
            break;
          }
          const mime = mimeFromFile(file);
          const isVisual = mime.startsWith("image/") || mime === "application/pdf";
          const limit = isVisual ? VISUAL_MAX_BYTES : TEXT_MAX_BYTES;
          if (file.size > limit) {
            errors.push(`${file.name} : trop lourd (max ${isVisual ? "6 Mo" : "200 Ko"}).`);
            continue;
          }
          const item: UploadAttachment = {
            name: file.name,
            mime,
            data: "",
            size: file.size,
            previewUrl: mime.startsWith("image/") ? URL.createObjectURL(file) : undefined,
          };
          void readFileAsBase64(file).then((data) => {
            setAttachments((cur) => {
              const idx = cur.findIndex(
                (c) => c.name === item.name && c.size === item.size && c.data === ""
              );
              if (idx === -1) return cur;
              const copy = [...cur];
              copy[idx] = { ...copy[idx], data };
              return copy;
            });
          });
          next.push(item);
        }
        if (errors.length > 0) setErrorMsg(errors.join(" "));
        return next;
      });
    },
    []
  );

  const handleRemoveAttachment = useCallback((index: number) => {
    setAttachments((prev) => {
      const previewUrl = prev[index]?.previewUrl;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  }, []);

  /* --- Appel API + mise à jour de la session --- */
  const callChat = useCallback(
    async (
      apiMessages: Array<{ role: "user" | "assistant"; content: string }>,
      opts?: {
        replace?: boolean;
        attachments?: UploadAttachment[];
      }
    ) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setWaiting(true);
      setErrorMsg(null);
      setElapsed(0);
      try {
        const payload: Record<string, unknown> = {
          messages: apiMessages,
          model: selectedModel,
        };
        const files = opts?.attachments ?? [];
        if (files.length > 0) {
          payload.attachments = files
            .filter((a) => a.data)
            .map((a) => ({ name: a.name, mime: a.mime, data: a.data, size: a.size }));
        }
        const res = await fetch("/api/nocturna/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const data = (await res.json()) as ChatResponse;
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);

        const meta = {
          intent: data.intent,
          sources: data.realtime?.used ? data.realtime.sources : undefined,
          durationMs: data.durationMs,
          image: data.imageGenerated,
        };
        if (opts?.replace) {
          replaceLastAssistant(data.reply, data.artifact, data.provider, data.model, meta);
        } else {
          appendAssistant(data.reply, data.artifact, data.provider, data.model, meta);
        }
        if (data.artifact) {
          setPanelOpen(true);
          setMobileView("chat");
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          // Génération interrompue : note légère dans la conversation.
          appendAssistant("*(génération interrompue)*", null);
        } else {
          setErrorMsg((err as Error).message);
        }
      } finally {
        setWaiting(false);
        setExpectRealtime(false);
        abortRef.current = null;
      }
    },
    [selectedModel, appendAssistant, replaceLastAssistant]
  );

  const handleSubmit = useCallback(() => {
    const text = input.trim();
    if (!text || waiting) return;
    const lower = text.toLowerCase();
    setExpectRealtime(REALTIME_HINTS.some((k) => lower.includes(k)));

    // Historique API construit AVANT l'ajout du message (source : session active).
    const prior = (activeSession?.messages ?? []).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    const context = artifact ? artifactContext(artifact) : "";

    const readyFiles = attachments.filter((a) => a.data);
    const attachmentMeta = attachments.map((a) => ({ name: a.name, mime: a.mime, size: a.size }));

    sendMessage({
      role: "user",
      content: text,
      ...(attachmentMeta.length > 0 ? { attachments: attachmentMeta } : {}),
    } as SessionMessage);
    setInput("");
    const files = [...attachments];
    setAttachments([]);
    void callChat([...prior, { role: "user", content: context + text }], {
      attachments: files.length === readyFiles.length ? files : readyFiles,
    });
  }, [input, waiting, activeSession, artifact, attachments, sendMessage, callChat]);

  const handleSuggestion = useCallback(
    (title: string) => {
      if (waiting) return;
      setExpectRealtime(false);
      sendMessage({ role: "user", content: title } as SessionMessage);
      void callChat([{ role: "user", content: title }]);
    },
    [waiting, sendMessage, callChat]
  );

  const handleImprove = useCallback(() => {
    if (!artifact || waiting) return;
    setImproving(true);
    setExpectRealtime(false);
    const text =
      "Améliore et corrige ce code : relis le projet, corrige les bugs, peaufine le design et la lisibilité, puis régénère l'artifact complet.";
    const prior = (activeSession?.messages ?? []).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    sendMessage({ role: "user", content: text } as SessionMessage);
    void callChat([...prior, { role: "user", content: artifactContext(artifact) + text }]).finally(
      () => setImproving(false)
    );
  }, [artifact, waiting, activeSession, sendMessage, callChat]);

  /* Régénérer : relance avec le même historique, remplace la dernière réponse. */
  const handleRegenerate = useCallback(() => {
    if (waiting) return;
    const msgs = activeSession?.messages ?? [];
    const lastAssistantPos = msgs.map((m) => m.role).lastIndexOf("assistant");
    if (lastAssistantPos === -1) return;
    const prior = msgs
      .slice(0, lastAssistantPos)
      .map((m) => ({ role: m.role, content: m.content }));
    setExpectRealtime(
      REALTIME_HINTS.some((k) => (msgs[lastAssistantPos - 1]?.content ?? "").toLowerCase().includes(k))
    );
    void callChat(prior, { replace: true });
  }, [waiting, activeSession, callChat]);

  /* Stop : AbortController client */
  const handleStop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  /* Export conversation en .md */
  const handleExport = useCallback(() => {
    if (!activeSession) return;
    const lines: string[] = [
      `# ${activeSession.title}`,
      "",
      `> Export Nocturna — ${new Date().toLocaleString("fr-FR")}`,
      "",
    ];
    for (const m of activeSession.messages) {
      if (m.role === "user") {
        lines.push(`**Utilisateur :**`, "", m.content, "");
        if (m.attachments?.length) {
          lines.push(`> 📎 ${m.attachments.map((a) => `${a.name} (${Math.round(a.size / 1024)} Ko)`).join(", ")}`, "");
        }
      } else {
        lines.push(`**Nocturna :**`, "", m.content, "");
        if (m.artifact) {
          lines.push(
            `> 📦 Projet **${m.artifact.name}** (entry: ${m.artifact.entry}) — fichiers : ${m.artifact.files.map((f) => f.path).join(", ")}`,
            ""
          );
        }
        if (m.image) {
          lines.push(`> 🖼️ Image générée : « ${m.image.prompt} »`, "");
        }
        if (m.sources?.length) {
          lines.push(`> 🌐 Sources : ${m.sources.map((s, i) => `[${i + 1}] ${s.title}`).join(" · ")}`, "");
        }
      }
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeSession.title.replace(/[^a-z0-9]+/gi, "_").slice(0, 40) || "conversation"}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [activeSession]);

  /* Copier un message */
  const handleCopyMessage = useCallback(async (idx: number, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((c) => (c === idx ? null : c)), 2000);
    } catch {
      /* clipboard indisponible */
    }
  }, []);

  const handleNewChat = useCallback(() => {
    newSession();
    setInput("");
    setErrorMsg(null);
    setPanelOpen(false);
    setMobileView("chat");
    setMobileSidebarOpen(false);
  }, [newSession]);

  const handleSelectSession = useCallback(
    (id: string) => {
      loadSession(id);
      setMobileSidebarOpen(false);
      setPanelOpen(true);
      setMobileView("chat");
    },
    [loadSession]
  );

  const handleDeleteSession = useCallback(
    (id: string) => {
      deleteSession(id);
      setPanelOpen(false);
    },
    [deleteSession]
  );

  const handleClearAll = useCallback(() => {
    clearAll();
    setPanelOpen(false);
  }, [clearAll]);

  /* Édition du titre (double-clic) */
  const startTitleEdit = useCallback(() => {
    if (!activeSession) return;
    setTitleDraft(activeSession.title);
    setEditingTitle(true);
  }, [activeSession]);

  const commitTitleEdit = useCallback(() => {
    if (activeId && titleDraft.trim()) renameSession(activeId, titleDraft);
    setEditingTitle(false);
  }, [activeId, titleDraft, renameSession]);

  const openArtifactCard = useCallback(() => {
    setPanelOpen(true);
    setMobileView("artifact");
  }, []);

  const messages = activeSession?.messages ?? [];
  const isEmpty = messages.length === 0 && !waiting;
  const hasArtifact = !!artifact;
  const canRegenerate =
    !waiting && messages.length > 0 && messages[messages.length - 1].role === "assistant";

  return (
    <div className="flex h-screen overflow-hidden bg-[#0d1117] text-[#e6edf3]">
      {/* Sidebar desktop (collapsible) + mobile (overlay) */}
      {(sidebarOpen || mobileSidebarOpen) && (
        <Sidebar
          sessions={sessions}
          activeId={activeId}
          hydrated={hydrated}
          onSelect={handleSelectSession}
          onNew={handleNewChat}
          onDelete={handleDeleteSession}
          onRename={renameSession}
          onClearAll={handleClearAll}
          mobileOpen={mobileSidebarOpen}
          onMobileClose={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Colonne conversation */}
      <section aria-label="Conversation" className="flex min-w-0 flex-1 flex-col">
        {/* Header façon barre d'onglet terminal */}
        <div className="group flex shrink-0 items-center gap-2 border-b border-[#30363d] bg-[#161b22] px-3 py-2.5 sm:px-4">
          {/* 3 points terminal */}
          <div className="flex shrink-0 items-center gap-1.5" aria-hidden>
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff7b72] opacity-70 transition-opacity duration-150 group-hover:animate-dot-glow" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#f2cc60] opacity-70 transition-opacity duration-150 group-hover:animate-dot-glow [animation-delay:150ms]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#7ee787] opacity-70 transition-opacity duration-150 group-hover:animate-dot-glow [animation-delay:300ms]" />
          </div>

          <button
            type="button"
            onClick={() => {
              if (window.matchMedia("(min-width: 768px)").matches) setSidebarOpen((o) => !o);
              else setMobileSidebarOpen(true);
            }}
            aria-label={sidebarOpen ? "Masquer l'historique" : "Afficher l'historique"}
            title="Historique des conversations"
            className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#8b949e] transition-all duration-150 hover:-translate-y-[1px] hover:bg-white/[0.06] hover:text-[#e6edf3]"
          >
            <PanelLeft className="h-4 w-4" aria-hidden />
          </button>

          {/* Titre de session éditable au double-clic */}
          {activeSession &&
            (editingTitle ? (
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitleEdit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitTitleEdit();
                  if (e.key === "Escape") setEditingTitle(false);
                }}
                autoFocus
                aria-label="Titre de la conversation"
                className="min-w-0 max-w-[320px] flex-1 rounded-lg border border-[#7c6cff]/60 bg-[#0d1117] px-3 py-1 font-mono text-sm text-[#e6edf3] outline-none"
              />
            ) : (
              <button
                type="button"
                onDoubleClick={startTitleEdit}
                title="Double-clic pour renommer"
                className="min-w-0 flex-1 truncate rounded-lg px-2 py-1 text-left font-mono text-sm text-[#8b949e] transition-colors duration-150 hover:bg-white/[0.04] hover:text-[#e6edf3] sm:max-w-[420px]"
              >
                {activeSession.title}
              </button>
            ))}
          {!activeSession && <span className="flex-1" />}

          <div className="flex shrink-0 items-center gap-1">
            {/* Export conversation */}
            {activeSession && activeSession.messages.length > 0 && (
              <button
                type="button"
                onClick={handleExport}
                aria-label="Exporter la conversation en markdown"
                title="Exporter la conversation (.md)"
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#8b949e] transition-all duration-150 hover:-translate-y-[1px] hover:bg-white/[0.06] hover:text-[#e6edf3]"
              >
                <Download className="h-4 w-4" aria-hidden />
              </button>
            )}
            {!sidebarOpen && (
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-gradient-to-r from-[#7c6cff] to-[#3ce6cf] px-3 py-1.5 font-mono text-xs font-medium text-white transition-all duration-150 hover:-translate-y-[1px] hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                <span className="hidden sm:inline">Nouveau chat</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Ouvrir le panneau des projets"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#8b949e] transition-all duration-150 hover:-translate-y-[1px] hover:bg-white/[0.06] hover:text-[#e6edf3]"
            >
              <FolderOpen className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Ouvrir le panneau de la base de données"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#8b949e] transition-all duration-150 hover:-translate-y-[1px] hover:bg-white/[0.06] hover:text-[#e6edf3]"
            >
              <Database className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>

        {/* Corps */}
        <div className="relative flex min-h-0 flex-1">
          {/* Messages + saisie */}
          <div
            className={`flex min-w-0 flex-1 flex-col ${
              mobileView === "artifact" && hasArtifact ? "hidden md:flex" : "flex"
            }`}
          >
            {isEmpty ? (
              /* État initial façon Claude, centré dans la colonne */
              <div className="flex flex-1 flex-col items-center justify-center px-5 pb-4">
                <span aria-hidden className="animate-moon-halo text-5xl">
                  🌙
                </span>
                <h1 className="mt-4 text-center font-serif font-normal text-[#e6edf3] [font-size:clamp(30px,5vw,42px)]">
                  Que souhaitez-vous faire ? <span className="animate-caret font-mono text-[#3ce6cf]">▌</span>
                </h1>
                <p className="mt-2 text-center text-[15px] text-[#8b949e]">
                  L&apos;agent de{" "}
                  <span className="bg-gradient-to-r from-[#7c6cff] to-[#3ce6cf] bg-clip-text font-medium text-transparent">
                    Delfa Frost
                  </span>{" "}
                  qui comprend, conseille et code.
                </p>

                <div className="mt-9 grid w-full max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
                  {SUGGESTIONS.map((s) => {
                    const Icon = s.icon;
                    return (
                      <button
                        key={s.title}
                        type="button"
                        onClick={() => handleSuggestion(s.title)}
                        className="group flex items-start gap-3 rounded-2xl border border-[#30363d] bg-[#161b22] px-4 py-3.5 text-left transition-all duration-150 hover:-translate-y-[1px] hover:border-[#7c6cff]/60 hover:shadow-[0_4px_20px_rgba(124,108,255,0.15)]"
                      >
                        <Icon
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#3ce6cf]/80 transition-colors duration-150 group-hover:text-[#3ce6cf]"
                          aria-hidden
                        />
                        <span className="min-w-0">
                          <span className="block text-[14px] font-medium text-[#e6edf3]">{s.title}</span>
                          <span className="block font-mono text-xs text-[#8b949e]">{s.sub}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="mx-auto w-full max-w-[760px] flex-1 overflow-y-auto px-4 py-6 sm:px-6">
                {messages.map((m, i) => (
                  <div key={i} className="group/msg animate-fade-up mb-5">
                    {m.role === "user" ? (
                      <div className="flex flex-col items-end">
                        <div className="max-w-[85%] rounded-[18px] border border-[#30363d] bg-[#1c2733] px-4 py-2.5 text-[15px] leading-relaxed text-[#e6edf3]">
                          {m.content}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5">
                          {m.attachments && m.attachments.length > 0 && (
                            <span className="font-mono text-[10px] text-[#555f6e]">
                              📎 {m.attachments.map((a) => a.name).join(", ")}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(i, m.content)}
                            aria-label="Copier le message"
                            className="flex h-6 w-6 items-center justify-center rounded-md text-[#555f6e] opacity-0 transition-all duration-150 hover:text-[#e6edf3] group-hover/msg:opacity-100"
                          >
                            {copiedIdx === i ? (
                              <Check className="h-3.5 w-3.5 text-[#7ee787]" aria-hidden />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden />
                            )}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <Markdown>{m.content}</Markdown>

                        {/* Image générée */}
                        {m.image && (
                          <div className="mt-3 inline-flex flex-col gap-2 rounded-2xl border border-[#30363d] bg-[#161b22] p-3">
                            <img
                              src={m.image.data}
                              alt={`Image générée : ${m.image.prompt}`}
                              className="max-w-[400px] rounded-2xl"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const [meta, b64] = m.image!.data.split(",");
                                  const mime = meta.slice(5, meta.indexOf(";")) || "image/jpeg";
                                  const bin = atob(b64);
                                  const buf = new Uint8Array(bin.length);
                                  for (let j = 0; j < bin.length; j++) buf[j] = bin.charCodeAt(j);
                                  const blob = new Blob([buf], { type: mime });
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement("a");
                                  a.href = url;
                                  a.download = "nocturna-image.jpg";
                                  a.click();
                                  URL.revokeObjectURL(url);
                                }}
                                className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border border-[#30363d] px-3 py-1 font-mono text-xs text-[#8b949e] transition-colors duration-150 hover:text-[#e6edf3]"
                              >
                                <Download className="h-3 w-3" aria-hidden />
                                Télécharger
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(-1 - i, m.image!.prompt)}
                                className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border border-[#30363d] px-3 py-1 font-mono text-xs text-[#8b949e] transition-colors duration-150 hover:text-[#e6edf3]"
                              >
                                {copiedIdx === -1 - i ? (
                                  <>
                                    <Check className="h-3 w-3 text-[#7ee787]" aria-hidden /> Copié
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" aria-hidden /> Copier le prompt
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        )}

                        {m.artifact && (
                          <button
                            type="button"
                            onClick={openArtifactCard}
                            className="mt-2 flex w-full items-center gap-3 rounded-2xl border border-[#30363d] bg-[#161b22] px-4 py-3 text-left transition-all duration-150 hover:-translate-y-[1px] hover:border-[#3ce6cf]/60"
                          >
                            <Package className="h-5 w-5 shrink-0 text-[#3ce6cf]" aria-hidden />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-mono text-[14px] text-[#e6edf3]">
                                📦 {m.artifact.name}
                              </span>
                              <span className="block font-mono text-xs text-[#8b949e]">
                                {m.artifact.files.length} fichier
                                {m.artifact.files.length > 1 ? "s" : ""} · Aperçu / Ouvrir
                              </span>
                            </span>
                          </button>
                        )}

                        {/* Meta temps réel + actions */}
                        <div className="mt-1.5 flex items-center gap-3">
                          <p className="font-mono text-[11px] text-[#555f6e]">
                            {m.intent && <span className="text-[#d2a8ff]">{m.intent}</span>}
                            {m.intent && m.provider && " · "}
                            {m.provider && <span>{m.provider}</span>}
                            {m.durationMs && ` · ${(m.durationMs / 1000).toFixed(1)}s`}
                            {m.sources && m.sources.length > 0 && (
                              <span className="text-[#79c0ff]"> · 🌐 {m.sources.length} sources citées</span>
                            )}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(i, m.content)}
                            aria-label="Copier la réponse"
                            className="flex h-6 w-6 items-center justify-center rounded-md text-[#555f6e] opacity-0 transition-all duration-150 hover:text-[#e6edf3] group-hover/msg:opacity-100"
                          >
                            {copiedIdx === i ? (
                              <Check className="h-3.5 w-3.5 text-[#7ee787]" aria-hidden />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden />
                            )}
                          </button>
                          {canRegenerate && i === messages.length - 1 && (
                            <button
                              type="button"
                              onClick={handleRegenerate}
                              aria-label="Régénérer la réponse"
                              title="Régénérer"
                              className="flex h-6 w-6 items-center justify-center rounded-md text-[#555f6e] opacity-0 transition-all duration-150 hover:text-[#e6edf3] group-hover/msg:opacity-100"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {waiting && <TerminalLoader showRealtime={expectRealtime} elapsed={elapsed} />}

                {errorMsg && (
                  <div role="alert" className="mb-5 rounded-2xl border border-[#ff7b72]/40 bg-[#161b22] px-4 py-3">
                    <p className="text-sm text-[#e6edf3]/85">Oups, un souci est survenu : {errorMsg}</p>
                    <button
                      type="button"
                      onClick={handleSubmit}
                      className="mt-2 inline-flex min-h-[36px] items-center rounded-full bg-gradient-to-r from-[#7c6cff] to-[#3ce6cf] px-4 py-1.5 text-sm font-medium text-white transition-all duration-150 hover:-translate-y-[1px]"
                    >
                      Réessayer
                    </button>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            )}

            {/* Saisie */}
            <div className="shrink-0 bg-[#0d1117] px-4 pb-4 pt-2 sm:px-6">
              <div className="mx-auto max-w-[760px]">
                <ChatInput
                  value={input}
                  onChange={setInput}
                  onSubmit={handleSubmit}
                  disabled={waiting}
                  waiting={waiting}
                  onStop={handleStop}
                  attachments={attachments}
                  onAddFiles={handleAddFiles}
                  onRemoveAttachment={handleRemoveAttachment}
                  models={models}
                  selectedModel={selectedModel}
                  onModelChange={setSelectedModel}
                />
              </div>
            </div>
          </div>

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
            <div className="fixed inset-0 z-40 flex bg-[#0d1117] md:hidden">
              <ArtifactPanel
                artifact={artifact}
                version={artifactVersion}
                onClose={() => setMobileView("chat")}
                onImprove={handleImprove}
                improving={improving}
              />
            </div>
          )}

          {/* Bouton flottant mobile "Aperçu" */}
          {artifact && mobileView === "chat" && (
            <button
              type="button"
              onClick={() => setMobileView("artifact")}
              className="fixed bottom-24 right-4 z-30 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-gradient-to-r from-[#7c6cff] to-[#3ce6cf] px-4 py-2.5 font-mono text-sm font-medium text-white shadow-lg transition-all duration-150 hover:-translate-y-[1px] md:hidden"
            >
              <Package className="h-4 w-4" aria-hidden />
              Aperçu
            </button>
          )}
        </div>
      </section>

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
