"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { Check, Copy } from "lucide-react";

/** Rendu markdown façon Claude : texte lisible, blocs de code clairs avec
 *  en-tête (langage + copie), citations [1](url) en chips cliquables. */
export default function Markdown({ children }: { children: string }) {
  return (
    <div className="text-[15px] leading-[1.7] text-[#1F1E1D] [&_a]:text-[#C6613F] [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-2 [&_blockquote]:border-[#E5E3DB] [&_blockquote]:pl-3 [&_blockquote]:text-[#6B6B66] [&_h1]:mb-2 [&_h1]:mt-5 [&_h1]:text-[22px] [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:text-[19px] [&_h2]:font-semibold [&_h3]:mb-1.5 [&_h3]:mt-4 [&_h3]:text-[16px] [&_h3]:font-semibold [&_h4]:font-semibold [&_hr]:my-4 [&_hr]:border-[#E5E3DB] [&_li]:my-1 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_strong]:font-semibold [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_table]:text-[14px] [&_td]:border [&_td]:border-[#E5E3DB] [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-[#E5E3DB] [&_th]:bg-[#F5F4ED] [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown
        components={{
          code(props) {
            const { children, className } = props;
            const isBlock =
              /language-/.test(className ?? "") || String(children).includes("\n");
            if (!isBlock) {
              return (
                <code className="rounded bg-[#F0EEE6] px-1.5 py-0.5 font-mono text-[13px] text-[#1F1E1D]">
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
          a(props) {
            const { children, href } = props;
            const text = String(children);
            // Citation temps réel : [1](url) → chip superscript cliquable.
            if (/^\[\d+\]$/.test(text) && href) {
              return (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={href}
                  className="mx-0.5 inline-flex h-[18px] min-w-[18px] translate-y-[-4px] items-center justify-center rounded-full bg-[#D97757] px-1 align-super font-mono text-[10px] font-medium text-white no-underline transition-colors duration-150 hover:bg-[#C6613F]"
                >
                  {text.replace(/[[\]]/g, "")}
                </a>
              );
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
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
  const langMatch = className?.match(/language-([\w-]+)/);
  const lang = langMatch ? langMatch[1].toLowerCase() : "code";
  const lines = children.split("\n").length;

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
    <div className="group my-3 overflow-hidden rounded-xl border border-[#E5E3DB] bg-[#F7F6F2]">
      {/* En-tête : langage + copie */}
      <div className="flex items-center justify-between border-b border-[#E5E3DB] bg-[#F5F4ED] px-3 py-1.5">
        <span className="font-mono text-[11px] text-[#6B6B66]">
          {lang} · {lines} ligne{lines > 1 ? "s" : ""}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label="Copier le code"
          className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-[#6B6B66] transition-colors duration-150 hover:bg-[#E5E3DB]/60 hover:text-[#1F1E1D]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#4A7C59]" aria-hidden /> Copié
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden /> Copier
            </>
          )}
        </button>
      </div>

      <pre className="max-h-96 overflow-auto px-4 py-3 font-mono text-[13px] leading-relaxed text-[#1F1E1D] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#E5E3DB] [&::-webkit-scrollbar-track]:bg-transparent">{children}</pre>
    </div>
  );
}
