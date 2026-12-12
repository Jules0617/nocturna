"use client";

import { useState } from "react";
import { Rocket, Zap } from "lucide-react";

export interface JobInfo {
  jobId: string;
  name: string;
  mode: string;
}

type LaunchMode = "scaffold" | "build" | "algo" | "apk" | "clone";

const STACKS = [
  { value: "web_html", label: "Web — HTML / CSS / JS" },
  { value: "web_react", label: "Web — React (Vite)" },
  { value: "flask_api", label: "API — Python Flask" },
  { value: "node_api", label: "API — Node.js" },
  { value: "algorithm_python", label: "Algorithme — Python" },
  { value: "android_apk", label: "Android — APK" },
];

const MODES: Array<{ value: LaunchMode; label: string; hint: string }> = [
  { value: "build", label: "Build complet (LLM)", hint: "Pipeline complet lent : 2 à 5 min" },
  { value: "algo", label: "Algorithme (LLM)", hint: "Code + tests automatiques" },
  { value: "apk", label: "APK Android (LLM)", hint: "Génère un projet Android" },
  { value: "clone", label: "Cloner un site (LLM)", hint: "Reproduit un site existant" },
  { value: "scaffold", label: "Scaffold instantané", hint: "Sans LLM, instantané" },
];

export function slugifyClient(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || ""
  );
}

interface MissionFormProps {
  onStarted: (job: JobInfo) => void;
}

export default function MissionForm({ onStarted }: MissionFormProps) {
  const [mission, setMission] = useState("");
  const [mode, setMode] = useState<LaunchMode>("build");
  const [stack, setStack] = useState("web_html");
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [url, setUrl] = useState("");
  const [maxSteps, setMaxSteps] = useState(6);
  const [loading, setLoading] = useState<LaunchMode | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Le nom proposé reste dérivé des champs tant que l'utilisateur ne l'a pas modifié.
  const effectiveName = nameTouched
    ? name
    : mode === "clone"
      ? slugifyClient(url)
      : slugifyClient(mission);

  async function launch(overridesMode?: LaunchMode) {
    const effectiveMode: LaunchMode = overridesMode ?? mode;
    setError(null);

    if (effectiveMode !== "clone" && !mission.trim()) {
      setError("Décris ta mission avant de lancer l'agent.");
      return;
    }
    if (effectiveMode === "clone" && !/^https?:\/\/.+/i.test(url.trim())) {
      setError("Fournis une URL valide (http:// ou https://) pour cloner un site.");
      return;
    }

    setLoading(effectiveMode);
    try {
      const res = await fetch("/api/nocturna/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: effectiveMode,
          mission: mission.trim(),
          stack: effectiveMode === "scaffold" ? stack : undefined,
          name: effectiveName.trim() || undefined,
          url: effectiveMode === "clone" ? url.trim() : undefined,
          maxSteps,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Échec du lancement.");
        return;
      }
      onStarted({ jobId: data.jobId, name: data.name, mode: data.mode });
    } catch (err) {
      setError(`Erreur réseau : ${(err as Error).message}`);
    } finally {
      setLoading(null);
    }
  }

  const selectedMode = MODES.find((m) => m.value === mode);

  return (
    <section
      aria-labelledby="mission-title"
      className="animate-fade-in-up rounded-2xl border border-[#E5E3DB] bg-white p-4 shadow-xl shadow-black/20 backdrop-blur-sm sm:p-6"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="mission-title" className="text-lg font-semibold text-[#1F1E1D]">
          Nouvelle mission
        </h2>
        <span className="rounded-full border border-[#D97757]/40 bg-[#D97757]/10 px-3 py-1 text-xs font-medium text-[#D97757]">
          workspace local
        </span>
      </div>

      <label htmlFor="mission" className="mb-1 block text-sm text-[#6B6B66]">
        Mission
      </label>
      <textarea
        id="mission"
        value={mission}
        onChange={(e) => setMission(e.target.value)}
        rows={3}
        placeholder="Ex : une app de gestion de bibliothèque avec recherche et emprunts"
        className="w-full resize-y rounded-xl border border-[#E5E3DB] bg-[#FFFFFF] px-4 py-3 text-sm text-[#1F1E1D] placeholder-[#A3A099] outline-none transition focus:border-[#D97757] focus:ring-2 focus:ring-[#D97757]/30"
      />

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="mode" className="mb-1 block text-sm text-[#6B6B66]">
            Mode d&apos;exécution
          </label>
          <select
            id="mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as LaunchMode)}
            className="w-full rounded-xl border border-[#E5E3DB] bg-[#FFFFFF] px-4 py-2.5 text-sm text-[#1F1E1D] outline-none transition focus:border-[#D97757] focus:ring-2 focus:ring-[#D97757]/30"
          >
            {MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          {selectedMode && (
            <p className="mt-1 text-xs text-[#A3A099]">{selectedMode.hint}</p>
          )}
        </div>

        <div>
          <label htmlFor="stack" className="mb-1 block text-sm text-[#6B6B66]">
            Stack <span className="text-[#A3A099]">(utilisée par le scaffold)</span>
          </label>
          <select
            id="stack"
            value={stack}
            onChange={(e) => setStack(e.target.value)}
            className="w-full rounded-xl border border-[#E5E3DB] bg-[#FFFFFF] px-4 py-2.5 text-sm text-[#1F1E1D] outline-none transition focus:border-[#D97757] focus:ring-2 focus:ring-[#D97757]/30"
          >
            {STACKS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="name" className="mb-1 block text-sm text-[#6B6B66]">
            Nom du projet
          </label>
          <input
            id="name"
            type="text"
            value={effectiveName}
            onChange={(e) => {
              setName(e.target.value);
              setNameTouched(true);
            }}
            placeholder="auto depuis la mission"
            className="w-full rounded-xl border border-[#E5E3DB] bg-[#FFFFFF] px-4 py-2.5 font-mono text-sm text-[#1F1E1D] placeholder-[#A3A099] outline-none transition focus:border-[#D97757] focus:ring-2 focus:ring-[#D97757]/30"
          />
        </div>

        <div>
          <label
            id="url-label"
            htmlFor="url"
            className={`mb-1 block text-sm ${mode === "clone" ? "text-[#1F1E1D]" : "text-[#A3A099]"}`}
          >
            URL à cloner <span className="text-[#A3A099]">(mode clone)</span>
          </label>
          <input
            id="url"
            type="url"
            disabled={mode !== "clone"}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://exemple.com"
            className="w-full rounded-xl border border-[#E5E3DB] bg-[#FFFFFF] px-4 py-2.5 font-mono text-sm text-[#1F1E1D] placeholder-[#A3A099] outline-none transition focus:border-[#D97757] focus:ring-2 focus:ring-[#D97757]/30 disabled:cursor-not-allowed disabled:opacity-40"
          />
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-1 flex items-center justify-between">
          <label htmlFor="max-steps" className="text-sm text-[#6B6B66]">
            Étapes max par phase
          </label>
          <span className="rounded-md bg-[#F0EEE6] px-2 py-0.5 font-mono text-xs text-[#D97757]">
            {maxSteps}
          </span>
        </div>
        <input
          id="max-steps"
          type="range"
          min={2}
          max={10}
          step={1}
          value={maxSteps}
          onChange={(e) => setMaxSteps(Number(e.target.value))}
          className="w-full cursor-pointer accent-[#D97757]"
        />
        <div className="mt-1 flex justify-between text-xs text-[#A3A099]">
          <span>2 (rapide)</span>
          <span>10 (approfondi)</span>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300"
        >
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => launch()}
          disabled={loading !== null}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#D97757] to-[#5b4bdb] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#D97757]/25 transition hover:-translate-y-0.5 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D97757]/60 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:brightness-100"
        >
          <Rocket className="h-4 w-4" aria-hidden />
          {loading === mode ? "Lancement..." : "Lancer l'agent"}
        </button>
        <button
          type="button"
          onClick={() => launch("scaffold")}
          disabled={loading !== null}
          title="Génère la base du projet instantanément, sans appeler le LLM"
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#D97757]/50 bg-transparent px-5 py-2.5 text-sm font-semibold text-[#D97757] transition hover:-translate-y-0.5 hover:bg-[#D97757]/10 hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D97757]/50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 sm:w-auto"
        >
          <Zap className="h-4 w-4" aria-hidden />
          {loading === "scaffold" ? "Génération..." : "Scaffold instantané (sans LLM)"}
        </button>
      </div>
    </section>
  );
}
