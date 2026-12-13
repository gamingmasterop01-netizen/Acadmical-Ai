import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Eraser, PenTool, RotateCcw, Trash2 } from 'lucide-react';
import { ImageAttachment, PaperFinish, Subject } from '../types';

interface LivePaperBoardProps {
  paperFinish: PaperFinish;
  onChangePaperFinish: (finish: PaperFinish) => void;
  onSolveFromPaper: (prompt: string, image: ImageAttachment, subject: Subject) => void;
}

const INK_COLORS = [
  { id: 'red', label: 'Crimson Ink', hex: '#ef4444' },
  { id: 'white', label: 'Chalk White', hex: '#f4f4f5' },
  { id: 'amber', label: 'Highlight Gold', hex: '#f59e0b' },
];

const paperBackgroundClass = (finish: PaperFinish): string => {
  switch (finish) {
    case 'ruled':
      return 'live-paper-ruled';
    case 'dots':
      return 'live-paper-dots';
    case 'obsidian':
      return 'bg-[#09090b]';
    case 'grid':
    default:
      return 'live-paper-grid';
  }
};

export const LivePaperBoard: React.FC<LivePaperBoardProps> = ({
  paperFinish,
  onChangePaperFinish,
  onSolveFromPaper,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const hasInkRef = useRef(false);
  const historyRef = useRef<ImageData[]>([]);

  const [inkColor, setInkColor] = useState<string>('#ef4444');
  const [isEraser, setIsEraser] = useState(false);
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [subject, setSubject] = useState<Subject>('Mathematics');
  const [notePrompt, setNotePrompt] = useState(
    'Solve the equation or diagram drawn on this Black & Red Live Paper step-by-step.'
  );
  const [hasInk, setHasInk] = useState(false);

  const paintExportBackground = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, w, h);

    if (paperFinish === 'grid') {
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.16)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      for (let y = 0; y <= h; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    } else if (paperFinish === 'ruled') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 1;
      for (let y = 36; y <= h; y += 34) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.35)';
      ctx.beginPath();
      ctx.moveTo(64, 0);
      ctx.lineTo(64, h);
      ctx.stroke();
    } else if (paperFinish === 'dots') {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
      for (let x = 24; x < w; x += 24) {
        for (let y = 24; y < h; y += 24) {
          ctx.fillRect(x, y, 1.5, 1.5);
        }
      }
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(280, Math.floor(rect.width));
      const height = Math.max(240, Math.floor(rect.height));

      if (
        canvas.width > 0 &&
        canvas.height > 0 &&
        Math.abs(canvas.width - width) <= 1 &&
        Math.abs(canvas.height - height) <= 1
      ) {
        return;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let snapshot: HTMLCanvasElement | null = null;
      if (hasInkRef.current && canvas.width > 0 && canvas.height > 0) {
        snapshot = document.createElement('canvas');
        snapshot.width = canvas.width;
        snapshot.height = canvas.height;
        snapshot.getContext('2d')?.drawImage(canvas, 0, 0);
      }

      canvas.width = width;
      canvas.height = height;
      ctx.clearRect(0, 0, width, height);

      if (snapshot) {
        ctx.drawImage(snapshot, 0, 0);
      }
    };

    syncCanvasSize();
    const observer = new ResizeObserver(() => syncCanvasSize());
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    historyRef.current = [
      ...historyRef.current.slice(-15),
      ctx.getImageData(0, 0, canvas.width, canvas.height),
    ];

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }

    isDrawingRef.current = true;
    const pos = getPointerPos(e);
    lastPointRef.current = pos;

    ctx.save();
    ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
    ctx.fillStyle = inkColor;
    const radius = (isEraser ? strokeWidth * 4 : strokeWidth) / 2;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, Math.max(1, radius), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    hasInkRef.current = true;
    setHasInk(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;

    const pos = getPointerPos(e);
    const prev = lastPointRef.current ?? pos;

    ctx.save();
    ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = isEraser ? strokeWidth * 4 : strokeWidth;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    ctx.restore();

    lastPointRef.current = pos;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || historyRef.current.length === 0) return;
    const prev = historyRef.current.pop()!;
    ctx.putImageData(prev, 0, 0);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasInkRef.current = false;
    setHasInk(false);
  };

  const handleSolve = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const exportCtx = exportCanvas.getContext('2d');
    if (exportCtx) {
      paintExportBackground(exportCtx, exportCanvas.width, exportCanvas.height);
      exportCtx.drawImage(canvas, 0, 0);
    }
    const dataUrl = exportCanvas.toDataURL('image/png');
    onSolveFromPaper(
      notePrompt.trim() || 'Solve the problem written on this paper step-by-step.',
      {
        id: `paper-${Date.now()}`,
        name: 'live-paper-sketch.png',
        mimeType: 'image/png',
        data: dataUrl,
      },
      subject
    );
  };

  return (
    <div className="flex h-full flex-col bg-[#09090b] p-2.5 sm:p-6 gap-2.5 sm:gap-4 overflow-hidden">
      {/* Paper Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-zinc-800 bg-[#101014] px-3 py-2 sm:px-4 sm:py-2.5">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <div className="flex items-center gap-1.5">
            {INK_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={c.label}
                onClick={() => {
                  setIsEraser(false);
                  setInkColor(c.hex);
                }}
                className={`flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-md border transition-transform ${
                  !isEraser && inkColor === c.hex
                    ? 'border-white scale-105'
                    : 'border-zinc-700 opacity-75 hover:opacity-100'
                }`}
                style={{ backgroundColor: c.hex }}
              >
                <PenTool className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-zinc-950" />
              </button>
            ))}

            <button
              type="button"
              onClick={() => setIsEraser((v) => !v)}
              className={`inline-flex min-h-[36px] sm:min-h-0 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                isEraser
                  ? 'border-red-600 bg-red-600 text-white'
                  : 'border-zinc-800 bg-[#16161b] text-zinc-300 hover:text-white'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>Eraser</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span>Stroke</span>
            <input
              type="range"
              min={1}
              max={8}
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(Number(e.target.value))}
              className="w-20 accent-red-600"
            />
          </div>

          <div className="flex items-center rounded-md bg-zinc-900 p-0.5 border border-zinc-800 overflow-x-auto no-scrollbar">
            {(['grid', 'ruled', 'dots', 'obsidian'] as PaperFinish[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => onChangePaperFinish(f)}
                className={`min-h-[32px] sm:min-h-0 rounded px-2 py-1 text-xs capitalize transition-colors ${
                  paperFinish === f
                    ? 'bg-red-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            className="inline-flex min-h-[36px] sm:min-h-0 items-center gap-1 rounded-md border border-zinc-800 bg-[#16161b] px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex min-h-[36px] sm:min-h-0 items-center gap-1 rounded-md border border-zinc-800 bg-[#16161b] px-2.5 py-1.5 text-xs text-zinc-300 hover:border-red-700 hover:text-red-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Interactive Black & Red Live Paper Canvas */}
      <div
        ref={containerRef}
        className={`relative flex-1 min-h-[240px] overflow-hidden rounded-xl border border-red-900/40 ${paperBackgroundClass(
          paperFinish
        )}`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="h-full w-full touch-none select-none cursor-crosshair block"
        />
        {!hasInk && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4">
            <p className="rounded-lg border border-zinc-800/80 bg-[#09090b]/85 px-4 py-2 text-center text-xs text-zinc-400">
              Draw an equation, geometry figure, or diagram with your finger or stylus.
            </p>
          </div>
        )}
      </div>

      {/* Solve Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 rounded-xl border border-zinc-800 bg-[#101014] p-2.5 sm:p-3 overflow-hidden">
        <select
          value={subject}
          onChange={(e) => setSubject(e.target.value as Subject)}
          className="min-h-[42px] sm:min-h-0 rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-base sm:text-xs font-medium text-zinc-100 focus:border-red-600 focus:outline-none shrink-0"
        >
          <option value="Mathematics">Mathematics</option>
          <option value="Science">Science</option>
          <option value="History">History</option>
          <option value="Computer Science">Computer Science</option>
          <option value="All Subjects">All Subjects</option>
        </select>

        <input
          type="text"
          value={notePrompt}
          onChange={(e) => setNotePrompt(e.target.value)}
          placeholder="Optional instruction for the AI tutor..."
          className="min-h-[42px] sm:min-h-0 min-w-0 flex-1 rounded-md border border-zinc-800 bg-[#16161b] px-3 py-2 text-base sm:text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
        />

        <button
          type="button"
          onClick={handleSolve}
          className="inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-2 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors whitespace-nowrap shrink-0"
        >
          <span>Solve from Live Paper</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
