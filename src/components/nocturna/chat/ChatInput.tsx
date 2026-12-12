"use client";

import { useCallback, useEffect, useRef } from "react";
import { ArrowUp, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ModelOption } from "@/components/nocturna/ArenaInputCard";

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled: boolean;
  models: ModelOption[];
  selectedModel: string;
  onModelChange: (modelId: string) => void;
}

const MAX_LINES = 6;
const LINE_HEIGHT = 24;
const DEFAULT_MODEL_ID = "delfa-gemini-v3";

export default function ChatInput({
  value,
  onChange,
  onSubmit,
  disabled,
  models,
  selectedModel,
  onModelChange,
}: ChatInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resize = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const max = LINE_HEIGHT * MAX_LINES + 16;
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
  const selectedInfo = models.find((m) => m.id === selectedModel);

  return (
    /* Bordure dégradée animée autour de la carte */
    <div className="rounded-[24px] p-[1.5px] transition-transform duration-150 hover:-translate-y-[1px]">
      <div className="animated-gradient-border rounded-[24px]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSend) onSubmit();
          }}
          aria-label="Saisie du message"
          className="rounded-[23px] border border-[#30363d] bg-[#161b22] shadow-[0_8px_30px_rgba(0,0,0,0.4)] transition-colors duration-200 focus-within:border-[#7c6cff]/50"
        >
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            aria-label="Message pour Nocturna"
            placeholder="Réponds à Nocturna... (discute, demande, débogue, crée)"
            className="w-full resize-none bg-transparent px-5 pt-4 text-[15px] leading-6 text-[#e6edf3] outline-none placeholder:text-[#8b949e]"
          />

          <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex min-h-[36px] min-w-0 items-center gap-1.5 rounded-full border border-[#30363d] bg-transparent px-3 py-1.5 font-mono text-[12px] text-[#8b949e] transition-colors duration-150 hover:border-[#7c6cff]/50 hover:text-[#e6edf3]"
                  aria-label="Choisir le modèle"
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      selectedModel === DEFAULT_MODEL_ID ? "bg-[#3ce6cf]" : "bg-[#79c0ff]"
                    }`}
                    aria-hidden
                  />
                  <span className="max-w-[140px] truncate sm:max-w-[220px]">
                    {selectedInfo ? selectedInfo.id : "Modèle"}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="rounded-xl border-[#30363d] bg-[#161b22] text-[#e6edf3]"
              >
                {models.length === 0 && (
                  <div className="px-3 py-2 font-mono text-[13px] text-[#8b949e]">Chargement...</div>
                )}
                {models.map((m) => (
                  <DropdownMenuItem
                    key={m.id}
                    disabled={!m.available}
                    onClick={() => onModelChange(m.id)}
                    className="flex-col items-start gap-0.5 text-[13px] focus:bg-[#30363d]/60 focus:text-[#e6edf3]"
                  >
                    <span className="flex items-center gap-2 font-mono">
                      {m.id}
                      {m.id === DEFAULT_MODEL_ID && (
                        <span className="rounded-full bg-gradient-to-r from-[#7c6cff] to-[#3ce6cf] px-1.5 py-0.5 text-[9px] font-medium text-white">
                          défaut
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] text-[#8b949e]">{m.label}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <button
              type="submit"
              disabled={!canSend}
              aria-label="Envoyer le message"
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-150 hover:-translate-y-[1px] ${
                canSend
                  ? "bg-gradient-to-r from-[#7c6cff] to-[#3ce6cf] text-white hover:opacity-90"
                  : "bg-[#30363d] text-[#8b949e]"
              }`}
            >
              <ArrowUp className="h-5 w-5" aria-hidden />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
