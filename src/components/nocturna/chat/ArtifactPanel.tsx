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
  const isEntryHtml = artifact.entry.toLowerCase().endsWith(".html");
  // Onglet contrôlé : suit l'artifact courant (preview par défaut si HTML).
  const [tab, setTab] = useState<"preview" | "code">(
    isEntryHtml ? "preview" : "code"
  );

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
    setTab(isEntryHtml ? "preview" : "code");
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

  const displayName = version > 1 ? `${artifact.name} (v${version})` : artifact.name;

  return (
    <aside
      aria-label="Panneau d'aperçu du projet"
      className="animate-slide-in-right flex h-full flex-col border-l border-[#E5E3DB] bg-[#FAF9F5]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E5E3DB] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Package className="h-4 w-4 shrink-0 text-[#D97757]" aria-hidden />
          <span className="truncate font-mono text-[13px] text-[#1F1E1D]">{displayName}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {isEntryHtml && previewDoc && (
            <button
              type="button"
              onClick={handlePrint}
              aria-label="Imprimer / Enregistrer en PDF"
              title="Imprimer / Enregistrer en PDF"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E5E3DB] text-[#6B6B66] transition-all duration-150 hover:-translate-y-[1px] hover:border-[#D97757]/60 hover:text-[#1F1E1D]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
          <button
            type="button"
            onClick={onImprove}
            disabled={improving}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[#E5E3DB] px-3 py-1 font-mono text-xs text-[#6B6B66] transition-all duration-150 hover:-translate-y-[1px] hover:border-[#D97757]/60 hover:text-[#1F1E1D] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${improving ? "animate-spin" : ""}`} aria-hidden />
            {improving ? "Amélioration..." : "Améliorer"}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le panneau d'aperçu"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#6B6B66] transition-colors duration-150 hover:bg-[#E5E3DB]/60 hover:text-[#1F1E1D]"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as "preview" | "code")}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="px-4 pt-3">
          <TabsList className="rounded-full border border-[#E5E3DB] bg-[#FFFFFF] p-1">
            {isEntryHtml && (
              <TabsTrigger
                value="preview"
                className="gap-1.5 rounded-full px-4 py-1.5 font-mono text-[12px] text-[#6B6B66] data-[state=active]:bg-[#D97757] data-[state=active]:text-white"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden />
                Aperçu
              </TabsTrigger>
            )}
            <TabsTrigger
              value="code"
              className="gap-1.5 rounded-full px-4 py-1.5 font-mono text-[12px] text-[#6B6B66] data-[state=active]:bg-[#D97757] data-[state=active]:text-white"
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
                sandbox="allow-scripts"
                className="h-full min-h-[400px] w-full rounded-2xl border border-[#E5E3DB] bg-white"
              />
            ) : (
              <p className="rounded-2xl border border-dashed border-[#E5E3DB] px-4 py-8 text-center font-mono text-sm text-[#6B6B66]">
                Aperçu indisponible : contenu de {artifact.entry} manquant.
              </p>
            )}
          </TabsContent>
        )}

        <TabsContent value="code" className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-3">
          {/* Tabs horizontaux des fichiers */}
          <div className="mb-2 flex gap-1 overflow-x-auto pb-1 [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#E5E3DB]">
            {artifact.files.map((f) => (
              <button
                key={f.path}
                type="button"
                onClick={() => setActiveFile(f.path)}
                className={`shrink-0 rounded-full px-3 py-1.5 font-mono text-xs transition-colors duration-150 ${
                  activeFile === f.path
                    ? "bg-[#D97757] text-white"
                    : "border border-[#E5E3DB] bg-[#FFFFFF] text-[#6B6B66] hover:text-[#1F1E1D]"
                }`}
              >
                {f.path.split("/").pop()}
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#E5E3DB] bg-[#FFFFFF]">
            <div className="flex items-center justify-between gap-2 border-b border-[#E5E3DB] px-4 py-2">
              <span className="min-w-0 truncate font-mono text-xs text-[#6B6B66]">
                {activeFile} · {formatSize(activeContent?.length ?? 0)}
              </span>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={copyActive}
                  className="inline-flex min-h-[28px] items-center rounded-full border border-[#E5E3DB] px-2.5 py-0.5 font-mono text-xs text-[#6B6B66] transition-colors duration-150 hover:text-[#1F1E1D]"
                >
                  {copied ? "Copié" : "Copier"}
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-full border border-[#E5E3DB] px-2.5 py-0.5 font-mono text-xs text-[#6B6B66] transition-colors duration-150 hover:text-[#1F1E1D]"
                  aria-label={`Télécharger ${activeFile}`}
                >
                  <Download className="h-3 w-3" aria-hidden />
                  Télécharger
                </button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 overflow-auto font-mono text-xs leading-relaxed [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#E5E3DB] [&::-webkit-scrollbar-track]:bg-transparent">
              <div aria-hidden className="select-none border-r border-[#E5E3DB] px-2.5 py-3 text-right text-[#A3A099]">
                {(activeContent ?? "").split("\n").map((_, i) => (
                  <div key={i}>{i + 1}</div>
                ))}
              </div>
              <pre className="flex-1 px-3 py-3 text-[#1F1E1D]">{activeContent ?? "(fichier vide)"}</pre>
            </div>
          </div>

          {!isEntryHtml && (
            <p className="mt-2 font-mono text-xs text-[#6B6B66]">
              Point d&apos;entrée non HTML : exécution locale requise (python/ node).
            </p>
          )}
        </TabsContent>
      </Tabs>
    </aside>
  );
}
