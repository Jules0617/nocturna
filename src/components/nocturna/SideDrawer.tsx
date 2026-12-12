"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import ProjectExplorer, { type ProjectEntry } from "@/components/nocturna/ProjectExplorer";
import DatabasePanel, { type DbStats } from "@/components/nocturna/DatabasePanel";

interface SideDrawerProps {
  open: boolean;
  onClose: () => void;
  projects: ProjectEntry[];
  projectsLoading: boolean;
  onRefresh: () => void;
  db: DbStats | null;
  highlight?: string;
}

export default function SideDrawer({
  open,
  onClose,
  projects,
  projectsLoading,
  onRefresh,
  db,
  highlight,
}: SideDrawerProps) {
  // Fermeture avec Escape.
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Projets et base de données"
    >
      {/* Fond cliquable */}
      <button
        type="button"
        aria-label="Fermer le panneau"
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-black/50"
      />

      {/* Panneau */}
      <aside className="relative flex h-full w-full max-w-lg flex-col overflow-y-auto border-l border-white/10 bg-[#0f1220] p-4 shadow-2xl [scrollbar-width:thin] sm:p-6 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/10 [&::-webkit-scrollbar-track]:bg-transparent">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#e8eaf6]">Projets &amp; mémoire</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 text-[#9aa1c9] transition hover:bg-white/[0.06] hover:text-[#e8eaf6]"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="space-y-6 pb-6">
          <ProjectExplorer
            projects={projects}
            loading={projectsLoading}
            onRefresh={onRefresh}
            highlight={highlight}
          />
          <DatabasePanel db={db} loading={projectsLoading} onRefresh={onRefresh} />
        </div>
      </aside>
    </div>
  );
}
