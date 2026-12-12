"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  RefreshCw,
} from "lucide-react";

export interface ProjectEntry {
  name: string;
  files: number;
  size: number;
  modified: string;
}

interface TreeEntry {
  path: string;
  size: number;
  isDir: boolean;
}

interface FileContent {
  path: string;
  content: string;
  binary: boolean;
  truncated: boolean;
}

interface ProjectExplorerProps {
  projects: ProjectEntry[];
  loading: boolean;
  onRefresh: () => void;
  highlight?: string;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

const SCROLLBAR =
  "[scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/10 [&::-webkit-scrollbar-track]:bg-transparent";

export default function ProjectExplorer({
  projects,
  loading,
  onRefresh,
  highlight,
}: ProjectExplorerProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [tree, setTree] = useState<TreeEntry[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [file, setFile] = useState<FileContent | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const openProject = useCallback(async (name: string) => {
    setSelected(name);
    setTree([]);
    setFile(null);
    setPreviewOpen(false);
    setPreviewHtml(null);
    setPreviewError(null);
    setTreeLoading(true);
    setTreeError(null);
    try {
      const res = await fetch(`/api/nocturna/project?name=${encodeURIComponent(name)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setTree(data.files as TreeEntry[]);
    } catch (err) {
      setTreeError((err as Error).message);
    } finally {
      setTreeLoading(false);
    }
  }, []);

  const openFile = useCallback(async (projectName: string, relPath: string) => {
    setFileLoading(true);
    setPreviewOpen(false);
    setPreviewHtml(null);
    setPreviewError(null);
    try {
      const res = await fetch(
        `/api/nocturna/project?name=${encodeURIComponent(projectName)}&file=${encodeURIComponent(relPath)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setFile(data as FileContent);
    } catch (err) {
      setFile({
        path: relPath,
        content: `Erreur de lecture : ${(err as Error).message}`,
        binary: false,
        truncated: false,
      });
    } finally {
      setFileLoading(false);
    }
  }, []);

  // Charge le HTML avec assets inlinés depuis /api/nocturna/preview.
  const loadPreview = useCallback(async (projectName: string, relPath: string) => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await fetch(
        `/api/nocturna/preview?name=${encodeURIComponent(projectName)}&file=${encodeURIComponent(relPath)}`
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      const html = await res.text();
      setPreviewHtml(html);
    } catch (err) {
      setPreviewError((err as Error).message);
      setPreviewHtml(null);
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  const togglePreview = useCallback(() => {
    setPreviewOpen((open) => {
      const next = !open;
      if (next && selected && file && !previewHtml && !previewLoading) {
        void loadPreview(selected, file.path);
      }
      return next;
    });
  }, [selected, file, previewHtml, previewLoading, loadPreview]);

  // Ouvre automatiquement le projet fraîchement généré quand il apparaît.
  useEffect(() => {
    if (highlight && projects.some((p) => p.name === highlight) && selected !== highlight) {
      void openProject(highlight);
    }
  }, [highlight, projects, selected, openProject]);

  const selectedProject = projects.find((p) => p.name === selected);
  const isHtml = file?.path.endsWith(".html") && !file.binary;

  return (
    <section
      aria-labelledby="explorer-title"
      className="animate-fade-in-up rounded-2xl border border-white/10 bg-white/[0.03] p-4 shadow-xl shadow-black/20 backdrop-blur-sm sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="explorer-title" className="flex items-center gap-2 text-lg font-semibold text-[#e8eaf6]">
          <FolderOpen className="h-5 w-5 text-[#a99dff]" aria-hidden />
          Explorateur de projets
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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
        {/* Liste des projets */}
        <div
          aria-label="Liste des projets"
          className={`max-h-96 overflow-y-auto rounded-xl border border-white/10 bg-[#0a0d18] ${SCROLLBAR}`}
        >
          {projects.length === 0 && !loading && (
            <p className="p-4 text-sm text-[#5c6389]">
              Aucun projet généré pour le moment.
            </p>
          )}
          {projects.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => void openProject(p.name)}
              className={`flex w-full items-start gap-2 border-b border-white/[0.06] px-3 py-2.5 text-left transition last:border-b-0 ${
                selected === p.name
                  ? "bg-[#7c6cff]/15 text-[#e8eaf6]"
                  : "text-[#9aa1c9] hover:bg-white/[0.05] hover:text-[#e8eaf6]"
              }`}
            >
              <Folder className="mt-0.5 h-4 w-4 shrink-0 text-[#a99dff]" aria-hidden />
              <span className="min-w-0">
                <span className="block truncate font-mono text-sm font-medium">{p.name}</span>
                <span className="block text-xs text-[#5c6389]">
                  {p.files} fichiers · {formatSize(p.size)} ·{" "}
                  {new Date(p.modified).toLocaleDateString("fr-FR")}
                </span>
              </span>
            </button>
          ))}
        </div>

        {/* Arborescence + contenu */}
        <div className="min-w-0">
          {!selected && (
            <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-[#5c6389]">
              Sélectionne un projet à gauche pour explorer son arborescence.
            </p>
          )}

          {selected && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[240px_1fr]">
              <div className={`max-h-96 overflow-y-auto rounded-xl border border-white/10 bg-[#0a0d18] p-2 ${SCROLLBAR}`}>
                <p className="mb-1 px-2 font-mono text-xs font-semibold text-[#a99dff]">
                  {selected}
                </p>
                {treeLoading && <p className="px-2 py-1 text-xs text-[#5c6389]">Chargement...</p>}
                {treeError && (
                  <p role="alert" className="px-2 py-1 text-xs text-red-300">{treeError}</p>
                )}
                {tree.map((entry) => {
                  const depth = entry.path.split("/").length - 1;
                  if (entry.isDir) {
                    return (
                      <div
                        key={entry.path}
                        className="flex items-center gap-1 px-2 py-1 font-mono text-xs text-[#9aa1c9]"
                        style={{ paddingLeft: `${8 + depth * 14}px` }}
                      >
                        <ChevronRight className="h-3 w-3 text-[#5c6389]" aria-hidden />
                        <Folder className="h-3.5 w-3.5 text-[#a99dff]" aria-hidden />
                        <span className="truncate">{entry.path.split("/").pop()}</span>
                      </div>
                    );
                  }
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => void openFile(selected, entry.path)}
                      className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left font-mono text-xs transition ${
                        file?.path === entry.path
                          ? "bg-[#7c6cff]/20 text-[#e8eaf6]"
                          : "text-[#9aa1c9] hover:bg-white/[0.05] hover:text-[#e8eaf6]"
                      }`}
                      style={{ paddingLeft: `${8 + depth * 14}px` }}
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0 text-[#5c6389]" aria-hidden />
                      <span className="truncate">{entry.path.split("/").pop()}</span>
                    </button>
                  );
                })}
              </div>

              <div className="min-w-0 rounded-xl border border-white/10 bg-[#0a0d18]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-2.5">
                  <p className="flex min-w-0 items-center gap-2 font-mono text-xs text-[#9aa1c9]">
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#a99dff]" aria-hidden />
                    <span className="truncate">{file?.path ?? "aucun fichier sélectionné"}</span>
                    {file?.truncated && (
                      <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-[#a99dff]">
                        tronqué 50 Ko
                      </span>
                    )}
                  </p>
                  {isHtml && (
                    <button
                      type="button"
                      onClick={togglePreview}
                      className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg border border-[#7c6cff]/50 bg-[#7c6cff]/10 px-3 py-1 text-xs font-medium text-[#a99dff] transition hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c6cff]/50"
                    >
                      {previewLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      ) : previewOpen ? (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden />
                      ) : (
                        <Eye className="h-3.5 w-3.5" aria-hidden />
                      )}
                      {previewLoading
                        ? "Chargement..."
                        : previewOpen
                          ? "Masquer l'aperçu"
                          : "Aperçu"}
                    </button>
                  )}
                </div>

                {previewLoading && (
                  <div
                    role="status"
                    aria-label="Chargement de l'aperçu"
                    className="flex h-72 flex-col items-center justify-center gap-3 text-[#9aa1c9]"
                  >
                    <Loader2 className="h-6 w-6 animate-spin text-[#a99dff]" aria-hidden />
                    <p className="text-xs">Inline des assets (CSS + JS)...</p>
                  </div>
                )}

                {!previewLoading && previewError && (
                  <p
                    role="alert"
                    className="m-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300"
                  >
                    Aperçu indisponible : {previewError}
                  </p>
                )}

                {!previewLoading && !previewError && previewOpen && previewHtml && (
                  <iframe
                    title={`Aperçu de ${file?.path}`}
                    srcDoc={previewHtml}
                    sandbox="allow-scripts"
                    className="h-80 w-full border-0 bg-[#0f1220]"
                  />
                )}

                {fileLoading ? (
                  <p className="p-4 text-sm text-[#5c6389]">Chargement du fichier...</p>
                ) : (
                  file && (
                    <pre
                      className={`max-h-96 overflow-auto p-4 font-mono text-xs leading-relaxed text-[#c9cdf1] ${SCROLLBAR}`}
                    >
                      {file.binary
                        ? "(fichier binaire — contenu non affichable)"
                        : file.content || "(fichier vide)"}
                    </pre>
                  )
                )}
                {!file && !fileLoading && !previewOpen && (
                  <p className="p-4 text-sm text-[#5c6389]">
                    Clique sur un fichier de l&apos;arborescence pour afficher son contenu.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {selectedProject && (
        <p className="mt-4 flex items-center gap-1.5 text-xs text-[#5c6389]">
          <ExternalLink className="h-3 w-3" aria-hidden />
          Projet stocké dans download/nocturna/workspace/{selectedProject.name}/
        </p>
      )}
    </section>
  );
}
