"use client";

import { useEffect, useState } from "react";

interface TerminalLoaderProps {
  showRealtime: boolean;
  elapsed: number; // secondes écoulées (chrono géré par la page)
}

/**
 * Indicateur de réflexion façon Claude : points pulsants + étape en cours,
 * sans esthétique terminal. Le texte de l'étape change toutes les ~2 s.
 */
export default function TerminalLoader({ showRealtime, elapsed }: TerminalLoaderProps) {
  const steps = showRealtime
    ? ["Compréhension de la demande", "Recherche web temps réel", "Rédaction de la réponse"]
    : ["Compréhension de la demande", "Rédaction de la réponse"];

  const [stepIndex, setStepIndex] = useState(0);

  // Avance l'étape affichée toutes les 2 s (boucle douce).
  useEffect(() => {
    const t = setInterval(() => {
      setStepIndex((i) => (i + 1) % steps.length);
    }, 2000);
    return () => clearInterval(t);
  }, [steps.length]);

  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;

  return (
    <div className="mb-5 flex items-center gap-3" aria-live="polite">
      <span className="flex items-center gap-1.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="animate-thinking-dot h-2 w-2 rounded-full bg-[#D97757]"
            style={{ animationDelay: `${i * 180}ms` }}
          />
        ))}
      </span>
      <p className="text-[14px] text-[#6B6B66]">
        {steps[stepIndex]}…
        {elapsed >= 5 && (
          <span className="ml-2 font-mono text-xs text-[#A3A099]">
            {minutes}:{String(seconds).padStart(2, "0")}
          </span>
        )}
      </p>
    </div>
  );
}
