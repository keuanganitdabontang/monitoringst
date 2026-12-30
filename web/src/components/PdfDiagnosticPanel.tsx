import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, FileCode2 } from 'lucide-react';
import type { PdfExtractionResult } from '../parser/extractPdf';
import type { PdfTextItem } from '../parser/types';

interface PdfDiagnosticPanelProps {
  fileName: string;
  result: PdfExtractionResult;
}

const MAX_DISPLAY_ITEMS = 200;

function formatItemsAsLines(items: PdfTextItem[]): string {
  if (items.length === 0) return '(Tidak ada item teks yang diekstrak)';
  const byPage = new Map<number, PdfTextItem[]>();
  for (const it of items) {
    const page = it.page && it.page > 0 ? it.page : 1;
    const list = byPage.get(page);
    if (list) list.push(it);
    else byPage.set(page, [it]);
  }

  const out: string[] = [];
  const pages = [...byPage.keys()].sort((a, b) => a - b);
  for (const page of pages) {
    out.push(`=== Halaman ${page} ===`);
    const pageItems = [...(byPage.get(page) ?? [])].sort((a, b) => b.y - a.y || a.x - b.x);
    const clusters: { yRef: number; items: PdfTextItem[] }[] = [];
    for (const it of pageItems) {
      const target = clusters.find((c) => Math.abs(c.yRef - it.y) <= 3.5);
      if (target) {
        target.items.push(it);
      } else {
        clusters.push({ yRef: it.y, items: [it] });
      }
    }
    for (const cluster of clusters) {
      const lineItems = cluster.items.sort((a, b) => a.x - b.x);
      const joined = lineItems
        .map((it) => `[x=${it.x.toFixed(1)}] ${it.str}`)
        .join('  |  ');
      out.push(`y=${cluster.yRef.toFixed(1)} : ${joined}`);
    }
  }
  return out.join('\n');
}

export function PdfDiagnosticPanel({ fileName, result }: PdfDiagnosticPanelProps) {
  const [open, setOpen] = useState(false);
  const [copiedType, setCopiedType] = useState<'json' | 'lines' | null>(null);

  const visibleItems = useMemo(
    () => result.items.slice(0, MAX_DISPLAY_ITEMS),
    [result.items]
  );

  const copyText = async (text: string, type: 'json' | 'lines') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Fallback untuk browser tanpa akses Clipboard API
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 1800);
    }
  };

  const handleCopyJson = () => {
    const payload = {
      fileName,
      pageCount: result.pageCount,
      extractionSource: result.extractionSource,
      itemCount: result.items.length,
      parsed: result.parsed,
      items: result.items,
    };
    void copyText(JSON.stringify(payload, null, 2), 'json');
  };

  const handleCopyLines = () => {
    void copyText(formatItemsAsLines(result.items), 'lines');
  };

  const sourceLabel =
    result.extractionSource === 'ocr' ? 'OCR Browser (Beta)' : 'Teks Digital pdf.js';

  return (
    <div className="card overflow-hidden border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <FileCode2 className="h-4 w-4 text-slate-500" />
          <span>Diagnostik PDF (Teks &amp; Koordinat Mentah)</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
            {result.items.length} item
          </span>
        </div>
        {open ? (
          <ChevronDown className="h-4 w-4 text-slate-400" />
        ) : (
          <ChevronRight className="h-4 w-4 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 p-4">
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
            <div className="rounded-md border border-slate-200 bg-white px-2.5 py-2">
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Sumber</p>
              <p className="mt-0.5 font-semibold text-navy-900">{sourceLabel}</p>
            </div>
            <div className="rounded-md border border-slate-200 bg-white px-2.5 py-2">
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Halaman</p>
              <p className="mt-0.5 font-semibold tabular-nums text-navy-900">{result.pageCount}</p>
            </div>
            <div className="rounded-md border border-slate-200 bg-white px-2.5 py-2">
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Item Teks</p>
              <p className="mt-0.5 font-semibold tabular-nums text-navy-900">
                {result.items.length}
              </p>
            </div>
            <div className="rounded-md border border-slate-200 bg-white px-2.5 py-2">
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Personil</p>
              <p className="mt-0.5 font-semibold tabular-nums text-navy-900">
                {result.parsed.personil.length}
              </p>
            </div>
            <div className="rounded-md border border-slate-200 bg-white px-2.5 py-2">
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Peringatan</p>
              <p className="mt-0.5 font-semibold tabular-nums text-navy-900">
                {result.parsed.peringatan.length}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyJson}
              className="btn-secondary py-1.5 text-xs"
            >
              {copiedType === 'json' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedType === 'json' ? 'JSON Tersalin!' : 'Salin JSON Diagnostik'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyLines}
              className="btn-secondary py-1.5 text-xs"
            >
              {copiedType === 'lines' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedType === 'lines' ? 'Teks Baris Tersalin!' : 'Salin Teks Baris'}</span>
            </button>
          </div>

          <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="sticky top-0 bg-slate-100 text-[10px] uppercase text-slate-600">
                <tr>
                  <th className="px-2.5 py-1.5">Hal</th>
                  <th className="px-2.5 py-1.5">X</th>
                  <th className="px-2.5 py-1.5">Y</th>
                  <th className="px-2.5 py-1.5">W</th>
                  <th className="px-2.5 py-1.5">Teks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-slate-400">
                      Tidak ada item teks pada PDF ini.
                    </td>
                  </tr>
                ) : (
                  visibleItems.map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="px-2.5 py-1 tabular-nums text-slate-500">
                        {item.page ?? 1}
                      </td>
                      <td className="px-2.5 py-1 tabular-nums text-slate-700">
                        {item.x.toFixed(1)}
                      </td>
                      <td className="px-2.5 py-1 tabular-nums text-slate-700">
                        {item.y.toFixed(1)}
                      </td>
                      <td className="px-2.5 py-1 tabular-nums text-slate-500">
                        {(item.width ?? 0).toFixed(1)}
                      </td>
                      <td className="whitespace-pre-wrap break-all px-2.5 py-1 text-navy-900">
                        {item.str}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {result.items.length > MAX_DISPLAY_ITEMS && (
            <p className="text-[11px] text-slate-500">
              Menampilkan {MAX_DISPLAY_ITEMS} dari {result.items.length} item teks. Gunakan tombol{' '}
              <strong>Salin JSON Diagnostik</strong> untuk melihat seluruh data.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
