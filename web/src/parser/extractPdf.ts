import { parseSuratItems } from './parseSuratItems';
import type { ParsedSurat, PdfExtractionSource, PdfTextItem } from './types';

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

export interface PdfExtractionResult {
  parsed: ParsedSurat;
  items: PdfTextItem[];
  pageCount: number;
  arrayBuffer: ArrayBuffer;
  extractionSource: PdfExtractionSource;
}

/**
 * Ekstraksi teks berbasis koordinat (x, y) langsung di browser menggunakan pdf.js (lazy-loaded).
 * File PDF hanya dibaca secara lokal untuk pratinjau dan ekstraksi; tidak diunggah ke server.
 */
export async function extractPdfFile(file: File): Promise<PdfExtractionResult> {
  const arrayBuffer = await file.arrayBuffer();
  // Clone buffer karena pdf.js worker dapat mentransfer/detach ArrayBuffer
  const bufferForParse = arrayBuffer.slice(0);
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: bufferForParse }).promise;

  const items: PdfTextItem[] = [];
  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    for (const raw of content.items) {
      if (!('str' in raw)) continue;
      if (!raw.str || raw.str.trim().length === 0) continue;
      const x = Array.isArray(raw.transform) ? Number(raw.transform[4]) : 0;
      const y = Array.isArray(raw.transform) ? Number(raw.transform[5]) : 0;
      items.push({
        str: raw.str,
        x,
        y,
        width: Number(raw.width ?? 0),
        height: Number(raw.height ?? 0),
        page: p,
      });
    }
  }

  const parsed = parseSuratItems(items);
  return {
    parsed,
    items,
    pageCount: doc.numPages,
    arrayBuffer,
    extractionSource: 'pdf-text',
  };
}

/**
 * Render satu halaman PDF ke elemen canvas untuk pratinjau berdampingan (PRD F3).
 */
export async function renderPdfPageToCanvas(
  arrayBuffer: ArrayBuffer,
  pageNum: number,
  canvas: HTMLCanvasElement,
  scale = 1.2
): Promise<{ width: number; height: number }> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: arrayBuffer.slice(0) }).promise;
  const clampedPage = Math.max(1, Math.min(pageNum, doc.numPages));
  const page = await doc.getPage(clampedPage);
  const viewport = page.getViewport({ scale });

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia.');

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  await page.render({ canvasContext: ctx, viewport }).promise;

  return { width: viewport.width, height: viewport.height };
}

/**
 * Render satu halaman PDF ke canvas baru untuk kebutuhan OCR lokal di browser.
 */
export async function renderPdfPageToOffscreenCanvas(
  arrayBuffer: ArrayBuffer,
  pageNum: number,
  scale = 2.0
): Promise<{ canvas: HTMLCanvasElement; pdfWidth: number; pdfHeight: number; scale: number }> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: arrayBuffer.slice(0) }).promise;
  const clampedPage = Math.max(1, Math.min(pageNum, doc.numPages));
  const page = await doc.getPage(clampedPage);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia untuk OCR.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;

  return {
    canvas,
    pdfWidth: viewport.width / scale,
    pdfHeight: viewport.height / scale,
    scale,
  };
}
