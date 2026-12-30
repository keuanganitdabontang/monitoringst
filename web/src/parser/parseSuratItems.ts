import { cekKonsistensiJumlahHari, hitungHariAktif } from '../domain/hariAktif';
import { normalizeNomorSurat, normalizePeran } from '../domain/normalize';
import { formatTanggalPendek, isValidIsoDate, parseTanggalIndonesia } from '../domain/tanggal';
import type { SatuanHari } from '../types/models';
import type {
  ParsedPersonil,
  ParsedSurat,
  ParseSuratOptions,
  ParseWarning,
  PdfTextItem,
} from './types';

interface NormalizedItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  page: number;
}

interface VisualLine {
  y: number;
  page: number;
  items: NormalizedItem[];
  text: string;
}

interface ColumnBounds {
  headerY: number;
  colNoX: number;
  colNamaX: number;
  colJabatanX: number;
  colJumlahX: number;
  noRightEdge: number;
}

interface WaktuParseResult {
  jumlah_hari: number;
  satuan_hari: SatuanHari;
  tanggal_mulai: string;
  tanggal_selesai: string;
  matchIndex: number;
  matchLength: number;
  valueStartToken: string;
}

const DEFAULT_Y_TOLERANCE = 3.0;
const PAGE_Y_OFFSET = 10_000;

const SEP_PATTERN = '(?:[-–—]|s\\.?\\/?d\\.?|sampai\\s+dengan|hingga)';

const KNOWN_ROLES = [
  'Wakil Penanggung Jawab',
  'Penanggung Jawab',
  'Pengendali Teknis',
  'Ketua Tim',
  'Anggota',
] as const;

const EXACT_ROLE_REGEX =
  /^(?:wakil\s+penanggung\s+jawab|penanggung\s+jawab|pengendali\s+teknis|ketua\s+tim|anggota)$/i;

function estimateWidth(item: NormalizedItem): number {
  if (item.width > 0) return item.width;
  return item.str.length * Math.max(4.0, (item.height || 8) * 0.5);
}

function joinItemsWithRanges(items: NormalizedItem[]): {
  text: string;
  ranges: { item: NormalizedItem; start: number; end: number }[];
} {
  if (items.length === 0) return { text: '', ranges: [] };
  const sorted = [...items].sort((a, b) => a.x - b.x);
  let out = '';
  let prevEnd = sorted[0].x;
  const ranges: { item: NormalizedItem; start: number; end: number }[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const cur = sorted[i];
    const cleanStr = cur.str.replace(/\s+/g, ' ');
    if (i > 0) {
      const gap = cur.x - prevEnd;
      if (gap > 1.5 && !out.endsWith(' ') && !cleanStr.startsWith(' ')) {
        out += ' ';
      }
    }
    const trimmedLeading = out.length === 0 ? cleanStr.trimStart() : cleanStr;
    const start = out.length;
    out += trimmedLeading;
    const end = out.length;
    ranges.push({ item: cur, start, end });
    prevEnd = Math.max(prevEnd, cur.x + Math.max(0, estimateWidth(cur)));
  }

  // Trim trailing whitespace while preserving relative indices accurately enough
  const trimmed = out.replace(/\s+/g, ' ').trim();
  if (trimmed === out.trim()) {
    const leadTrim = out.length - out.trimStart().length;
    if (leadTrim > 0) {
      for (const r of ranges) {
        r.start = Math.max(0, r.start - leadTrim);
        r.end = Math.max(0, r.end - leadTrim);
      }
    }
  }
  return { text: trimmed, ranges };
}

function joinItems(items: NormalizedItem[]): string {
  return joinItemsWithRanges(items).text;
}

function groupIntoLines(items: NormalizedItem[], yTolerance: number): VisualLine[] {
  // Urutkan dari atas ke bawah (y menurun), lalu kiri ke kanan (x menaik)
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const clusters: { ySum: number; count: number; yRef: number; page: number; items: NormalizedItem[] }[] = [];

  for (const item of sorted) {
    let target = clusters.find(
      (c) => c.page === item.page && Math.abs(c.yRef - item.y) <= yTolerance
    );
    if (!target) {
      target = { ySum: 0, count: 0, yRef: item.y, page: item.page, items: [] };
      clusters.push(target);
    }
    target.items.push(item);
    target.ySum += item.y;
    target.count += 1;
    target.yRef = target.ySum / target.count;
  }

  return clusters
    .map((c) => {
      const lineItems = c.items.sort((a, b) => a.x - b.x);
      return {
        y: c.yRef,
        page: c.page,
        items: lineItems,
        text: joinItems(lineItems),
      };
    })
    .filter((l) => l.text.length > 0)
    .sort((a, b) => b.y - a.y);
}

function isPageNoiseLine(text: string): boolean {
  const lower = text.trim().toLowerCase();
  return (
    /^pemeriksa\s+inspektorat\b/.test(lower) ||
    /^\(?peraturan\s+walikota\b/.test(lower) ||
    /^\(?kode\s+etik\s+apip\b/.test(lower) ||
    /^halaman\s+\d+/.test(lower)
  );
}

function isStopMarker(text: string): boolean {
  const lower = text.trim().toLowerCase();
  return (
    /^untuk\s+melaksanakan\b/.test(lower) ||
    /^untuk\b/.test(lower) ||
    /^melaksanakan\b/.test(lower) ||
    /^waktu\b/.test(lower) ||
    /^pada\s+tanggal\b/.test(lower) ||
    /^inspektur\b/.test(lower) ||
    /^dikeluarkan\s+di\b/.test(lower) ||
    isPageNoiseLine(lower)
  );
}

function isRepeatedTableHeaderLine(line: VisualLine): boolean {
  const lower = line.text.trim().toLowerCase();
  if (!lower.includes('nama') || !lower.includes('jabatan')) return false;
  return (
    /\bno\.?\b/.test(lower) ||
    /\bjumlah\b/.test(lower) ||
    /^nama\s+jabatan\b/.test(lower)
  );
}

function normalizeOcrDigits(raw: string, isOcr: boolean): string {
  if (!isOcr) return raw;
  return raw.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
}

function parseIndoDateFlexible(raw: string, isOcr: boolean): string | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  const direct = parseTanggalIndonesia(cleaned);
  if (direct) return direct;
  if (!isOcr) return null;
  const fixed = cleaned.replace(/^([0-9OoIl]{1,2})\s+([A-Za-z]+)\s+([0-9OoIl]{4})$/, (_, d, m, y) => {
    return `${normalizeOcrDigits(d, true)} ${m} ${normalizeOcrDigits(y, true)}`;
  });
  return parseTanggalIndonesia(fixed);
}

function parseWaktuMatch(text: string, isOcr: boolean, allowWithoutHari = false): WaktuParseResult | null {
  const cleanText = text.replace(/\s+/g, ' ');

  // (a) Format lengkap: X hari [kerja|kalender] [pada] tanggal D Bulan YYYY <SEP> D Bulan YYYY
  const rFull = new RegExp(
    `(\\d+)\\s*hari(?:\\s+(kerja|kalender))?(?:\\s+pada)?\\s+tanggal\\s+(\\d{1,2}\\s+[A-Za-z]+\\s+\\d{4})\\s*${SEP_PATTERN}\\s*(\\d{1,2}\\s+[A-Za-z]+\\s+\\d{4})`,
    'i'
  );
  const mFull = cleanText.match(rFull);
  if (mFull) {
    const startIso = parseIndoDateFlexible(mFull[3], isOcr);
    const endIso = parseIndoDateFlexible(mFull[4], isOcr);
    if (startIso && endIso) {
      return {
        jumlah_hari: Number(mFull[1]),
        satuan_hari: mFull[2]?.toLowerCase() === 'kalender' ? 'kalender' : 'kerja',
        tanggal_mulai: startIso,
        tanggal_selesai: endIso,
        matchIndex: mFull.index ?? 0,
        matchLength: mFull[0].length,
        valueStartToken: mFull[1],
      };
    }
  }

  // (b) Tahun sama: X hari [kerja|kalender] [pada] tanggal D Bulan <SEP> D Bulan YYYY
  const rSameYear = new RegExp(
    `(\\d+)\\s*hari(?:\\s+(kerja|kalender))?(?:\\s+pada)?\\s+tanggal\\s+(\\d{1,2}\\s+[A-Za-z]+)\\s*${SEP_PATTERN}\\s*(\\d{1,2}\\s+[A-Za-z]+\\s+(\\d{4}))`,
    'i'
  );
  const mSameYear = cleanText.match(rSameYear);
  if (mSameYear) {
    const startIso = parseIndoDateFlexible(`${mSameYear[3]} ${mSameYear[5]}`, isOcr);
    const endIso = parseIndoDateFlexible(mSameYear[4], isOcr);
    if (startIso && endIso) {
      return {
        jumlah_hari: Number(mSameYear[1]),
        satuan_hari: mSameYear[2]?.toLowerCase() === 'kalender' ? 'kalender' : 'kerja',
        tanggal_mulai: startIso,
        tanggal_selesai: endIso,
        matchIndex: mSameYear.index ?? 0,
        matchLength: mSameYear[0].length,
        valueStartToken: mSameYear[1],
      };
    }
  }

  // (c) Bulan & tahun sama: X hari [kerja|kalender] [pada] tanggal D <SEP> D Bulan YYYY
  const rSameMonth = new RegExp(
    `(\\d+)\\s*hari(?:\\s+(kerja|kalender))?(?:\\s+pada)?\\s+tanggal\\s+(\\d{1,2})\\s*${SEP_PATTERN}\\s*(\\d{1,2}\\s+([A-Za-z]+)\\s+(\\d{4}))`,
    'i'
  );
  const mSameMonth = cleanText.match(rSameMonth);
  if (mSameMonth) {
    const startIso = parseIndoDateFlexible(
      `${mSameMonth[3]} ${mSameMonth[5]} ${mSameMonth[6]}`,
      isOcr
    );
    const endIso = parseIndoDateFlexible(mSameMonth[4], isOcr);
    if (startIso && endIso) {
      return {
        jumlah_hari: Number(mSameMonth[1]),
        satuan_hari: mSameMonth[2]?.toLowerCase() === 'kalender' ? 'kalender' : 'kerja',
        tanggal_mulai: startIso,
        tanggal_selesai: endIso,
        matchIndex: mSameMonth.index ?? 0,
        matchLength: mSameMonth[0].length,
        valueStartToken: mSameMonth[1],
      };
    }
  }

  // (d) Tugas 1 hari / tanpa rentang: X hari [kerja|kalender] [pada] tanggal D Bulan YYYY
  const rSingle =
    /(\d+)\s*hari(?:\s+(kerja|kalender))?(?:\s+pada)?\s+tanggal\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i;
  const mSingle = cleanText.match(rSingle);
  if (mSingle) {
    const startIso = parseIndoDateFlexible(mSingle[3], isOcr);
    if (startIso) {
      return {
        jumlah_hari: Number(mSingle[1]),
        satuan_hari: mSingle[2]?.toLowerCase() === 'kalender' ? 'kalender' : 'kerja',
        tanggal_mulai: startIso,
        tanggal_selesai: startIso,
        matchIndex: mSingle.index ?? 0,
        matchLength: mSingle[0].length,
        valueStartToken: mSingle[1],
      };
    }
  }

  // (e) Pada baris berlabel "Waktu": rentang tanggal tanpa awalan "X hari"
  if (allowWithoutHari && /^waktu\b/i.test(cleanText.trim())) {
    const rDateFull = new RegExp(
      `(\\d{1,2}\\s+[A-Za-z]+\\s+\\d{4})\\s*${SEP_PATTERN}\\s*(\\d{1,2}\\s+[A-Za-z]+\\s+\\d{4})`,
      'i'
    );
    const mdFull = cleanText.match(rDateFull);
    if (mdFull) {
      const startIso = parseIndoDateFlexible(mdFull[1], isOcr);
      const endIso = parseIndoDateFlexible(mdFull[2], isOcr);
      if (startIso && endIso) {
        return {
          jumlah_hari: hitungHariAktif(startIso, endIso, 'kerja'),
          satuan_hari: 'kerja',
          tanggal_mulai: startIso,
          tanggal_selesai: endIso,
          matchIndex: mdFull.index ?? 0,
          matchLength: mdFull[0].length,
          valueStartToken: mdFull[1].split(/\s+/)[0],
        };
      }
    }

    const rDateSameYear = new RegExp(
      `(\\d{1,2}\\s+[A-Za-z]+)\\s*${SEP_PATTERN}\\s*(\\d{1,2}\\s+[A-Za-z]+\\s+(\\d{4}))`,
      'i'
    );
    const mdYear = cleanText.match(rDateSameYear);
    if (mdYear) {
      const startIso = parseIndoDateFlexible(`${mdYear[1]} ${mdYear[3]}`, isOcr);
      const endIso = parseIndoDateFlexible(mdYear[2], isOcr);
      if (startIso && endIso) {
        return {
          jumlah_hari: hitungHariAktif(startIso, endIso, 'kerja'),
          satuan_hari: 'kerja',
          tanggal_mulai: startIso,
          tanggal_selesai: endIso,
          matchIndex: mdYear.index ?? 0,
          matchLength: mdYear[0].length,
          valueStartToken: mdYear[1].split(/\s+/)[0],
        };
      }
    }

    const rDateSameMonth = new RegExp(
      `(\\d{1,2})\\s*${SEP_PATTERN}\\s*(\\d{1,2}\\s+([A-Za-z]+)\\s+(\\d{4}))`,
      'i'
    );
    const mdMonth = cleanText.match(rDateSameMonth);
    if (mdMonth) {
      const startIso = parseIndoDateFlexible(`${mdMonth[1]} ${mdMonth[3]} ${mdMonth[4]}`, isOcr);
      const endIso = parseIndoDateFlexible(mdMonth[2], isOcr);
      if (startIso && endIso) {
        return {
          jumlah_hari: hitungHariAktif(startIso, endIso, 'kerja'),
          satuan_hari: 'kerja',
          tanggal_mulai: startIso,
          tanggal_selesai: endIso,
          matchIndex: mdMonth.index ?? 0,
          matchLength: mdMonth[0].length,
          valueStartToken: mdMonth[1],
        };
      }
    }
  }

  return null;
}

function findHeaderAnchor(
  nearbyItems: NormalizedItem[],
  pattern: RegExp,
  multiWordTarget?: string
): NormalizedItem | null {
  const direct = nearbyItems.find((it) => pattern.test(it.str.trim()));
  if (direct) return direct;

  if (multiWordTarget) {
    const firstWord = multiWordTarget.split(/\s+/)[0];
    const firstRegex = new RegExp(`^${firstWord}\\b`, 'i');
    const candidate = nearbyItems.find((it) => firstRegex.test(it.str.trim()));
    if (candidate) return candidate;
  }

  // Cadangan token terpecah (mis. "N" "a" "m" "a")
  if (multiWordTarget) {
    const cleanTarget = multiWordTarget.replace(/\s+/g, '').toLowerCase();
    const sorted = [...nearbyItems].sort((a, b) => a.x - b.x);
    for (let i = 0; i < sorted.length; i += 1) {
      let acc = '';
      for (let j = i; j < sorted.length && acc.length < cleanTarget.length; j += 1) {
        acc += sorted[j].str.replace(/\s+/g, '').toLowerCase();
        if (acc === cleanTarget) return sorted[i];
        if (!cleanTarget.startsWith(acc)) break;
      }
    }
  }

  return null;
}

function findColumnBounds(
  lines: VisualLine[],
  items: NormalizedItem[],
  prelimLowerLimitY: number,
  isOcr: boolean
): ColumnBounds | null {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lower = line.text.toLowerCase();
    if (!lower.includes('nama') || !lower.includes('jabatan')) continue;

    // Kumpulkan item pada baris header (serta baris ±14 pt jika "Jumlah hari" terbungkus dua baris)
    const nearbyItems: NormalizedItem[] = [];
    for (const candidate of lines) {
      if (candidate.page === line.page && Math.abs(candidate.y - line.y) <= 14) {
        nearbyItems.push(...candidate.items);
      }
    }

    const noItem = findHeaderAnchor(nearbyItems, /^no\.?$/i, 'no');
    const namaItem = findHeaderAnchor(nearbyItems, /^nama\b/i, 'nama');
    const jabatanItem = findHeaderAnchor(nearbyItems, /^jabatan\b/i, 'jabatan');
    const jumlahItem = findHeaderAnchor(nearbyItems, /^jumlah\b/i, 'jumlah');

    if (!namaItem || !jabatanItem || !jumlahItem) continue;

    const headerY = Math.min(line.y, namaItem.y);
    const noX = noItem ? noItem.x : 0;
    const colNoX = noItem ? Math.max(0, noItem.x - 10) : 0;
    const noRightEdge = noItem ? noItem.x + Math.max(estimateWidth(noItem), 14) : 48;

    let colJabatanX = jabatanItem.x - 6;
    let colJumlahX = jumlahItem.x - 6;

    // Tentukan batas bawah sementara untuk memeriksa koordinat data tabel nyata
    const regionItems = items.filter((it) => it.y < headerY - 4 && it.y > prelimLowerLimitY);
    const regionLines = lines.filter((l) => l.y < headerY - 4 && l.y > prelimLowerLimitY);

    // 1. Anchoring colNamaX dari data nyata (mengatasi header "Nama" rata tengah seperti PDF FPDF 1.7!)
    let colNamaX: number | null = null;
    const nipPattern = isOcr ? /^NIP\b/i : /^NIP\s*[,.:;]?\s*\d/i;
    const nipCandidates = regionItems
      .filter((it) => nipPattern.test(it.str.trim()) && it.x > noX + 8 && it.x < jabatanItem.x - 15)
      .map((it) => it.x);

    if (nipCandidates.length > 0) {
      const minNipX = Math.min(...nipCandidates);
      colNamaX = Math.max(noRightEdge + 1, minNipX - 4);
    } else {
      const dataNamaXs: number[] = [];
      for (const rl of regionLines) {
        if (isRepeatedTableHeaderLine(rl) || isPageNoiseLine(rl.text)) continue;
        if (/^inspektur\b/i.test(rl.text.trim())) break;
        const first = rl.items[0];
        if (first && first.x <= noRightEdge + 6 && /^\d+\.$/.test(first.str.trim())) {
          const nextItem = rl.items.find(
            (it) => it.x > noRightEdge && it.x < jabatanItem.x - 15
          );
          if (nextItem) dataNamaXs.push(nextItem.x);
        }
      }
      if (dataNamaXs.length > 0) {
        const minNamaDataX = Math.min(...dataNamaXs);
        colNamaX = Math.max(noRightEdge + 1, minNamaDataX - 4);
      } else {
        colNamaX = Math.min(namaItem.x - 6, noRightEdge + 4);
      }
    }

    // 2. Haluskan colJabatanX & colJumlahX jika header rata tengah sedikit di kanan data kolomnya
    const roleXs: number[] = [];
    const hariXs: number[] = [];
    for (const it of regionItems) {
      const s = it.str.trim();
      if (EXACT_ROLE_REGEX.test(s) && it.x > colNamaX + 40 && it.x < colJumlahX - 10) {
        roleXs.push(it.x);
      }
      if (/^\d+\s*hari$/i.test(s) && it.x > colJabatanX + 40) {
        hariXs.push(it.x);
      }
    }
    if (roleXs.length > 0) {
      const minRoleX = Math.min(...roleXs);
      if (minRoleX - 4 < colJabatanX && minRoleX - 4 > colNamaX + 40) {
        colJabatanX = minRoleX - 4;
      }
    }
    if (hariXs.length > 0) {
      const minHariX = Math.min(...hariXs);
      if (minHariX - 4 < colJumlahX && minHariX - 4 > colJabatanX + 40) {
        colJumlahX = minHariX - 4;
      }
    }

    // Pastikan urutan batas kolom monoton ketat
    if (colNamaX <= colNoX) colNamaX = colNoX + 10;
    if (colJabatanX <= colNamaX) colJabatanX = Math.max(colNamaX + 40, jabatanItem.x - 6);
    if (colJumlahX <= colJabatanX) colJumlahX = Math.max(colJabatanX + 40, jumlahItem.x - 6);

    return {
      headerY,
      colNoX,
      colNamaX,
      colJabatanX,
      colJumlahX,
      noRightEdge,
    };
  }
  return null;
}

function splitTouchingRole(nama: string): { nama: string; peran: string } {
  for (const role of KNOWN_ROLES) {
    const escaped = role.replace(/\s+/g, '\\s+');
    const regex = new RegExp(`^(.*?)(?:\\s+|(?<=[A-Za-zÀ-ÿ.,]))(${escaped})$`, 'i');
    const m = nama.match(regex);
    if (m && m[1].trim().length >= 3) {
      return { nama: m[1].trim(), peran: role };
    }
  }
  return { nama, peran: '' };
}

function joinPerihalLines(lines: string[]): string {
  if (lines.length === 0) return '';
  let result = lines[0];
  for (let i = 1; i < lines.length; i += 1) {
    const prev = lines[i - 1];
    const cur = lines[i];
    const isListItem = /^(?:\d+[.)]|[a-z][.)]|[-•–—*])\s+/i.test(cur);
    const prevEndsListIntro = /[:;]$/.test(prev);
    if (isListItem || prevEndsListIntro) {
      result += `\n${cur}`;
    } else {
      result += ` ${cur}`;
    }
  }
  return result.trim();
}

function collectMatchedItems(line: VisualLine, matchIndex: number, matchLength: number): NormalizedItem[] {
  const { ranges } = joinItemsWithRanges(line.items);
  const matchEnd = matchIndex + matchLength;
  const matched: NormalizedItem[] = [];
  for (const r of ranges) {
    if (r.end > matchIndex && r.start < matchEnd) {
      matched.push(r.item);
    }
  }
  // Sertakan juga label "Waktu" / ":" di sebelah kiri match pada baris yang sama jika ada
  for (const r of ranges) {
    if (r.end <= matchIndex + 1 && /^(?:waktu\s*:?|:)$/i.test(r.item.str.trim())) {
      matched.push(r.item);
    }
  }
  return matched;
}

/**
 * Parser surat tugas murni berbasis koordinat (x, y) — sesuai PRD §5 & F3.
 * Mendukung header kolom rata tengah (FPDF 1.7), token TJ gabungan, multi-halaman,
 * variasi penulisan periode Waktu, dan opsi toleransi OCR.
 */
export function parseSuratItems(
  rawItems: PdfTextItem[],
  options?: ParseSuratOptions
): ParsedSurat {
  const yTolerance = options?.yTolerance ?? DEFAULT_Y_TOLERANCE;
  const isOcr = Boolean(options?.isOcr);

  const items: NormalizedItem[] = rawItems
    .filter((it) => it && typeof it.str === 'string' && it.str.trim().length > 0)
    .map((it) => {
      const page = it.page && it.page > 0 ? it.page : 1;
      return {
        str: it.str,
        x: it.x,
        y: it.y - (page - 1) * PAGE_Y_OFFSET,
        width: it.width ?? 0,
        height: it.height ?? 8,
        page,
      };
    });

  if (items.length === 0) {
    return {
      nomor_surat: '',
      tahun: null,
      tanggal_terbit: '',
      perihal: '',
      tanggal_mulai: '',
      tanggal_selesai: '',
      satuan_hari: 'kerja',
      jumlah_hari: null,
      personil: [],
      peringatan: [
        {
          code: 'EMPTY_PDF_TEXT',
          level: 'error',
          message: 'PDF tidak memiliki teks. Silakan input manual.',
        },
      ],
      rawTextEmpty: true,
    };
  }

  const lines = groupIntoLines(items, yTolerance);
  const fullText = lines.map((l) => l.text).join('\n');
  const warnings: ParseWarning[] = [];

  // 1. Nomor Surat & Tahun
  let nomorRaw = '';
  let tahun: number | null = null;

  const nomorRegex = /No\.?\s*Surat\s*:\s*(.+?)(?:\s+Tahun\s*:|$)/i;
  const nomorFallbackRegex = /Nomor(?:\s+Surat)?\s*:\s*(.+?)(?:\s+Tahun\s*:|$)/i;
  const tahunRegex = /Tahun\s*:\s*(\d{4})/i;

  for (const line of lines) {
    if (!nomorRaw) {
      const nm = line.text.match(nomorRegex) || line.text.match(nomorFallbackRegex);
      if (nm?.[1]) nomorRaw = nm[1].trim();
    }
    if (tahun === null) {
      const tm = line.text.match(tahunRegex);
      if (tm?.[1]) tahun = Number(tm[1]);
    }
  }

  if (!nomorRaw) {
    const nmFallback =
      fullText.match(/No\.?\s*Surat\s*:\s*([^\n]+?)(?:\s+Tahun\s*:|\n|$)/i) ||
      fullText.match(/Nomor(?:\s+Surat)?\s*:\s*([^\n]+?)(?:\s+Tahun\s*:|\n|$)/i);
    if (nmFallback?.[1]) nomorRaw = nmFallback[1].trim();
  }
  if (tahun === null) {
    const tmFallback = fullText.match(tahunRegex);
    if (tmFallback?.[1]) tahun = Number(tmFallback[1]);
  }

  const nomor_surat = nomorRaw ? normalizeNomorSurat(nomorRaw) : '';

  // 2. Waktu (fleksibel: lengkap, bulan/tahun sama, 1 hari, s.d./s/d, satuan opsional)
  let waktuY: number | null = null;
  let waktuValueX: number | null = null;
  const waktuMatchedItems = new Set<NormalizedItem>();
  let jumlah_hari: number | null = null;
  let satuan_hari: SatuanHari = 'kerja';
  let tanggal_mulai = '';
  let tanggal_selesai = '';

  const applyWaktuResult = (wm: WaktuParseResult) => {
    jumlah_hari = wm.jumlah_hari;
    satuan_hari = wm.satuan_hari;
    tanggal_mulai = wm.tanggal_mulai;
    tanggal_selesai = wm.tanggal_selesai;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const wm = parseWaktuMatch(line.text, isOcr, true);
    if (wm) {
      waktuY = line.y;
      applyWaktuResult(wm);
      for (const mi of collectMatchedItems(line, wm.matchIndex, wm.matchLength)) {
        waktuMatchedItems.add(mi);
      }

      // Hanya set waktuValueX jika token nilai merupakan item terpisah (BUKAN item gabungan "Waktu : 8 hari...")
      const valToken = line.items.find((it) => {
        const s = it.str.trim();
        if (/^waktu\b/i.test(s)) return false;
        return (
          s === wm.valueStartToken ||
          new RegExp(`^${wm.valueStartToken}\\s*hari\\b`, 'i').test(s) ||
          new RegExp(`^${wm.valueStartToken}\\b`).test(s)
        );
      });
      if (valToken) {
        waktuValueX = valToken.x;
      } else {
        const colonIdx = line.items.findIndex((it) => it.str.trim() === ':' || /:\s*$/.test(it.str.trim()) && !/^waktu\b.*hari/i.test(it.str.trim()));
        if (colonIdx >= 0 && line.items[colonIdx + 1]) {
          waktuValueX = line.items[colonIdx + 1].x;
        }
      }
      break;
    }

    // Cadangan jika baris Waktu terbungkus ke 2 baris berurutan pada halaman yang sama
    if (
      i + 1 < lines.length &&
      lines[i + 1].page === line.page &&
      Math.abs(line.y - lines[i + 1].y) <= 20
    ) {
      // Jangan gabungkan baris sebelumnya (mis. Perihal) jika baris berikutnya sudah berdiri sendiri sebagai Waktu
      if (parseWaktuMatch(lines[i + 1].text, isOcr, true)) continue;
      const combined = `${line.text} ${lines[i + 1].text}`;
      const wm2 = parseWaktuMatch(combined, isOcr, true);
      if (wm2) {
        const firstPartLen = line.text.length;
        waktuY = wm2.matchIndex >= firstPartLen ? lines[i + 1].y : line.y;
        applyWaktuResult(wm2);
        if (wm2.matchIndex < firstPartLen) {
          for (const mi of collectMatchedItems(line, wm2.matchIndex, Math.min(wm2.matchLength, firstPartLen - wm2.matchIndex))) {
            waktuMatchedItems.add(mi);
          }
        }
        const secondStart = Math.max(0, wm2.matchIndex - firstPartLen - 1);
        const secondEnd = wm2.matchIndex + wm2.matchLength - firstPartLen - 1;
        if (secondEnd > 0) {
          for (const mi of collectMatchedItems(lines[i + 1], secondStart, secondEnd - secondStart)) {
            waktuMatchedItems.add(mi);
          }
        }
        const valToken = line.items.find((it) => {
          const s = it.str.trim();
          if (/^waktu\b/i.test(s)) return false;
          return (
            s === wm2.valueStartToken ||
            /^\d+\s*hari\b/i.test(s)
          );
        });
        if (valToken) waktuValueX = valToken.x;
        break;
      }
    }
  }

  if (jumlah_hari === null) {
    const wmAll = parseWaktuMatch(fullText.replace(/\n/g, ' '), isOcr, false);
    if (wmAll) {
      applyWaktuResult(wmAll);
    }
  }

  // 3. Anchor footer/blok bawah: Dikeluarkan Di, Pada Tanggal, INSPEKTUR
  const terbitRegex = isOcr
    ? /Pada\s+Tanggal\s*:?\s*([0-9OoIl]{1,2}\s+[A-Za-z]+\s+[0-9OoIl]{4})/i
    : /Pada\s+Tanggal\s*:?\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i;
  let tanggal_terbit = '';
  let terbitY: number | null = null;
  let dikeluarkanY: number | null = null;
  let inspekturY: number | null = null;

  const searchLinesTerbit = waktuY !== null ? lines.filter((l) => l.y < waktuY! - 1.5) : lines;
  for (const line of searchLinesTerbit) {
    if (dikeluarkanY === null && /^dikeluarkan\s+di\b/i.test(line.text.trim())) {
      dikeluarkanY = line.y;
    }
    if (inspekturY === null && /^inspektur\b/i.test(line.text.trim())) {
      inspekturY = line.y;
    }
    if (!tanggal_terbit) {
      if (line.items.some((it) => waktuMatchedItems.has(it))) continue;
      if (/\bhari(?:\s+(?:kerja|kalender))?\s+(?:pada\s+)?tanggal\b/i.test(line.text)) continue;
      const tm = line.text.match(terbitRegex);
      if (tm?.[1]) {
        const parsed = parseIndoDateFlexible(tm[1], isOcr);
        if (parsed) {
          tanggal_terbit = parsed;
          terbitY = line.y;
        }
      }
    }
  }
  if (!tanggal_terbit) {
    const terbitStrictFallback = isOcr
      ? /Pada\s+Tanggal\s*:\s*([0-9OoIl]{1,2}\s+[A-Za-z]+\s+[0-9OoIl]{4})/i
      : /Pada\s+Tanggal\s*:\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i;
    const tmFallback = fullText.match(terbitStrictFallback);
    if (tmFallback?.[1]) {
      tanggal_terbit = parseIndoDateFlexible(tmFallback[1], isOcr) ?? '';
    }
  }

  // 4. Anchor "Untuk Melaksanakan" (dipakai untuk batas bawah tabel & batas kolom nilai Perihal)
  let untukY: number | null = null;
  let untukLabelEndX: number | null = null;
  let untukValueX: number | null = null;

  for (const line of lines) {
    if (/untuk\s+melaksanakan/i.test(line.text)) {
      const labelItem = line.items.find((it) => /^untuk\b/i.test(it.str.trim()));
      if (labelItem && labelItem.x < 220) {
        untukY = line.y;
        untukLabelEndX = labelItem.x + estimateWidth(labelItem);
        const nearbyForVal = items.filter(
          (it) =>
            it.page === line.page &&
            Math.abs(it.y - line.y) <= 6 &&
            it.x >= untukLabelEndX! - 4 &&
            !/^untuk\s+melaksanakan/i.test(it.str.trim()) &&
            it.str.trim() !== ':'
        );
        if (nearbyForVal.length > 0) {
          untukValueX = Math.min(...nearbyForVal.map((it) => it.x));
        }
        break;
      }
    }
  }

  // Batas bawah sementara sebelum header tabel ditemukan
  const prelimCandidates = [untukY, waktuY, dikeluarkanY, terbitY, inspekturY].filter(
    (v): v is number => v !== null
  );
  const prelimLowerLimitY =
    prelimCandidates.length > 0 ? Math.max(...prelimCandidates) + 4 : -Infinity;

  // 5. Header tabel & batas kolom x (data-anchored)
  const bounds = findColumnBounds(lines, items, prelimLowerLimitY, isOcr);
  let tableEndY: number | null = null;
  const personil: ParsedPersonil[] = [];

  if (!bounds) {
    warnings.push({
      code: 'TABLE_HEADER_NOT_FOUND',
      level: 'warning',
      field: 'personil',
      message:
        'Header tabel (No, Nama, Jabatan, Jumlah hari) tidak ditemukan. Harap periksa daftar personil secara manual.',
    });
  } else {
    const lowerCandidates: number[] = [];
    if (untukY !== null && untukY < bounds.headerY) lowerCandidates.push(untukY + 4);
    if (waktuY !== null && waktuY < bounds.headerY) lowerCandidates.push(waktuY + 4);
    if (dikeluarkanY !== null && dikeluarkanY < bounds.headerY) lowerCandidates.push(dikeluarkanY + 4);
    if (terbitY !== null && terbitY < bounds.headerY) lowerCandidates.push(terbitY + 4);
    if (inspekturY !== null && inspekturY < bounds.headerY) lowerCandidates.push(inspekturY + 4);
    const tableLowerLimitY = lowerCandidates.length > 0 ? Math.max(...lowerCandidates) : -Infinity;

    const tableRegionLines = lines.filter(
      (l) =>
        l.y < bounds.headerY - 4 &&
        l.y > tableLowerLimitY &&
        !isRepeatedTableHeaderLine(l) &&
        !isPageNoiseLine(l.text)
    );

    const rowStarts: { urutan: number; y: number; page: number }[] = [];
    for (const line of tableRegionLines) {
      const colNamaCheck = joinItems(
        line.items.filter((it) => it.x >= bounds.colNamaX && it.x < bounds.colJabatanX)
      );
      if (tableLowerLimitY === -Infinity && isStopMarker(line.text)) break;
      if (/^inspektur\b/i.test(colNamaCheck)) break;

      const leftItems = line.items.filter((it) => it.x < bounds.colJabatanX);
      if (leftItems.length === 0) continue;

      const noItems = leftItems.filter((it) => it.x < bounds.colNamaX);
      const namaItems = leftItems.filter((it) => it.x >= bounds.colNamaX);
      const noText = joinItems(noItems).trim();

      let matchedUrutan: number | null = null;
      const separateNoRegex = isOcr ? /^(\d+)\.?$/ : /^(\d+)\.$/;
      const mSep = noText.match(separateNoRegex);
      if (mSep && namaItems.length > 0) {
        matchedUrutan = Number(mSep[1]);
      } else if (leftItems[0].x < bounds.colNamaX) {
        // Kasus TJ gabungan: "1. Enik Ruswati..."
        const leftText = joinItems(leftItems).trim();
        const mergedRegex = isOcr ? /^(\d+)\.?\s+([A-Za-zÀ-ÿ].+)$/ : /^(\d+)\.\s+(.+)$/;
        const mMerged = leftText.match(mergedRegex);
        if (mMerged) {
          matchedUrutan = Number(mMerged[1]);
        }
      }

      if (matchedUrutan === null) continue;

      // Pastikan baris ini benar-benar baris personil (bukan daftar bernomor perihal)
      const hasJabatanOrHari = line.items.some((it) => it.x >= bounds.colJabatanX);
      const hasNearbyNipOrRole = tableRegionLines.some(
        (other) =>
          other.page === line.page &&
          other.y <= line.y &&
          line.y - other.y <= 16 &&
          (other.items.some(
            (it) => it.x >= bounds.colNamaX - 8 && it.x < bounds.colJabatanX && /^NIP\b/i.test(it.str.trim())
          ) ||
            other.items.some((it) => it.x >= bounds.colJabatanX))
      );

      if (hasJabatanOrHari || hasNearbyNipOrRole) {
        rowStarts.push({ urutan: matchedUrutan, y: line.y, page: line.page });
      }
    }

    rowStarts.sort((a, b) => b.y - a.y);

    const valueColThreshold =
      waktuValueX !== null
        ? waktuValueX - 10
        : untukValueX !== null
        ? untukValueX - 10
        : bounds.colNamaX;

    const nipRegex = isOcr
      ? /NIP\s*[,.:;]?\s*([0-9OoIl\s]{16,26}[0-9OoIl])/i
      : /NIP\s*[,.:;]?\s*(\d[\d\s]{16,24}\d)/i;

    for (let i = 0; i < rowStarts.length; i += 1) {
      const start = rowStarts[i];
      const next = rowStarts[i + 1];
      const samePageNext = next && next.page === start.page;
      const upperY = start.y + yTolerance;
      const bottomY = samePageNext
        ? next.y + yTolerance
        : Math.max(tableLowerLimitY, start.y - 52);

      // Filter per halaman agar footer halaman 1 & header halaman 2 tidak bocor antar halaman
      const rawBandItems = items.filter(
        (it) => it.page === start.page && it.y <= upperY && it.y > bottomY
      );
      const bandLines = groupIntoLines(rawBandItems, yTolerance).filter(
        (bl) => !isRepeatedTableHeaderLine(bl)
      );

      let effectiveBandLines = bandLines;
      if (!samePageNext) {
        effectiveBandLines = [];
        let seenNipOrNameLine = false;
        let lastRowEndY: number | null = null;
        for (let blIdx = 0; blIdx < bandLines.length; blIdx += 1) {
          const bl = bandLines[blIdx];
          const textAll = bl.text;
          const namaColText = joinItems(
            bl.items.filter((it) => it.x >= bounds.colNamaX - 8 && it.x < bounds.colJabatanX)
          );
          const leftLabelText = joinItems(bl.items.filter((it) => it.x < valueColThreshold));

          if (
            blIdx > 0 &&
            (isStopMarker(textAll) ||
              isStopMarker(leftLabelText) ||
              isPageNoiseLine(textAll) ||
              (seenNipOrNameLine &&
                !/^nip\b/i.test(namaColText) &&
                !/^[A-Za-zÀ-ÿ.'\s,-]+$/.test(namaColText)))
          ) {
            break;
          }

          effectiveBandLines.push(bl);
          lastRowEndY = bl.y - yTolerance;
          if (/^nip\b/i.test(namaColText) || /\bnip\s*[,.:;]?\s*[0-9OoIl]/i.test(namaColText)) {
            break;
          }
          seenNipOrNameLine = true;
        }
        if (!next && lastRowEndY !== null) {
          tableEndY = lastRowEndY;
        }
      }

      // Pisahkan isi kolom dalam band personil
      const namaLines: string[] = [];
      let nipDigits = '';
      const peranParts: string[] = [];
      let hariPersonil: number | null = null;

      for (let blIdx = 0; blIdx < effectiveBandLines.length; blIdx += 1) {
        const bl = effectiveBandLines[blIdx];
        let namaStr = '';

        if (blIdx === 0) {
          const leftItems = bl.items.filter((it) => it.x < bounds.colJabatanX);
          const noItems = leftItems.filter((it) => it.x < bounds.colNamaX);
          const namaItems = leftItems.filter((it) => it.x >= bounds.colNamaX);
          const noText = joinItems(noItems).trim();
          const separateNoRegex = isOcr ? /^\d+\.?$/ : /^\d+\.$/;
          if (separateNoRegex.test(noText) && namaItems.length > 0) {
            namaStr = joinItems(namaItems);
          } else {
            namaStr = joinItems(leftItems).replace(/^\d+\.?\s+/, '').trim();
          }
        } else {
          const namaItems = bl.items.filter(
            (it) => it.x >= bounds.colNamaX - 8 && it.x < bounds.colJabatanX
          );
          namaStr = joinItems(namaItems);
        }

        if (namaStr) {
          const nipMatch = namaStr.match(nipRegex);
          if (nipMatch?.[1]) {
            const normalizedDigits = normalizeOcrDigits(nipMatch[1], isOcr).replace(/\D/g, '');
            if (normalizedDigits.length === 18) {
              nipDigits = normalizedDigits;
            }
            const beforeNip = namaStr.slice(0, nipMatch.index).trim();
            if (beforeNip) namaLines.push(beforeNip);
          } else if (!/^NIP\b/i.test(namaStr)) {
            namaLines.push(namaStr);
          }
        }

        const jabItems = bl.items.filter(
          (it) => it.x >= bounds.colJabatanX && it.x < bounds.colJumlahX
        );
        const jabStr = joinItems(jabItems);
        if (jabStr) peranParts.push(jabStr);

        const jmlItems = bl.items.filter((it) => it.x >= bounds.colJumlahX);
        const jmlStr = joinItems(jmlItems);
        if (jmlStr && hariPersonil === null) {
          const hm = jmlStr.match(/(\d+)\s*hari/i) || jmlStr.match(/^(\d+)$/);
          if (hm?.[1]) hariPersonil = Number(hm[1]);
        }
      }

      let nama_snapshot = namaLines.join(' ').replace(/\s+/g, ' ').trim();
      let peranRaw = peranParts.join(' ').trim();

      // Pemulihan jika nama panjang menempel dengan peran tim (terutama hasil OCR)
      if (!peranRaw && nama_snapshot) {
        const split = splitTouchingRole(nama_snapshot);
        if (split.peran) {
          nama_snapshot = split.nama;
          peranRaw = split.peran;
        }
      }

      const peran = normalizePeran(peranRaw);
      const needsManualNik = nipDigits.length !== 18;

      personil.push({
        urutan: start.urutan,
        id_pegawai: needsManualNik ? '' : nipDigits,
        jenis_id: needsManualNik ? '' : 'NIP',
        nama_snapshot,
        peran,
        jumlah_hari: hariPersonil ?? jumlah_hari ?? 0,
        needsManualNik,
      });
    }

    if (tableEndY === null && rowStarts.length > 0) {
      tableEndY = rowStarts[rowStarts.length - 1].y - 16;
    }
  }

  // 6. Perihal: diekstrak independen dari waktuY (tidak gagal jika Waktu tak terbaca)
  let perihal = '';
  const perihalUpperY =
    tableEndY !== null
      ? tableEndY
      : untukY !== null
      ? untukY + 6
      : bounds
      ? bounds.headerY - 20
      : Infinity;
  const footerFallbackY = Math.max(dikeluarkanY ?? -Infinity, terbitY ?? -Infinity, inspekturY ?? -Infinity);
  const perihalLowerY =
    waktuY !== null ? waktuY + 1.5 : footerFallbackY > -Infinity ? footerFallbackY + 4 : -Infinity;

  if (perihalUpperY > perihalLowerY) {
    const valueColX =
      waktuValueX !== null && untukValueX !== null
        ? Math.min(waktuValueX, untukValueX) - 10
        : untukValueX !== null
        ? untukValueX - 10
        : waktuValueX !== null
        ? waktuValueX - 10
        : untukLabelEndX !== null
        ? untukLabelEndX - 2
        : 120;

    const perihalItems = items.filter(
      (it) =>
        it.y < perihalUpperY &&
        it.y > perihalLowerY &&
        it.x >= valueColX &&
        !waktuMatchedItems.has(it)
    );
    const perihalLines = groupIntoLines(perihalItems, yTolerance);
    const cleanedLines = perihalLines
      .filter((l) => {
        const t = l.text.trim();
        if (!t) return false;
        if (isPageNoiseLine(t) || isRepeatedTableHeaderLine(l)) return false;
        if (/^(?:waktu\s*:|dikeluarkan\s+di|pada\s+tanggal|inspektur)\b/i.test(t)) return false;
        if (parseWaktuMatch(t, isOcr, true)) return false;
        return true;
      })
      .map((l) => l.text.replace(/^(?:untuk\s+melaksanakan\s*:?|:\s*)/i, '').trim())
      .filter((txt) => txt.length > 0);
    perihal = joinPerihalLines(cleanedLines);
  }

  // 7. Pemeriksaan konsistensi (PRD F3 langkah 7)
  if (!nomor_surat) {
    warnings.push({
      code: 'MISSING_NOMOR',
      level: 'warning',
      field: 'nomor_surat',
      message: 'Nomor surat tidak terdeteksi. Silakan lengkapi manual.',
    });
  }
  if (!tanggal_terbit || !isValidIsoDate(tanggal_terbit)) {
    warnings.push({
      code: 'MISSING_TANGGAL_TERBIT',
      level: 'warning',
      field: 'tanggal_terbit',
      message: 'Tanggal terbit tidak terdeteksi. Silakan lengkapi manual.',
    });
  }
  if (!perihal) {
    warnings.push({
      code: 'MISSING_PERIHAL',
      level: 'warning',
      field: 'perihal',
      message: 'Perihal penugasan tidak terdeteksi. Silakan lengkapi manual.',
    });
  }
  if (!tanggal_mulai || !tanggal_selesai) {
    warnings.push({
      code: 'MISSING_WAKTU',
      level: 'warning',
      field: 'tanggal_mulai',
      message: 'Periode waktu penugasan tidak terdeteksi dengan lengkap.',
    });
  }

  if (personil.length === 0) {
    warnings.push({
      code: 'MISSING_PERSONIL',
      level: 'warning',
      field: 'personil',
      message: 'Tidak ada baris personil yang berhasil diekstrak dari tabel.',
    });
  } else {
    const maxUrutan = Math.max(...personil.map((p) => p.urutan));
    const urutanSet = new Set(personil.map((p) => p.urutan));
    if (personil.length !== maxUrutan || urutanSet.size !== maxUrutan) {
      const missing: number[] = [];
      for (let n = 1; n <= maxUrutan; n += 1) {
        if (!urutanSet.has(n)) missing.push(n);
      }
      warnings.push({
        code: 'PERSONIL_SEQUENCE_GAP',
        level: 'warning',
        field: 'personil',
        message: `Jumlah personil (${personil.length}) tidak sesuai nomor urut terbesar (${maxUrutan})${
          missing.length ? `. Nomor terlewat: ${missing.join(', ')}` : ''
        }.`,
      });
    }

    const noNip = personil.filter((p) => p.needsManualNik);
    if (noNip.length > 0) {
      warnings.push({
        code: 'MISSING_NIP_MANUAL_NIK',
        level: 'warning',
        field: 'personil',
        message: `${noNip.length} personil tidak memiliki NIP 18 digit (${noNip
          .map((p) => `#${p.urutan} ${p.nama_snapshot}`)
          .join(', ')}). Isi NIK manual sebelum menyimpan.`,
      });
    }
  }

  if (tanggal_mulai && tanggal_selesai && jumlah_hari !== null) {
    const check = cekKonsistensiJumlahHari(tanggal_mulai, tanggal_selesai, satuan_hari, jumlah_hari);
    if (!check.sesuai) {
      warnings.push({
        code: 'JUMLAH_HARI_MISMATCH',
        level: 'warning',
        field: 'jumlah_hari',
        message: `Jumlah hari tertulis (${jumlah_hari} hari ${satuan_hari}) berbeda dengan hitungan hari aktif (${check.hitungan} hari).`,
      });
    }
  }

  const tahunNomorMatch = nomor_surat.match(/-(\d{4})\//);
  const tahunNomor = tahunNomorMatch ? Number(tahunNomorMatch[1]) : null;
  const tahunTerbit = tanggal_terbit ? Number(tanggal_terbit.slice(0, 4)) : null;
  if (tahun !== null) {
    if (tahunNomor !== null && tahun !== tahunNomor) {
      warnings.push({
        code: 'TAHUN_NOMOR_MISMATCH',
        level: 'warning',
        field: 'tahun',
        message: `Tahun pada surat (${tahun}) berbeda dengan tahun pada nomor surat (${tahunNomor}).`,
      });
    }
    if (tahunTerbit !== null && tahun !== tahunTerbit) {
      warnings.push({
        code: 'TAHUN_TERBIT_MISMATCH',
        level: 'warning',
        field: 'tanggal_terbit',
        message: `Tahun pada surat (${tahun}) berbeda dengan tahun tanggal terbit (${tahunTerbit}).`,
      });
    }
  }

  if (tanggal_terbit && tanggal_mulai && tanggal_terbit > tanggal_mulai) {
    warnings.push({
      code: 'TERBIT_AFTER_MULAI',
      level: 'info',
      field: 'tanggal_terbit',
      message: `Tanggal terbit (${formatTanggalPendek(tanggal_terbit)}) lebih akhir dari tanggal mulai penugasan (${formatTanggalPendek(tanggal_mulai)}).`,
    });
  }

  return {
    nomor_surat,
    tahun: tahun ?? tahunNomor ?? tahunTerbit,
    tanggal_terbit,
    perihal,
    tanggal_mulai,
    tanggal_selesai,
    satuan_hari,
    jumlah_hari,
    personil,
    peringatan: warnings,
    rawTextEmpty: false,
  };
}
