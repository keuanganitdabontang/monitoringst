import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { renderPdfPageToCanvas } from '../parser/extractPdf';

interface PdfPreviewProps {
  arrayBuffer: ArrayBuffer;
  pageCount: number;
  fileName: string;
}

export function PdfPreview({ arrayBuffer, pageCount, fileName }: PdfPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1.0);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setPage(1);
  }, [arrayBuffer]);

  useEffect(() => {
    let cancelled = false;
    async function render() {
      if (!canvasRef.current) return;
      setRendering(true);
      setError('');
      try {
        await renderPdfPageToCanvas(arrayBuffer, page, canvasRef.current, scale);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Gagal menampilkan pratinjau PDF.');
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }
    render();
    return () => {
      cancelled = true;
    };
  }, [arrayBuffer, page, scale]);

  return (
    <div className="card flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
        <span className="max-w-[200px] truncate font-medium text-slate-700" title={fileName}>
          {fileName}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.6, +(s - 0.15).toFixed(2)))}
            className="rounded p-1 text-slate-600 hover:bg-slate-200"
            title="Perkecil"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-10 text-center text-[11px] font-mono text-slate-600 tabular-nums">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.0, +(s + 0.15).toFixed(2)))}
            className="rounded p-1 text-slate-600 hover:bg-slate-200"
            title="Perbesar"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          {pageCount > 1 && (
            <>
              <span className="mx-1 h-4 w-px bg-slate-300" />
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1 text-[11px] tabular-nums text-slate-600">
                {page}/{pageCount}
              </span>
              <button
                type="button"
                disabled={page >= pageCount}
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-40"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="relative flex-1 overflow-auto bg-slate-200/70 p-3">
        {error ? (
          <div className="rounded-lg border border-overlap-200 bg-overlap-50 p-3 text-xs text-overlap-700">
            {error}
          </div>
        ) : (
          <div className="mx-auto flex w-fit justify-center bg-white shadow-md">
            <canvas ref={canvasRef} className={rendering ? 'opacity-60' : 'opacity-100'} />
          </div>
        )}
      </div>
    </div>
  );
}
