"use client";

import { useEffect, useState } from "react";

interface TerminalLoaderProps {
  showRealtime: boolean;
  elapsed: number; // secondes écoulées (chrono géré par la page)
}

/**
 * Indicateur de chargement façon terminal : étapes tapées machine à écrire,
 * curseur clignotant, ligne shimmer en dessous.
 */
export default function TerminalLoader({ showRealtime, elapsed }: TerminalLoaderProps) {
  const lines = showRealtime
    ? ["▸ Compréhension de la demande", "▸ Recherche web temps réel", "▸ Génération de la réponse"]
    : ["▸ Compréhension de la demande", "▸ Génération de la réponse"];

  const [lineIndex, setLineIndex] = useState(0);
  const [charCount, setCharCount] = useState(0);

  // Reset du typing à chaque nouveau cycle de chargement.
  const [prevRealtime, setPrevRealtime] = useState(showRealtime);
  if (prevRealtime !== showRealtime) {
    setPrevRealtime(showRealtime);
    setLineIndex(0);
    setCharCount(0);
  }

  useEffect(() => {
    if (lineIndex >= lines.length) return;
    const current = lines[lineIndex];
    if (charCount < current.length) {
      const t = setTimeout(() => setCharCount((c) => c + 1), 22);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      setLineIndex((i) => i + 1);
      setCharCount(0);
    }, 320);
    return () => clearTimeout(t);
  }, [charCount, lineIndex, lines]);

  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;

  return (
    <div className="mb-5" aria-live="polite">
      <div className="overflow-hidden rounded-xl border border-[#30363d] bg-[#161b22] font-mono text-[13px]">
        <div className="border-b border-[#30363d] px-3 py-1.5 text-[11px] text-[#8b949e]">
          nocturna://processing
        </div>
        <div className="min-h-[72px] space-y-1 px-4 py-3">
          {lines.slice(0, Math.min(lineIndex + 1, lines.length)).map((line, i) => (
            <div key={line} className={i < lineIndex ? "text-[#7ee787]" : "text-[#e6edf3]"}>
              {i < lineIndex ? line : line.slice(0, charCount)}
              {i === lineIndex && lineIndex < lines.length && (
                <span className="animate-caret text-[#3ce6cf]">▌</span>
              )}
            </div>
          ))}
          {lineIndex >= lines.length && (
            <div>
              <span className="shimmer-line inline-block h-3 w-40 rounded" aria-hidden />
            </div>
          )}
        </div>
      </div>
      <p className="mt-1.5 font-mono text-[11px] text-[#8b949e]">
        Nocturna travaille… {minutes}:{String(seconds).padStart(2, "0")}
      </p>
    </div>
  );
}
