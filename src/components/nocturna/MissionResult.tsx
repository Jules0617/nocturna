"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Code2, Eye, FileText, Loader2, Plus, Sparkles } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface AgentResult {
  name: string;
  description: string;
  entry: string;
  files: Array<{ path: string; size: number }>;
  previewable: boolean;
}

interface MissionResultProps {
  result: AgentResult;
  provider: string;
  durationMs: number;
  onNewMission: () => void;
  onImprove: () => void;
  improving: boolean;
}

interface FileContent {
  path: string;
  content: string;
  binary: boolean;
  truncated: boolean;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  return `${(bytes / 1024).toFixed(1)} Ko`;
}

export default function MissionResult({
  result,
  provider,
  durationMs,
  onNewMission,
  onImprove,
  improving,
}: MissionResultProps) {
  const [activeFile, setActiveFile] = useState<string | null>(result.entry);
  const [fileContent, setFileContent] = useState<FileContent | null>(null);
  const [fileLoading, setFileLoading] = useState(false);

  const previewUrl = result.previewable
    ? `/api/nocturna/preview?name=${encodeURIComponent(result.name)}&file=${encodeURIComponent(result.entry)}`
    : null;

  const openFile = useCallback(
    async (relPath: string) => {
      setActiveFile(relPath);
      setFileLoading(true);
      try {
        const res = await fetch(
          `/api/nocturna/project?name=${encodeURIComponent(result.name)}&file=${encodeURIComponent(relPath)}`
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        setFileContent(data as FileContent);
      } catch (err) {
        setFileContent({
          path: relPath,
          content: `Erreur de lecture : ${(err as Error).message}`,
          binary: false,
          truncated: false,
        });
      } finally {
        setFileLoading(false);
      }
    },
    [result.name]
  );

  // Charge le premier fichier au montage.
  useEffect(() => {
    if (result.files.length > 0) void openFile(result.entry);
  }, [result.name, openFile, result.files.length, result.entry]);

  return (
    <section aria-label="Résultat de la mission" className="mx-auto w-full max-w-3xl px-4 py-8">
      {/* En-tête succès */}
      <div className="mb-6 flex items-start gap-3">
        <CheckCircle2 className="mt-1 h-6 w-6 shrink-0 text-[#2d2a26]" aria-hidden />
        <div className="min-w-0">
          <h2 className="font-serif text-2xl text-[#2d2a26] sm:text-3xl">{result.name}</h2>
          <p className="mt-1 text-sm text-[#2d2a26]/65">{result.description}</p>
          <p className="mt-1 text-xs text-[#2d2a26]/45">
            Généré via {provider} en {(durationMs / 1000).toFixed(1)} s
          </p>
        </div>
      </div>

      {/* Liste des fichiers */}
      <div className="mb-6 overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
        <p className="border-b border-black/[0.06] px-4 py-2.5 text-xs font-medium uppercase tracking-wide text-[#2d2a26]/50">
          Fichiers générés ({result.files.length})
        </p>
        <ul className="max-h-56 overflow-y-auto [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-black/15 [&::-webkit-scrollbar-track]:bg-transparent">
          {result.files.map((f) => (
            <li key={f.path} className="border-b border-black/[0.05] last:border-b-0">
              <button
                type="button"
                onClick={() => void openFile(f.path)}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-black/[0.03]"
              >
                <FileText className="h-4 w-4 shrink-0 text-[#2d2a26]/40" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-[#2d2a26]">
                  {f.path}
                </span>
                <span className="shrink-0 text-xs text-[#2d2a26]/45">{formatSize(f.size)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Aperçu / Code */}
      <Tabs defaultValue={result.previewable ? "preview" : "code"} className="w-full">
        <TabsList className="mb-4 rounded-full border border-black/[0.08] bg-white p-1">
          {result.previewable && (
            <TabsTrigger
              value="preview"
              className="gap-1.5 rounded-full px-4 py-1.5 text-[13px] data-[state=active]:bg-[#2d2a26] data-[state=active]:text-white"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden />
              Aperçu
            </TabsTrigger>
          )}
          <TabsTrigger
            value="code"
            className="gap-1.5 rounded-full px-4 py-1.5 text-[13px] data-[state=active]:bg-[#2d2a26] data-[state=active]:text-white"
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden />
            Code
          </TabsTrigger>
        </TabsList>

        {result.previewable && (
          <TabsContent value="preview">
            <iframe
              title={`Aperçu de ${result.name}`}
              src={previewUrl ?? undefined}
              sandbox="allow-scripts allow-forms"
              className="h-[70vh] w-full rounded-2xl border border-black/[0.08] bg-white"
            />
          </TabsContent>
        )}

        <TabsContent value="code">
          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
            <div className="flex items-center gap-2 border-b border-black/[0.06] px-4 py-2.5">
              <span className="font-mono text-xs text-[#2d2a26]/70">
                {activeFile ?? "aucun fichier"}
              </span>
              {fileLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2d2a26]/50" aria-hidden />}
            </div>
            <pre className="max-h-[60vh] overflow-auto p-4 font-mono text-xs leading-relaxed text-[#2d2a26] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-black/15 [&::-webkit-scrollbar-track]:bg-transparent">
              {fileLoading
                ? "Chargement..."
                : fileContent
                  ? fileContent.binary
                    ? "(fichier binaire — contenu non affichable)"
                    : fileContent.content || "(fichier vide)"
                  : "Clique sur un fichier ci-dessus pour afficher son contenu."}
            </pre>
          </div>
        </TabsContent>
      </Tabs>

      {/* Actions */}
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onNewMission}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#2d2a26] px-5 py-2.5 text-sm font-medium text-white transition-opacity duration-150 hover:opacity-90"
        >
          <Plus className="h-4 w-4" aria-hidden />
          Nouvelle mission
        </button>
        <button
          type="button"
          onClick={onImprove}
          disabled={improving}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-black/[0.15] bg-transparent px-5 py-2.5 text-sm font-medium text-[#2d2a26] transition-colors duration-150 hover:bg-black/[0.04] disabled:opacity-50"
        >
          {improving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Sparkles className="h-4 w-4" aria-hidden />
          )}
          {improving ? "Amélioration en cours..." : "Améliorer le code"}
        </button>
      </div>
    </section>
  );
}
