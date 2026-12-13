import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Check, Copy, FileText, ArrowUpRight } from 'lucide-react';

interface ParsedArtifact {
  title: string;
  type: 'markdown' | 'code';
  content: string;
}

interface MarkdownRendererProps {
  content: string;
  onOpenArtifact?: (artifact: ParsedArtifact) => void;
}

export function extractArtifactsAndText(raw: string): {
  segments: Array<{ kind: 'text'; value: string } | { kind: 'artifact'; artifact: ParsedArtifact }>;
} {
  const regex = /<artifact\s+title="([^"]*)"(?:\s+type="([^"]*)")?\s*>([\s\S]*?)<\/artifact>/g;
  const segments: Array<
    { kind: 'text'; value: string } | { kind: 'artifact'; artifact: ParsedArtifact }
  > = [];

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const before = raw.slice(lastIndex, match.index).trim();
      if (before) segments.push({ kind: 'text', value: before });
    }
    const title = match[1]?.trim() || 'Study Canvas';
    const rawType = match[2]?.trim().toLowerCase();
    const type: 'markdown' | 'code' = rawType === 'code' ? 'code' : 'markdown';
    const content = match[3]?.trim() || '';
    segments.push({
      kind: 'artifact',
      artifact: { title, type, content },
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < raw.length) {
    const rest = raw.slice(lastIndex);
    // Handle an unclosed <artifact ...> while streaming
    const openMatch = /<artifact\s+title="([^"]*)"(?:\s+type="([^"]*)")?\s*>([\s\S]*)$/.exec(rest);
    if (openMatch) {
      const before = rest.slice(0, openMatch.index).trim();
      if (before) segments.push({ kind: 'text', value: before });
      const title = openMatch[1]?.trim() || 'Study Canvas';
      const rawType = openMatch[2]?.trim().toLowerCase();
      segments.push({
        kind: 'artifact',
        artifact: {
          title,
          type: rawType === 'code' ? 'code' : 'markdown',
          content: openMatch[3]?.trim() || '',
        },
      });
    } else if (rest.trim()) {
      segments.push({ kind: 'text', value: rest });
    }
  }

  return { segments };
}

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const codeText = String(children ?? '').replace(/\n$/, '');
  const isInline = !className && !codeText.includes('\n');

  if (isInline) {
    return <code className={className}>{children}</code>;
  }

  const lang = className?.replace('language-', '') || 'text';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-zinc-800 bg-[#0d0d10]">
      <div className="flex items-center justify-between border-b border-zinc-800/80 px-3 py-1.5 text-xs text-zinc-400">
        <span className="font-mono">{lang}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-red-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="!my-0 !border-0 !rounded-none !bg-transparent p-3.5 overflow-x-auto">
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  onOpenArtifact,
}) => {
  const { segments } = extractArtifactsAndText(content);

  return (
    <div className="tutor-prose space-y-3">
      {segments.map((seg, idx) => {
        if (seg.kind === 'artifact') {
          return (
            <div
              key={`artifact-${idx}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-900/50 bg-[#141418] px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-red-600/15 text-red-400 border border-red-600/30">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-zinc-100">
                    {seg.artifact.title}
                  </div>
                  <div className="text-xs text-zinc-400">
                    Study Canvas · {seg.artifact.type === 'code' ? 'Code Document' : 'Formatted Notes'}
                  </div>
                </div>
              </div>
              {onOpenArtifact && (
                <button
                  type="button"
                  onClick={() => onOpenArtifact(seg.artifact)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Open Canvas</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        }

        return (
          <ReactMarkdown
            key={`md-${idx}`}
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[rehypeKatex]}
            components={{
              code({ className, children }) {
                return <CodeBlock className={className}>{children}</CodeBlock>;
              },
              a({ href, children }) {
                const safeHref =
                  href && (href.startsWith('http://') || href.startsWith('https://')) ? href : undefined;
                return (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-red-400 underline decoration-red-500/40 underline-offset-2 hover:text-red-300"
                  >
                    {children}
                  </a>
                );
              },
            }}
          >
            {seg.value}
          </ReactMarkdown>
        );
      })}
    </div>
  );
};
