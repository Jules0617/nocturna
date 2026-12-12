"use client";

import { useCallback, useEffect, useRef } from "react";
import { ArrowUp, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface ModelOption {
  id: string;
  label: string;
  provider: string;
  available: boolean;
}

export interface AgentMode {
  id: string;
  label: string;
  improve: boolean;
}

export const AGENT_MODES: AgentMode[] = [
  { id: "autonome", label: "Nocturna — autonome", improve: true },
  { id: "rapide", label: "Nocturna — rapide (1 passe)", improve: false },
];

interface ArenaInputCardProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled: boolean;
  agentMode: AgentMode;
  onAgentModeChange: (mode: AgentMode) => void;
  models: ModelOption[];
  selectedModel: string;
  onModelChange: (modelId: string) => void;
}

const MAX_LINES = 4;
const LINE_HEIGHT = 24;

export default function ArenaInputCard({
  value,
  onChange,
  onSubmit,
  disabled,
  agentMode,
  onAgentModeChange,
  models,
  selectedModel,
  onModelChange,
}: ArenaInputCardProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resize = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const max = LINE_HEIGHT * MAX_LINES + 16; // padding vertical
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  }, []);

  useEffect(() => {
    resize();
  }, [value, resize]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !disabled) {
      e.preventDefault();
      onSubmit();
    }
  };

  const canSend = value.trim().length > 0 && !disabled;
  const selectedModelInfo = models.find((m) => m.id === selectedModel);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSend) onSubmit();
      }}
      aria-label="Saisie de mission"
      className="w-full rounded-[28px] border border-black/[0.08] bg-white shadow-[0_8px_30px_rgba(0,0,0,0.06)] transition-colors duration-200 focus-within:border-black/20"
    >
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        rows={1}
        aria-label="Description de la mission"
        placeholder="Décris ta mission... (site web, algorithme, API, app...)"
        className="w-full resize-none bg-transparent px-5 pt-4 text-[15px] leading-6 text-[#2d2a26] outline-none placeholder:text-[#2d2a26]/45"
      />

      <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-1">
        {/* Chips à gauche */}
        <div className="flex min-w-0 items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-black/[0.08] bg-transparent px-3 py-1.5 text-[13px] text-[#2d2a26]/75 transition-colors duration-150 hover:bg-black/[0.04]"
                aria-label="Choisir le mode de l'agent"
              >
                <span className="truncate">Agent</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="rounded-xl border-black/[0.08]">
              {AGENT_MODES.map((mode) => (
                <DropdownMenuItem
                  key={mode.id}
                  onClick={() => onAgentModeChange(mode)}
                  className="text-[13px]"
                >
                  {mode.label}
                  {agentMode.id === mode.id && (
                    <span className="ml-auto text-[11px] text-[#2d2a26]/50">actif</span>
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex min-h-[36px] min-w-0 items-center gap-1 rounded-full border border-black/[0.08] bg-transparent px-3 py-1.5 text-[13px] text-[#2d2a26]/75 transition-colors duration-150 hover:bg-black/[0.04]"
                aria-label="Choisir le modèle"
              >
                <span className="max-w-[140px] truncate sm:max-w-[220px]">
                  {selectedModelInfo ? `Modèle : ${selectedModelInfo.id}` : "Modèle"}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="rounded-xl border-black/[0.08]">
              {models.length === 0 && (
                <div className="px-3 py-2 text-[13px] text-[#2d2a26]/50">Chargement...</div>
              )}
              {models.map((m) => (
                <DropdownMenuItem
                  key={m.id}
                  disabled={!m.available}
                  onClick={() => onModelChange(m.id)}
                  className="flex-col items-start text-[13px]"
                >
                  <span>{m.id}</span>
                  <span className="text-[11px] text-[#2d2a26]/50">
                    {m.label}
                    {!m.available && " — indisponible (clé requise)"}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Bouton envoyer */}
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Envoyer la mission"
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-150 ${
            canSend
              ? "bg-[#2d2a26] text-white hover:opacity-90"
              : "bg-[#2d2a26]/15 text-[#2d2a26]/40"
          }`}
        >
          <ArrowUp className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </form>
  );
}
