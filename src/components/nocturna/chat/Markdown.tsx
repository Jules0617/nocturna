"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { Check, Copy } from "lucide-react";

/** Rendu markdown (react-markdown) façon Claude. */
export default function Markdown({ children }: { children: string }) {
  return (
    <div className="text-[15px] leading-relaxed text-[#2d2a26] [&_a]:underline [&_a]:underline-offset-2 [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:font-semibold [&_h4]:font-semibold [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_strong]:font-semibold [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown
        components={{
          code(props) {
            const { children, className } = props;
            const isBlock =
              /language-/.test(className ?? "") || String(children).includes("\n");
            if (!isBlock) {
              return (
                <code className="rounded bg-[#efece6] px-1.5 py-0.5 font-mono text-[13px] text-[#2d2a26]">
                  {children}
                </code>
              );
            }
            return (
              <CodeBlock className={className ?? ""}>
                {String(children).replace(/\n$/, "")}
              </CodeBlock>
            );
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

function CodeBlock({ children, className }: { children: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(children);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard indisponible */
    }
  };

  return (
    <div className="group relative my-3 overflow-hidden rounded-xl border border-black/[0.08] bg-[#f4f1ec]">
      <button
        type="button"
        onClick={copy}
        aria-label="Copier le code"
        className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md bg-white/70 text-[#2d2a26]/60 opacity-0 shadow-sm transition-opacity duration-150 hover:text-[#2d2a26] group-hover:opacity-100"
      >
        {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      </button>
      <pre
        className={`max-h-96 overflow-auto p-4 pt-8 font-mono text-[13px] leading-relaxed text-[#2d2a26] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-black/15 [&::-webkit-scrollbar-track]:bg-transparent ${className}`}
      >
        {children}
      </pre>
    </div>
  );
}
