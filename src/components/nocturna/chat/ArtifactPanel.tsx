"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { Code2, Download, Eye, Package, Printer, RefreshCw, X } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { buildPreviewDoc, type ResultFile } from "@/components/nocturna/MissionResult";

export interface Artifact {
  name: string;
  entry: string;
  files: Array<{ path: string; content: string }>;
}

interface ArtifactPanelProps {
  artifact: Artifact;
  version: number;
  onClose: () => void;
  onImprove: () => void;
  improving: boolean;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  return `${(bytes / 1024).toFixed(1)} Ko`;
}

export default function ArtifactPanel({
  artifact,
  version,
  onClose,
  onImprove,
  improving,
}: ArtifactPanelProps) {
  const [activeFile, setActiveFile] = useState<string>(artifact.entry);
  const [copied, setCopied] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const files: ResultFile[] = useMemo(
    () => artifact.files.map((f) => ({ path: f.path, content: f.content, size: f.content.length })),
    [artifact.files]
  );

  const previewDoc = useMemo(
    () => buildPreviewDoc(files, artifact.entry),
    [files, artifact.entry]
  );

  const activeContent = useMemo(
    () => artifact.files.find((f) => f.path === activeFile)?.content ?? null,
    [artifact.files, activeFile]
  );

  // Réinitialise la sélection quand l'artifact change.
  const [prevName, setPrevName] = useState(artifact.name);
  const [prevVersion, setPrevVersion] = useState(version);
  if (prevName !== artifact.name || prevVersion !== version) {
    setPrevName(artifact.name);
    setPrevVersion(version);
    setActiveFile(artifact.entry);
    setCopied(false);
  }

  const handleDownload = useCallback(() => {
    if (activeContent === null) return;
    const blob = new Blob([activeContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeFile.split("/").pop() || "fichier.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [activeContent, activeFile]);

  const copyActive = useCallback(async () => {
    if (activeContent === null) return;
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard indisponible */
    }
  }, [activeContent]);

  /** Impression / enregistrement en PDF via l'iframe de l'aperçu. */
  const handlePrint = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.focus();
      win.print();
    }
  }, []);

  const isEntryHtml = artifact.entry.toLowerCase().endsWith(".html");
  const displayName = version > 1 ? `${artifact.name} (v${version})` : artifact.name;

  return (
    <aside
      aria-label="Panneau d'aperçu du projet"
      className="animate-slide-in-right flex h-full flex-col border-l border-[#30363d] bg-[#0d1117]"
    >
      {/* Ligne de scan subtile */}
      <div className="scanline-track h-[2px] shrink-0">
        <div className="scanline-beam" aria-hidden />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#30363d] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Package className="h-4 w-4 shrink-0 text-[#3ce6cf]" aria-hidden />
          <span className="truncate font-mono text-[13px] text-[#e6edf3]">{displayName}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {isEntryHtml && previewDoc && (
            <button
              type="button"
              onClick={handlePrint}
              aria-label="Imprimer / Enregistrer en PDF"
              title="Imprimer / Enregistrer en PDF"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#30363d] text-[#8b949e] transition-all duration-150 hover:-translate-y-[1px] hover:border-[#7c6cff]/60 hover:text-[#e6edf3]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
          <button
            type="button"
            onClick={onImprove}
            disabled={improving}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[#30363d] px-3 py-1 font-mono text-xs text-[#8b949e] transition-all duration-150 hover:-translate-y-[1px] hover:border-[#7c6cff]/60 hover:text-[#e6edf3] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${improving ? "animate-spin" : ""}`} aria-hidden />
            {improving ? "Amélioration..." : "Améliorer"}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le panneau d'aperçu"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#8b949e] transition-colors duration-150 hover:bg-[#30363d]/60 hover:text-[#e6edf3]"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        defaultValue={isEntryHtml && previewDoc ? "preview" : "code"}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="px-4 pt-3">
          <TabsList className="rounded-full border border-[#30363d] bg-[#161b22] p-1">
            {isEntryHtml && (
              <TabsTrigger
                value="preview"
                className="gap-1.5 rounded-full px-4 py-1.5 font-mono text-[12px] text-[#8b949e] data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#7c6cff] data-[state=active]:to-[#3ce6cf] data-[state=active]:text-white"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden />
                Aperçu
              </TabsTrigger>
            )}
            <TabsTrigger
              value="code"
              className="gap-1.5 rounded-full px-4 py-1.5 font-mono text-[12px] text-[#8b949e] data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#7c6cff] data-[state=active]:to-[#3ce6cf] data-[state=active]:text-white"
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden />
              Code
            </TabsTrigger>
          </TabsList>
        </div>

        {isEntryHtml && (
          <TabsContent value="preview" className="min-h-0 flex-1 px-4 pb-4 pt-3">
            {previewDoc ? (
              <iframe
                ref={iframeRef}
                title={`Aperçu de ${artifact.name}`}
                srcDoc={previewDoc}
                sandbox="allow-scripts allow-forms allow-popups allow-modals"
                className="h-full min-h-[400px] w-full rounded-2xl border border-[#30363d] bg-white"
              />
            ) : (
              <p className="rounded-2xl border border-dashed border-[#30363d] px-4 py-8 text-center font-mono text-sm text-[#8b949e]">
                Aperçu indisponible : contenu de {artifact.entry} manquant.
              </p>
            )}
          </TabsContent>
        )}

        <TabsContent value="code" className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-3">
          {/* Tabs horizontaux des fichiers */}
          <div className="mb-2 flex gap-1 overflow-x-auto pb-1 [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#30363d]">
            {artifact.files.map((f) => (
              <button
                key={f.path}
                type="button"
                onClick={() => setActiveFile(f.path)}
                className={`shrink-0 rounded-full px-3 py-1.5 font-mono text-xs transition-colors duration-150 ${
                  activeFile === f.path
                    ? "bg-gradient-to-r from-[#7c6cff] to-[#3ce6cf] text-white"
                    : "border border-[#30363d] bg-[#161b22] text-[#8b949e] hover:text-[#e6edf3]"
                }`}
              >
                {f.path.split("/").pop()}
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#30363d] bg-[#161b22]">
            <div className="flex items-center justify-between gap-2 border-b border-[#30363d] px-4 py-2">
              <span className="min-w-0 truncate font-mono text-xs text-[#8b949e]">
                {activeFile} · {formatSize(activeContent?.length ?? 0)}
              </span>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={copyActive}
                  className="inline-flex min-h-[28px] items-center rounded-full border border-[#30363d] px-2.5 py-0.5 font-mono text-xs text-[#8b949e] transition-colors duration-150 hover:text-[#e6edf3]"
                >
                  {copied ? "Copié" : "Copier"}
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-full border border-[#30363d] px-2.5 py-0.5 font-mono text-xs text-[#8b949e] transition-colors duration-150 hover:text-[#e6edf3]"
                  aria-label={`Télécharger ${activeFile}`}
                >
                  <Download className="h-3 w-3" aria-hidden />
                  Télécharger
                </button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 overflow-auto font-mono text-xs leading-relaxed [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#30363d] [&::-webkit-scrollbar-track]:bg-transparent">
              <div aria-hidden className="select-none border-r border-[#30363d] px-2.5 py-3 text-right text-[#555f6e]">
                {(activeContent ?? "").split("\n").map((_, i) => (
                  <div key={i}>{i + 1}</div>
                ))}
              </div>
              <pre className="flex-1 px-3 py-3 text-[#e6edf3]">{activeContent ?? "(fichier vide)"}</pre>
            </div>
          </div>

          {!isEntryHtml && (
            <p className="mt-2 font-mono text-xs text-[#8b949e]">
              Point d&apos;entrée non HTML : exécution locale requise (python/ node).
            </p>
          )}
        </TabsContent>
      </Tabs>
    </aside>
  );
}
