"use client";

import { useCallback, useMemo, useState } from "react";
import {
  CheckCircle2,
  Code2,
  Download,
  Eye,
  FileText,
  Loader2,
  Plus,
  Sparkles,
  Terminal,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface ResultFile {
  path: string;
  size: number;
  content: string | null;
}

export interface AgentResult {
  name: string;
  description: string;
  entry: string;
  files: ResultFile[];
  previewable: boolean;
}

interface MissionResultProps {
  result: AgentResult;
  provider: string;
  durationMs: number;
  onNewMission: () => void;
  onImprove: (files: Array<{ path: string; content: string }>) => void;
  improving: boolean;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  return `${(bytes / 1024).toFixed(1)} Ko`;
}

/** Normalise un chemin relatif : "assets/./x.css", "css/../a.js" → "a.js". */
function normalizePath(p: string): string {
  const parts: string[] = [];
  for (const seg of p.replace(/\\/g, "/").replace(/^\//, "").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}

/** Un href/src est externe (http/https/protocol-relative/data/...) → on ne l'inline pas. */
function isExternalRef(ref: string): boolean {
  return /^(https?:)?\/\//i.test(ref) || /^(data|mailto|blob|javascript):/i.test(ref);
}

const extractAttr = (attrs: string, name: string): string | null => {
  const m = attrs.match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, "i"));
  return m ? m[1] : null;
};

/**
 * Construit le HTML d'aperçu côté client : inline les <link rel="stylesheet">
 * et <script src> locaux à partir des fichiers fournis, laisse les URLs
 * externes (Google Fonts) telles quelles.
 */
export function buildPreviewDoc(files: ResultFile[], entry: string): string | null {
  const byPath = new Map<string, string>();
  for (const f of files) {
    if (typeof f.content === "string") byPath.set(normalizePath(f.path), f.content);
  }
  const entryNorm = normalizePath(entry);
  const html = byPath.get(entryNorm);
  if (html === undefined) return null;

  const entryDir = entryNorm.includes("/")
    ? entryNorm.slice(0, entryNorm.lastIndexOf("/") + 1)
    : "";

  const resolveRef = (ref: string): string | null => {
    const clean = ref.split(/[?#]/)[0];
    if (!clean || isExternalRef(clean)) return null;
    return normalizePath(entryDir + clean.replace(/^\/+/, ""));
  };

  // 1) <link rel="stylesheet" href="local.css"> → <style>
  let out = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel\s*=\s*["']?stylesheet["']?/i.test(tag)) return tag;
    const href = extractAttr(tag, "href");
    if (!href) return tag;
    const key = resolveRef(href);
    const content = key ? byPath.get(key) : undefined;
    if (content === undefined) return `<!-- fichier non fourni: ${href} -->`;
    return `<style>\n${content}\n</style>`;
  });

  // 2) <script src="local.js">…</script> → <script>…</script>
  out = out.replace(
    /<script\b([^>]*)\ssrc\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\/script>/gi,
    (match, before: string, src: string, after: string) => {
      const key = resolveRef(src);
      const content = key ? byPath.get(key) : undefined;
      if (content === undefined) return match; // externe ou manquant → inchangé
      const typeAttr = extractAttr(`${before} ${after}`, "type");
      return `<script${typeAttr ? ` type="${typeAttr}"` : ""}>\n${content}\n</script>`;
    }
  );

  return out;
}

export default function MissionResult({
  result,
  provider,
  durationMs,
  onNewMission,
  onImprove,
  improving,
}: MissionResultProps) {
  const [activeFile, setActiveFile] = useState<string>(result.entry);
  const [prevResultName, setPrevResultName] = useState(result.name);

  // Réinitialise la sélection quand un nouveau résultat arrive (pattern reset-during-render).
  if (prevResultName !== result.name) {
    setPrevResultName(result.name);
    setActiveFile(result.entry);
  }

  const previewDoc = useMemo(
    () => (result.previewable ? buildPreviewDoc(result.files, result.entry) : null),
    [result.files, result.entry, result.previewable]
  );

  const activeContent = useMemo(
    () => result.files.find((f) => f.path === activeFile)?.content ?? null,
    [result.files, activeFile]
  );

  const handleImprove = useCallback(() => {
    const files = result.files
      .filter((f) => typeof f.content === "string")
      .map((f) => ({ path: f.path, content: f.content as string }));
    onImprove(files);
  }, [result.files, onImprove]);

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

  const isEntryHtml = result.entry.toLowerCase().endsWith(".html");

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
                onClick={() => setActiveFile(f.path)}
                className={`flex w-full items-center gap-2 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-black/[0.03] ${
                  activeFile === f.path ? "bg-black/[0.04]" : ""
                }`}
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
      <Tabs defaultValue={result.previewable && previewDoc ? "preview" : "code"} className="w-full">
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
            {previewDoc ? (
              <iframe
                title={`Aperçu de ${result.name}`}
                srcDoc={previewDoc}
                sandbox="allow-scripts allow-forms allow-popups"
                className="h-[70vh] w-full rounded-2xl border border-black/[0.08] bg-white"
              />
            ) : (
              <p className="rounded-2xl border border-dashed border-black/[0.15] px-4 py-8 text-center text-sm text-[#2d2a26]/60">
                Aperçu indisponible : le contenu de {result.entry} n&apos;a pas été renvoyé
                (fichier volumineux).
              </p>
            )}
          </TabsContent>
        )}

        <TabsContent value="code">
          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
            <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] px-4 py-2.5">
              <span className="flex min-w-0 items-center gap-2">
                <FileText className="h-3.5 w-3.5 shrink-0 text-[#2d2a26]/40" aria-hidden />
                <span className="truncate font-mono text-xs text-[#2d2a26]/70">{activeFile}</span>
              </span>
              {activeContent !== null && (
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-full border border-black/[0.12] px-3 py-1 text-xs font-medium text-[#2d2a26] transition-colors duration-150 hover:bg-black/[0.04]"
                  aria-label={`Télécharger ${activeFile}`}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden />
                  Télécharger
                </button>
              )}
            </div>
            <pre className="max-h-[60vh] overflow-auto p-4 font-mono text-xs leading-relaxed text-[#2d2a26] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-black/15 [&::-webkit-scrollbar-track]:bg-transparent">
              {activeContent !== null
                ? activeContent || "(fichier vide)"
                : "(fichier volumineux — contenu non renvoyé par l'API)"}
            </pre>
          </div>
          {!isEntryHtml && (
            <p className="mt-3 flex items-start gap-2 rounded-xl border border-black/[0.08] bg-white px-4 py-3 text-xs text-[#2d2a26]/60">
              <Terminal className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              Point d&apos;entrée non HTML : exécution locale requise (ex. `python {activeFile}`
              ou `node server.js`) — pas d&apos;aperçu navigateur possible.
            </p>
          )}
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
          onClick={handleImprove}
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
