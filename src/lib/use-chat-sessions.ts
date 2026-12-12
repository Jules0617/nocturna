"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/* --------------------------- Types --------------------------- */

export interface SessionArtifact {
  name: string;
  entry: string;
  files: Array<{ path: string; content: string }>;
}

export interface SessionMessage {
  role: "user" | "assistant";
  content: string;
  artifact?: SessionArtifact | null;
  provider?: string;
  model?: string;
  intent?: string;
  sources?: Array<{ title: string; url: string }>;
  durationMs?: number;
  /** Métadonnées des fichiers joints (jamais le contenu base64). */
  attachments?: Array<{ name: string; mime: string; size: number }>;
  /** Image générée (dataURI ~30-100 Ko, persistable). */
  image?: { data: string; prompt: string };
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: SessionMessage[];
  artifact?: SessionArtifact | null; // dernière artifact (recharge le panneau)
}

const SESSIONS_KEY = "nocturna_sessions";
const ACTIVE_KEY = "nocturna_sessions_active";
const LEGACY_KEY = "nocturna_chat"; // ancienne clé mono-conversation (task 3)
const MAX_SESSIONS = 50;
const MAX_MESSAGES = 80;

function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `s_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function capSessions(list: ChatSession[]): ChatSession[] {
  if (list.length <= MAX_SESSIONS) return list;
  const sorted = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  return sorted.slice(0, MAX_SESSIONS);
}

function truncateMessages(messages: SessionMessage[]): SessionMessage[] {
  return messages.slice(-MAX_MESSAGES);
}

/** Version allégée pour le fallback quota : contenus d'artifacts tronqués. */
function slimSessions(sessions: ChatSession[]): ChatSession[] {
  return sessions.map((s) => ({
    ...s,
    messages: s.messages.map((m) => ({
      ...m,
      artifact: m.artifact
        ? {
            ...m.artifact,
            files: m.artifact.files.map((f) => ({
              ...f,
              content: f.content.length > 4000 ? f.content.slice(0, 4000) : f.content,
            })),
          }
        : m.artifact,
    })),
    artifact: s.artifact
      ? {
          ...s.artifact,
          files: s.artifact.files.map((f) => ({
            ...f,
            content: f.content.length > 4000 ? f.content.slice(0, 4000) : f.content,
          })),
        }
      : s.artifact,
  }));
}

/** Persiste ; retourne false si le quota localStorage est dépassé. */
function persist(sessions: ChatSession[], activeId: string | null): boolean {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions.slice(0, MAX_SESSIONS)));
    if (activeId) localStorage.setItem(ACTIVE_KEY, activeId);
    else localStorage.removeItem(ACTIVE_KEY);
    return true;
  } catch {
    // Quota dépassé : réessaie avec une version allégée (artifacts tronqués).
    try {
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(slimSessions(sessions.slice(0, MAX_SESSIONS))));
      return false;
    } catch {
      return false;
    }
  }
}

/** Migration : ancienne clé "nocturna_chat" (task 3) → une session unique. */
function migrateLegacy(): ChatSession[] {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
    if (!Array.isArray(parsed) || parsed.length === 0) return [];
    const messages: SessionMessage[] = [];
    let artifact: SessionArtifact | null = null;
    for (const m of parsed) {
      const role = m.role === "assistant" ? "assistant" : m.role === "user" ? "user" : null;
      const content = typeof m.content === "string" ? m.content : "";
      if (!role || !content) continue;
      const msgArtifact = (m.artifact ?? null) as SessionArtifact | null;
      if (msgArtifact && typeof msgArtifact.name === "string" && Array.isArray(msgArtifact.files)) {
        artifact = msgArtifact;
      }
      messages.push({ role, content, artifact: msgArtifact });
    }
    if (messages.length === 0) return [];
    const firstUser = messages.find((m) => m.role === "user");
    const now = Date.now();
    return [
      {
        id: makeId(),
        title: firstUser ? firstUser.content.slice(0, 60) : "Conversation importée",
        createdAt: now,
        updatedAt: now,
        messages: messages.slice(-MAX_MESSAGES),
        artifact,
      },
    ];
  } catch {
    return [];
  }
}

function loadState(): { sessions: ChatSession[]; activeId: string | null } {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ChatSession[];
      if (Array.isArray(parsed)) {
        const sessions = parsed.filter(
          (s) => s && typeof s.id === "string" && Array.isArray(s.messages)
        );
        const storedActive = localStorage.getItem(ACTIVE_KEY);
        const activeId =
          storedActive && sessions.some((s) => s.id === storedActive) ? storedActive : null;
        return { sessions, activeId };
      }
    }
    // Pas de données nouvelles → tente la migration legacy.
    const migrated = migrateLegacy();
    if (migrated.length > 0) {
      persist(migrated, migrated[0].id);
      try {
        localStorage.removeItem(LEGACY_KEY);
      } catch {
        /* ignore */
      }
      return { sessions: migrated, activeId: migrated[0].id };
    }
    return { sessions: [], activeId: null };
  } catch {
    return { sessions: [], activeId: null };
  }
}

/* --------------------------- Hook --------------------------- */

export function useChatSessions() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [storageWarning, setStorageWarning] = useState(false);
  const activeIdRef = useRef<string | null>(null);

  // Chargement APRÈS le montage (pas pendant le SSR → pas de mismatch d'hydratation).
  // Passe par un timer pour éviter les cascades de rendus synchrones.
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      if (cancelled) return;
      const { sessions: s, activeId: a } = loadState();
      setSessions(s);
      activeIdRef.current = a;
      setActiveId(a);
      setHydrated(true);
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, []);

  // Persistance write-through à chaque mutation.
  useEffect(() => {
    if (!hydrated) return;
    const ok = persist(sessions, activeId);
    // Le warning reflète le résultat de l'écriture réelle dans localStorage.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStorageWarning(!ok);
  }, [sessions, activeId, hydrated]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeId) ?? null,
    [sessions, activeId]
  );

  /** Ajoute un message utilisateur ; crée la session au 1er message (id vide avant). */
  const sendMessage = useCallback((msg: SessionMessage) => {
    const current = activeIdRef.current;
    if (!current) {
      const session: ChatSession = {
        id: makeId(),
        title: msg.content.slice(0, 60) || "Nouvelle conversation",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: [msg],
        artifact: null,
      };
      activeIdRef.current = session.id;
      setActiveId(session.id);
      setSessions((prev) => capSessions([session, ...prev]));
    } else {
      setSessions((prev) =>
        capSessions(
          prev.map((s) =>
            s.id === current
              ? { ...s, updatedAt: Date.now(), messages: truncateMessages([...s.messages, msg]) }
              : s
          )
        )
      );
    }
  }, []);

  /** Ajoute la réponse assistant à la session active ; met à jour la dernière artifact. */
  const appendAssistant = useCallback(
    (
      reply: string,
      artifact: SessionArtifact | null,
      provider?: string,
      model?: string,
      meta?: {
        intent?: string;
        sources?: Array<{ title: string; url: string }>;
        durationMs?: number;
        image?: { data: string; prompt: string };
      }
    ) => {
      const current = activeIdRef.current;
      if (!current) return;
      setSessions((prev) =>
        capSessions(
          prev.map((s) =>
            s.id === current
              ? {
                  ...s,
                  updatedAt: Date.now(),
                  messages: truncateMessages([
                    ...s.messages,
                    {
                      role: "assistant" as const,
                      content: reply,
                      artifact,
                      provider,
                      model,
                      intent: meta?.intent,
                      sources: meta?.sources,
                      durationMs: meta?.durationMs,
                      image: meta?.image,
                    },
                  ]),
                  artifact: artifact ?? s.artifact ?? null,
                }
              : s
          )
        )
      );
    },
    []
  );

  /** Remplace la dernière réponse assistant (bouton Régénérer). */
  const replaceLastAssistant = useCallback(
    (
      reply: string,
      artifact: SessionArtifact | null,
      provider?: string,
      model?: string,
      meta?: {
        intent?: string;
        sources?: Array<{ title: string; url: string }>;
        durationMs?: number;
        image?: { data: string; prompt: string };
      }
    ) => {
      const current = activeIdRef.current;
      if (!current) return;
      setSessions((prev) =>
        capSessions(
          prev.map((s) => {
            if (s.id !== current) return s;
            const messages = [...s.messages];
            for (let i = messages.length - 1; i >= 0; i--) {
              if (messages[i].role === "assistant") {
                messages[i] = {
                  ...messages[i],
                  content: reply,
                  artifact,
                  provider,
                  model,
                  intent: meta?.intent,
                  sources: meta?.sources,
                  durationMs: meta?.durationMs,
                  image: meta?.image,
                };
                break;
              }
            }
            return { ...s, updatedAt: Date.now(), messages, artifact: artifact ?? s.artifact ?? null };
          })
        )
      );
    },
    []
  );

  /** Remplace l'artifact du dernier message assistant (utile pour "Améliorer"). */
  const updateLastAssistant = useCallback((artifact: SessionArtifact | null) => {
    const current = activeIdRef.current;
    if (!current) return;
    setSessions((prev) =>
      capSessions(
        prev.map((s) => {
          if (s.id !== current) return s;
          const messages = [...s.messages];
          for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i].role === "assistant") {
              messages[i] = { ...messages[i], artifact };
              break;
            }
          }
          return { ...s, updatedAt: Date.now(), messages, artifact: artifact ?? s.artifact ?? null };
        })
      )
    );
  }, []);

  /** Nouvelle conversation : id vide tant que pas de 1er message. */
  const newSession = useCallback(() => {
    activeIdRef.current = null;
    setActiveId(null);
  }, []);

  const loadSession = useCallback((id: string) => {
    activeIdRef.current = id;
    setActiveId(id);
  }, []);

  const deleteSession = useCallback((id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeIdRef.current === id) {
        const mostRecent =
          next.length > 0 ? [...next].sort((a, b) => b.updatedAt - a.updatedAt)[0].id : null;
        activeIdRef.current = mostRecent;
        setActiveId(mostRecent);
      }
      return next;
    });
  }, []);

  const renameSession = useCallback((id: string, title: string) => {
    const clean = title.trim().slice(0, 80);
    if (!clean) return;
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title: clean } : s)));
  }, []);

  const clearAll = useCallback(() => {
    setSessions([]);
    activeIdRef.current = null;
    setActiveId(null);
  }, []);

  return {
    hydrated,
    sessions,
    activeId,
    activeSession,
    storageWarning,
    newSession,
    sendMessage,
    appendAssistant,
    replaceLastAssistant,
    updateLastAssistant,
    deleteSession,
    renameSession,
    clearAll,
    loadSession,
  };
}
