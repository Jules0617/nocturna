"use client";

import { useMemo, useState } from "react";
import { Package, Plus, Search, Trash2, X } from "lucide-react";
import type { ChatSession } from "@/lib/use-chat-sessions";

interface SidebarProps {
  sessions: ChatSession[];
  activeId: string | null;
  hydrated: boolean;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onClearAll: () => void;
  /* Desktop : la sidebar est collapsible ; Mobile : overlay drawer */
  mobileOpen: boolean;
  onMobileClose: () => void;
}

type Period = "today" | "yesterday" | "week" | "older";

const PERIOD_LABELS: Record<Period, string> = {
  today: "Aujourd'hui",
  yesterday: "Hier",
  week: "7 derniers jours",
  older: "Plus ancien",
};

function periodOf(updatedAt: number): Period {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86_400_000;
  if (updatedAt >= startOfToday) return "today";
  if (updatedAt >= startOfToday - day) return "yesterday";
  if (updatedAt >= startOfToday - 7 * day) return "week";
  return "older";
}

const PERIOD_ORDER: Period[] = ["today", "yesterday", "week", "older"];

export default function Sidebar({
  sessions,
  activeId,
  hydrated,
  onSelect,
  onNew,
  onDelete,
  onRename,
  onClearAll,
  mobileOpen,
  onMobileClose,
}: SidebarProps) {
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? sessions.filter(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            s.messages.some((m) => m.content.toLowerCase().includes(q))
        )
      : sessions;
    const sorted = [...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
    const out: Array<{ period: Period; items: ChatSession[] }> = [];
    for (const period of PERIOD_ORDER) {
      const items = sorted.filter((s) => periodOf(s.updatedAt) === period);
      if (items.length > 0) out.push({ period, items });
    }
    return out;
  }, [sessions, query]);

  const handleDelete = (id: string) => {
    if (window.confirm("Supprimer cette conversation ?")) onDelete(id);
  };

  const startRename = (session: ChatSession) => {
    setEditingId(session.id);
    setEditValue(session.title);
  };

  const commitRename = () => {
    if (editingId) onRename(editingId, editValue);
    setEditingId(null);
  };

  const content = (
    <div className="flex h-full w-[280px] shrink-0 flex-col bg-[#f2efe9]">
      {/* Logo */}
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <button
          type="button"
          onClick={onNew}
          className="flex items-center gap-2 rounded-full px-1 py-0.5 transition-colors duration-150 hover:bg-black/[0.04]"
          aria-label="Nocturna"
        >
          <span aria-hidden className="text-lg leading-none">
            🌙
          </span>
          <span className="font-serif text-[16px] font-medium text-[#2d2a26]">Nocturna</span>
        </button>
        {/* Fermer : mobile uniquement */}
        <button
          type="button"
          onClick={onMobileClose}
          aria-label="Fermer le menu"
          className="flex h-8 w-8 items-center justify-center rounded-full text-[#2d2a26]/60 transition-colors duration-150 hover:bg-black/[0.05] md:hidden"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {/* Nouveau chat */}
      <div className="px-3 pt-2">
        <button
          type="button"
          onClick={onNew}
          className="flex min-h-[44px] w-full items-center gap-2 rounded-xl bg-[#2d2a26] px-4 py-2.5 text-sm font-medium text-white transition-opacity duration-150 hover:opacity-90"
        >
          <Plus className="h-4 w-4" aria-hidden />
          Nouveau chat
        </button>
      </div>

      {/* Recherche */}
      <div className="px-3 pt-3">
        <div className="flex items-center gap-2 rounded-xl border border-black/[0.08] bg-white px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-[#2d2a26]/40" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher..."
            aria-label="Rechercher dans les conversations"
            className="w-full bg-transparent text-sm text-[#2d2a26] outline-none placeholder:text-[#2d2a26]/40"
          />
        </div>
      </div>

      {/* Liste des sessions */}
      <nav
        aria-label="Historique des conversations"
        className="mt-2 min-h-0 flex-1 overflow-y-auto px-3 pb-2 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-black/15 [&::-webkit-scrollbar-track]:bg-transparent"
      >
        {!hydrated && <p className="px-2 py-3 text-xs text-[#2d2a26]/40">Chargement...</p>}
        {hydrated && sessions.length === 0 && (
          <p className="px-2 py-3 text-xs text-[#2d2a26]/45">
            Aucune conversation. Lance-toi avec un premier message !
          </p>
        )}
        {hydrated && sessions.length > 0 && groups.length === 0 && (
          <p className="px-2 py-3 text-xs text-[#2d2a26]/45">Aucun résultat pour cette recherche.</p>
        )}

        {groups.map(({ period, items }) => (
          <div key={period} className="mb-2">
            <p className="px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-[#2d2a26]/40">
              {PERIOD_LABELS[period]}
            </p>
            <ul>
              {items.map((s) => {
                const isActive = s.id === activeId;
                return (
                  <li key={s.id}>
                    {editingId === s.id ? (
                      <input
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename();
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        autoFocus
                        aria-label="Renommer la conversation"
                        className="w-full rounded-lg border border-black/20 bg-white px-3 py-2 text-sm text-[#2d2a26] outline-none"
                      />
                    ) : (
                      <div
                        className={`group flex items-center rounded-lg transition-colors duration-150 ${
                          isActive ? "bg-[#e8e2d9]" : "hover:bg-black/[0.04]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelect(s.id)}
                          onDoubleClick={() => startRename(s)}
                          className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left"
                          title={s.title}
                        >
                          <span
                            className={`min-w-0 flex-1 truncate text-sm ${
                              isActive ? "font-medium text-[#2d2a26]" : "text-[#2d2a26]/80"
                            }`}
                          >
                            {s.title}
                          </span>
                          {s.artifact && (
                            <Package
                              className="h-3.5 w-3.5 shrink-0 text-[#2d2a26]/50"
                              aria-label="Contient un projet"
                            />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s.id)}
                          aria-label={`Supprimer ${s.title}`}
                          className="mr-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#2d2a26]/40 opacity-100 transition-colors duration-150 hover:bg-black/[0.06] hover:text-[#2d2a26] md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-black/[0.06] px-4 py-3">
        <button
          type="button"
          onClick={() => {
            if (sessions.length > 0 && window.confirm("Vider tout l'historique des conversations ?")) {
              onClearAll();
            }
          }}
          className="text-xs text-[#2d2a26]/50 transition-colors duration-150 hover:text-[#2d2a26]"
        >
          Vider l&apos;historique
        </button>
        <span className="text-xs text-[#2d2a26]/40">
          {sessions.length} conversation{sessions.length > 1 ? "s" : ""}
        </span>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop : colonne fixe */}
      <div className="hidden h-full md:block">{content}</div>

      {/* Mobile : overlay drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Historique">
          <button
            type="button"
            aria-label="Fermer le menu"
            onClick={onMobileClose}
            className="absolute inset-0 h-full w-full cursor-default bg-black/40"
          />
          <div className="absolute inset-y-0 left-0 shadow-2xl">{content}</div>
        </div>
      )}
    </>
  );
}
