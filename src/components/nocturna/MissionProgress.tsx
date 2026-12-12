"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, FileCode2, Loader2, Search, Sparkles } from "lucide-react";

interface MissionProgressProps {
  mission: string;
  modelId: string;
}

const STAGES = [
  { label: "Analyse de la mission", icon: Search, delayMs: 0 },
  { label: "Génération du code", icon: Sparkles, delayMs: 2000 },
  { label: "Écriture des fichiers", icon: FileCode2, delayMs: 30000 },
];

export default function MissionProgress({ mission, modelId }: MissionProgressProps) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Calcul du stage courant basé sur le temps écoulé.
  const stageIndex = STAGES.reduce(
    (acc, stage, i) => (elapsed * 1000 >= stage.delayMs ? Math.max(acc, i) : acc),
    0
  );

  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;
  const timeLabel = `${minutes}:${String(seconds).padStart(2, "0")}`;

  return (
    <section aria-live="polite" className="mx-auto w-full max-w-xl px-4 py-10">
      <h2 className="mb-8 font-serif text-2xl text-[#2d2a26] sm:text-3xl">
        Mission en cours...
      </h2>

      <p className="mb-8 line-clamp-3 rounded-2xl border border-black/[0.08] bg-white px-4 py-3 text-sm text-[#2d2a26]/70">
        {mission}
      </p>

      <ol className="space-y-1">
        {STAGES.map((stage, i) => {
          const Icon = stage.icon;
          const done = i < stageIndex;
          const active = i === stageIndex;
          const label =
            stage.label === "Génération du code" ? `${stage.label} (${modelId})` : stage.label;
          return (
            <li
              key={stage.label}
              className={`flex items-center gap-3 border-b border-black/[0.06] py-4 transition-opacity duration-200 ${
                i <= stageIndex ? "opacity-100" : "opacity-40"
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center">
                {done ? (
                  <CheckCircle2 className="h-5 w-5 text-[#2d2a26]" aria-hidden />
                ) : active ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[#2d2a26]" aria-hidden />
                ) : (
                  <Icon className="h-5 w-5 text-[#2d2a26]/35" aria-hidden />
                )}
              </span>
              <span
                className={`text-[15px] ${
                  active ? "text-[#2d2a26]" : done ? "text-[#2d2a26]/70" : "text-[#2d2a26]/40"
                }`}
              >
                {label}
              </span>
              {active && (
                <span className="ml-auto font-mono text-xs text-[#2d2a26]/50">{timeLabel}</span>
              )}
            </li>
          );
        })}
      </ol>

      <p className="mt-6 text-center text-xs text-[#2d2a26]/45" aria-hidden>
        {timeLabel} écoulé — Nocturna travaille, ne ferme pas la page.
      </p>
    </section>
  );
}
