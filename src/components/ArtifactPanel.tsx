import React, { useState } from 'react';
import { Check, Copy, Download, Edit3, Eye, Sparkles, X } from 'lucide-react';
import { ArtifactDocument } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ArtifactPanelProps {
  artifact: ArtifactDocument;
  onUpdate: (updatedContent: string) => void;
  onPracticeFromArtifact: (title: string) => void;
  onClose: () => void;
}

export const ArtifactPanel: React.FC<ArtifactPanelProps> = ({
  artifact,
  onUpdate,
  onPracticeFromArtifact,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownload = () => {
    const blob = new Blob([artifact.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = artifact.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    a.download = `${slug || 'study-canvas'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="flex h-full flex-col border-l border-zinc-800 bg-[#0d0d10]">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-800 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-zinc-100">{artifact.title}</h2>
          <p className="text-xs text-zinc-400">
            {artifact.subject} · Study Canvas
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center rounded-md bg-zinc-900 p-0.5 border border-zinc-800">
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'preview'
                  ? 'bg-red-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>View</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'edit'
                  ? 'bg-red-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            title="Copy canvas"
            className="flex h-9 w-9 sm:h-auto sm:w-auto items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:border-red-600/50 hover:text-white transition-colors"
          >
            {copied ? <Check className="h-4 w-4 text-red-400" /> : <Copy className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            title="Download Markdown"
            className="flex h-9 w-9 sm:h-auto sm:w-auto items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:border-red-600/50 hover:text-white transition-colors"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close canvas"
            className="flex h-9 w-9 sm:h-auto sm:w-auto items-center justify-center rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        {viewMode === 'preview' ? (
          artifact.type === 'code' ? (
            <pre className="rounded-lg border border-zinc-800 bg-[#09090b] p-4 font-mono text-xs text-zinc-100 overflow-x-auto whitespace-pre-wrap">
              {artifact.content}
            </pre>
          ) : (
            <MarkdownRenderer content={artifact.content} />
          )
        ) : (
          <textarea
            value={artifact.content}
            onChange={(e) => onUpdate(e.target.value)}
            aria-label="Edit study canvas notes"
            className="h-full min-h-[360px] w-full resize-none rounded-lg border border-zinc-800 bg-[#09090b] p-4 font-mono text-base sm:text-xs leading-relaxed text-zinc-100 focus:border-red-600 focus:outline-none"
          />
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-zinc-800 px-4 py-2.5 bg-[#09090b]/80 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <span className="text-xs text-zinc-400 tabular-nums">
          {artifact.content.split(/\s+/).filter(Boolean).length} words
        </span>
        <button
          type="button"
          onClick={() => onPracticeFromArtifact(artifact.title)}
          className="inline-flex min-h-[38px] sm:min-h-0 items-center gap-1.5 rounded-md border border-red-600/40 bg-red-600/15 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-600 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Quiz Me on This</span>
        </button>
      </div>
    </aside>
  );
};
