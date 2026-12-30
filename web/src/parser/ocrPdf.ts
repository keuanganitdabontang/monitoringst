import { renderPdfPageToOffscreenCanvas, type PdfExtractionResult } from './extractPdf';
import { parseSuratItems } from './parseSuratItems';
import type { PdfTextItem } from './types';

export interface OcrProgressInfo {
  page: number;
  totalPages: number;
  status: string;
  progress: number; // 0..1
}

interface TesseractBBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface TesseractWord {
  text: string;
  bbox: TesseractBBox;
}

interface TesseractLine {
  words?: TesseractWord[];
}

interface TesseractRecognizeResult {
  data?: {
    words?: TesseractWord[];
    lines?: TesseractLine[];
  };
}

const MAX_OCR_PAGES = 5;
const OCR_RENDER_SCALE = 2.0;

/**
 * Menjalankan OCR lokal di browser (Beta) menggunakan tesseract.js (lazy-loaded).
 * File PDF tetap diproses 100% di browser dan tidak dikirim ke server mana pun.
 */
export async function runBrowserOcrOnPdf(
  arrayBuffer: ArrayBuffer,
  pageCount: number,
  onProgress?: (info: OcrProgressInfo) => void
): Promise<PdfExtractionResult> {
  const totalPages = Math.max(1, Math.min(pageCount, MAX_OCR_PAGES));
  let currentPage = 1;

  const tesseract = await import('tesseract.js');
  const worker = await tesseract.createWorker('ind', 1, {
    logger: (msg: { status?: string; progress?: number }) => {
      if (!onProgress) return;
      const rawProgress = typeof msg.progress === 'number' ? msg.progress : 0;
      const clamped = Math.max(0, Math.min(1, rawProgress));
      const overall = ((currentPage - 1) + clamped) / totalPages;
      onProgress({
        page: currentPage,
        totalPages,
        status: msg.status || 'Memproses OCR...',
        progress: Math.max(0, Math.min(1, overall)),
      });
    },
  });

  const ocrItems: PdfTextItem[] = [];
  try {
    for (let p = 1; p <= totalPages; p += 1) {
      currentPage = p;
      onProgress?.({
        page: p,
        totalPages,
        status: `Merender halaman ${p} dari ${totalPages}...`,
        progress: (p - 1) / totalPages,
      });

      const { canvas, pdfHeight, scale } = await renderPdfPageToOffscreenCanvas(
        arrayBuffer,
        p,
        OCR_RENDER_SCALE
      );

      const recognized = (await worker.recognize(canvas)) as unknown as TesseractRecognizeResult;
      const data = recognized?.data;
      const words: TesseractWord[] =
        Array.isArray(data?.words) && data.words.length > 0
          ? data.words
          : Array.isArray(data?.lines)
          ? data.lines.flatMap((line) => (Array.isArray(line.words) ? line.words : []))
          : [];

      for (const word of words) {
        const text = typeof word.text === 'string' ? word.text.trim() : '';
        if (!text || !word.bbox) continue;
        const { x0, y0, x1, y1 } = word.bbox;
        ocrItems.push({
          str: text,
          x: x0 / scale,
          y: pdfHeight - y1 / scale,
          width: Math.max(0, (x1 - x0) / scale),
          height: Math.max(0, (y1 - y0) / scale),
          page: p,
        });
      }

      onProgress?.({
        page: p,
        totalPages,
        status: `Selesai halaman ${p} dari ${totalPages}`,
        progress: p / totalPages,
      });
    }
  } finally {
    await worker.terminate();
  }

  const parsed = parseSuratItems(ocrItems, { yTolerance: 5.5, isOcr: true });
  parsed.peringatan.unshift({
    code: 'OCR_BETA_RESULT',
    level: 'info',
    message:
      'Data diekstrak melalui OCR di browser (Beta). Harap verifikasi ulang NIP, nama, perihal, dan tanggal sebelum menyimpan.',
  });

  if (pageCount > MAX_OCR_PAGES) {
    parsed.peringatan.push({
      code: 'OCR_PAGE_LIMIT',
      level: 'info',
      message: `PDF memiliki ${pageCount} halaman. OCR Beta hanya memproses ${MAX_OCR_PAGES} halaman pertama.`,
    });
  }

  return {
    parsed,
    items: ocrItems,
    pageCount,
    arrayBuffer,
    extractionSource: 'ocr',
  };
}
