"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { Check, Copy } from "lucide-react";

/* Palette syntaxe dark IDE */
const LANG_LABELS: Record<string, string> = {
  html: "html",
  css: "css",
  js: "javascript",
  javascript: "javascript",
  ts: "typescript",
  typescript: "typescript",
  py: "python",
  python: "python",
  json: "json",
  bash: "bash",
  sh: "shell",
  md: "markdown",
};

/** Rendu markdown dark IDE (react-markdown) : blocs de code avec header,
 *  numéros de ligne, copie, citations [1](url) en chips superscript. */
export default function Markdown({ children }: { children: string }) {
  return (
    <div className="text-[15px] leading-relaxed text-[#e6edf3] [&_a]:text-[#79c0ff] [&_blockquote]:border-l-2 [&_blockquote]:border-[#7c6cff]/60 [&_blockquote]:pl-3 [&_blockquote]:text-[#8b949e] [&_h1]:mt-5 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:font-semibold [&_h4]:font-semibold [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_strong]:font-semibold [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown
        components={{
          code(props) {
            const { children, className } = props;
            const isBlock =
              /language-/.test(className ?? "") || String(children).includes("\n");
            if (!isBlock) {
              return (
                <code className="rounded bg-[#1c2129] px-1.5 py-0.5 font-mono text-[13px] text-[#a5d6ff]">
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
                  className="mx-0.5 inline-flex h-4 min-w-4 translate-y-[-6px] items-center justify-center rounded-full bg-gradient-to-r from-[#7c6cff] to-[#3ce6cf] px-1 align-super font-mono text-[10px] font-medium text-white transition-transform duration-150 hover:scale-110"
                >
                  {text.replace(/[[\]]/g, "")}
                </a>
              );
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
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
  const lang = langMatch ? (LANG_LABELS[langMatch[1].toLowerCase()] ?? langMatch[1]) : "code";
  const lines = children.split("\n");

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
    <div className="group my-3 overflow-hidden rounded-xl border border-[#30363d] bg-[#0d1117]">
      {/* Header fichier : langue + copie */}
      <div className="flex items-center justify-between border-b border-[#30363d] bg-[#161b22] px-3 py-1.5">
        <span className="flex items-center gap-2 font-mono text-[11px] text-[#8b949e]">
          <span className="h-2 w-2 rounded-full bg-[#7ee787]/80" aria-hidden />
          {lang} · {lines.length} lignes
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label="Copier le code"
          className="flex h-6 w-6 items-center justify-center rounded-md text-[#8b949e] transition-colors duration-150 hover:bg-[#30363d]/60 hover:text-[#e6edf3]"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[#7ee787]" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
        </button>
      </div>

      {/* Code + numéros de ligne */}
      <div className="flex max-h-96 overflow-auto font-mono text-[13px] leading-relaxed [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#30363d] [&::-webkit-scrollbar-track]:bg-transparent">
        <div aria-hidden className="select-none border-r border-[#30363d] px-2.5 py-3 text-right text-[#555f6e]">
          {lines.map((_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
        <pre className="flex-1 overflow-visible px-3 py-3 text-[#e6edf3]">{children}</pre>
      </div>
    </div>
  );
}
