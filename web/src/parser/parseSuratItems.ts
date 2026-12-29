import { cekKonsistensiJumlahHari } from '../domain/hariAktif';
import { normalizeNomorSurat, normalizePeran } from '../domain/normalize';
import { isValidIsoDate, parseTanggalIndonesia } from '../domain/tanggal';
import type { SatuanHari } from '../types/models';
import type { ParsedPersonil, ParsedSurat, ParseWarning, PdfTextItem } from './types';

interface NormalizedItem {
  str: string;
  x: number;
  y: number;
  width: number;
  page: number;
}

interface VisualLine {
  y: number;
  items: NormalizedItem[];
  text: string;
}

const Y_TOLERANCE = 3.0;
const PAGE_Y_OFFSET = 10_000;

function joinItems(items: NormalizedItem[]): string {
  if (items.length === 0) return '';
  const sorted = [...items].sort((a, b) => a.x - b.x);
  let out = sorted[0].str;
  let prevEnd = sorted[0].x + Math.max(0, sorted[0].width);

  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    const gap = cur.x - prevEnd;
    if (gap > 1.5 && !out.endsWith(' ') && !cur.str.startsWith(' ')) {
      out += ' ';
    }
    out += cur.str;
    prevEnd = Math.max(prevEnd, cur.x + Math.max(0, cur.width));
  }

  return out.replace(/\s+/g, ' ').trim();
}

function groupIntoLines(items: NormalizedItem[]): VisualLine[] {
  // Urutkan dari atas ke bawah (y menurun), lalu kiri ke kanan (x menaik)
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const clusters: { ySum: number; count: number; yRef: number; items: NormalizedItem[] }[] = [];

  for (const item of sorted) {
    let target = clusters.find((c) => Math.abs(c.yRef - item.y) <= Y_TOLERANCE);
    if (!target) {
      target = { ySum: 0, count: 0, yRef: item.y, items: [] };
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
        items: lineItems,
        text: joinItems(lineItems),
      };
    })
    .filter((l) => l.text.length > 0)
    .sort((a, b) => b.y - a.y);
}

function findColumnBounds(lines: VisualLine[]): {
  headerY: number;
  colNoX: number;
  colNamaX: number;
  colJabatanX: number;
  colJumlahX: number;
} | null {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lower = line.text.toLowerCase();
    if (!lower.includes('nama') || !lower.includes('jabatan')) continue;

    // Kumpulkan item pada baris header (serta baris ±14 pt jika "Jumlah hari" terbungkus dua baris)
    const nearbyItems: NormalizedItem[] = [];
    for (const candidate of lines) {
      if (Math.abs(candidate.y - line.y) <= 14) {
        nearbyItems.push(...candidate.items);
      }
    }

    const noItem = nearbyItems.find((it) => /^no\.?$/i.test(it.str.trim()));
    const namaItem = nearbyItems.find((it) => /^nama/i.test(it.str.trim()));
    const jabatanItem = nearbyItems.find((it) => /^jabatan/i.test(it.str.trim()));
    const jumlahItem = nearbyItems.find((it) => /^jumlah/i.test(it.str.trim()));

    if (namaItem && jabatanItem && jumlahItem) {
      const headerY = Math.min(line.y, namaItem.y);
      return {
        headerY,
        colNoX: noItem ? noItem.x - 8 : 0,
        colNamaX: namaItem.x - 6,
        colJabatanX: jabatanItem.x - 6,
        colJumlahX: jumlahItem.x - 6,
      };
    }
  }
  return null;
}

function isStopMarker(text: string): boolean {
  const lower = text.trim().toLowerCase();
  return (
    /^untuk\b/.test(lower) ||
    /^melaksanakan\b/.test(lower) ||
    /^waktu\b/.test(lower) ||
    /^pada\s+tanggal\b/.test(lower) ||
    /^pemeriksa\s+inspektorat\b/.test(lower) ||
    /^dikeluarkan\s+di\b/.test(lower)
  );
}

/**
 * Parser surat tugas murni berbasis koordinat (x, y) — sesuai PRD §5 & F3.
 * Tidak bergantung pada urutan array item teks di dalam PDF.
 */
export function parseSuratItems(rawItems: PdfTextItem[]): ParsedSurat {
  const items: NormalizedItem[] = rawItems
    .filter((it) => it && typeof it.str === 'string' && it.str.trim().length > 0)
    .map((it) => {
      const page = it.page && it.page > 0 ? it.page : 1;
      return {
        str: it.str,
        x: it.x,
        y: it.y - (page - 1) * PAGE_Y_OFFSET,
        width: it.width ?? 0,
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

  const lines = groupIntoLines(items);
  const fullText = lines.map((l) => l.text).join('\n');
  const warnings: ParseWarning[] = [];

  // 1. Nomor Surat & Tahun
  let nomorRaw = '';
  let tahun: number | null = null;

  const nomorRegex = /No\.?\s*Surat\s*:\s*(.+?)(?:\s+Tahun\s*:|$)/i;
  const tahunRegex = /Tahun\s*:\s*(\d{4})/i;

  for (const line of lines) {
    if (!nomorRaw) {
      const nm = line.text.match(nomorRegex);
      if (nm?.[1]) nomorRaw = nm[1].trim();
    }
    if (tahun === null) {
      const tm = line.text.match(tahunRegex);
      if (tm?.[1]) tahun = Number(tm[1]);
    }
  }

  if (!nomorRaw) {
    const nmFallback = fullText.match(/No\.?\s*Surat\s*:\s*([^\n]+?)(?:\s+Tahun\s*:|\n|$)/i);
    if (nmFallback?.[1]) nomorRaw = nmFallback[1].trim();
  }
  if (tahun === null) {
    const tmFallback = fullText.match(tahunRegex);
    if (tmFallback?.[1]) tahun = Number(tmFallback[1]);
  }

  const nomor_surat = nomorRaw ? normalizeNomorSurat(nomorRaw) : '';

  // 2. Waktu (tanggal mulai, selesai, satuan hari, jumlah hari)
  const waktuRegex =
    /(\d+)\s*hari\s+(kerja|kalender)\s+pada\s+tanggal\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})\s*[-–—]\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i;

  let waktuY: number | null = null;
  let waktuValueX: number | null = null;
  let jumlah_hari: number | null = null;
  let satuan_hari: SatuanHari = 'kerja';
  let tanggal_mulai = '';
  let tanggal_selesai = '';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const wm = line.text.match(waktuRegex);
    if (wm) {
      waktuY = line.y;
      jumlah_hari = Number(wm[1]);
      satuan_hari = wm[2].toLowerCase() === 'kalender' ? 'kalender' : 'kerja';
      tanggal_mulai = parseTanggalIndonesia(wm[3]) ?? '';
      tanggal_selesai = parseTanggalIndonesia(wm[4]) ?? '';

      // Cari koordinat x awal teks nilai Waktu (mis. "12 hari kerja..." atau token setelah ":")
      const valToken = line.items.find((it) => {
        const s = it.str.trim();
        return s === wm[1] || /^\d+\s*hari/i.test(s);
      });
      if (valToken) {
        waktuValueX = valToken.x;
      } else {
        const colonIdx = line.items.findIndex((it) => it.str.includes(':'));
        if (colonIdx >= 0 && line.items[colonIdx + 1]) {
          waktuValueX = line.items[colonIdx + 1].x;
        }
      }
      break;
    }

    // Cadangan jika baris Waktu terbungkus ke 2 baris berurutan
    if (i + 1 < lines.length && Math.abs(line.y - lines[i + 1].y) <= 20) {
      const combined = `${line.text} ${lines[i + 1].text}`;
      const wm2 = combined.match(waktuRegex);
      if (wm2) {
        waktuY = line.y;
        jumlah_hari = Number(wm2[1]);
        satuan_hari = wm2[2].toLowerCase() === 'kalender' ? 'kalender' : 'kerja';
        tanggal_mulai = parseTanggalIndonesia(wm2[3]) ?? '';
        tanggal_selesai = parseTanggalIndonesia(wm2[4]) ?? '';
        const valToken = line.items.find((it) => /^\d+\s*hari/i.test(it.str.trim()) || it.str.trim() === wm2[1]);
        if (valToken) waktuValueX = valToken.x;
        break;
      }
    }
  }

  if (jumlah_hari === null) {
    const wmAll = fullText.replace(/\n/g, ' ').match(waktuRegex);
    if (wmAll) {
      jumlah_hari = Number(wmAll[1]);
      satuan_hari = wmAll[2].toLowerCase() === 'kalender' ? 'kalender' : 'kerja';
      tanggal_mulai = parseTanggalIndonesia(wmAll[3]) ?? '';
      tanggal_selesai = parseTanggalIndonesia(wmAll[4]) ?? '';
    }
  }

  // 3. Tanggal terbit ("Pada Tanggal : ...") — cari di bawah waktuY jika ditemukan
  const terbitRegex = /Pada\s+Tanggal\s*:\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i;
  let tanggal_terbit = '';
  const searchLinesTerbit = waktuY !== null ? lines.filter((l) => l.y <= waktuY!) : lines;
  for (const line of searchLinesTerbit) {
    const tm = line.text.match(terbitRegex);
    if (tm?.[1]) {
      tanggal_terbit = parseTanggalIndonesia(tm[1]) ?? '';
      if (tanggal_terbit) break;
    }
  }
  if (!tanggal_terbit) {
    const tmFallback = fullText.match(terbitRegex);
    if (tmFallback?.[1]) tanggal_terbit = parseTanggalIndonesia(tmFallback[1]) ?? '';
  }

  // 4. Header tabel & batas kolom x
  const bounds = findColumnBounds(lines);
  let tableEndY: number | null = null;
  const personil: ParsedPersonil[] = [];

  if (!bounds) {
    warnings.push({
      code: 'TABLE_HEADER_NOT_FOUND',
      level: 'warning',
      field: 'personil',
      message: 'Header tabel (No, Nama, Jabatan, Jumlah hari) tidak ditemukan. Harap periksa daftar personil secara manual.',
    });
  } else {
    const lowerLimitY = waktuY !== null ? waktuY + 4 : -Infinity;
    const tableRegionLines = lines.filter((l) => l.y < bounds.headerY - 4 && l.y > lowerLimitY);

    // Cari baris awal setiap personil berdasarkan angka urut ^\d+\.$ di kolom No
    const rowStarts: { urutan: number; y: number }[] = [];
    for (const line of tableRegionLines) {
      // Hentikan pencarian bila mencapai blok penandatangan / footer / perihal
      const colNamaCheck = joinItems(line.items.filter((it) => it.x >= bounds.colNamaX && it.x < bounds.colJabatanX));
      if (waktuY === null && isStopMarker(line.text)) break;
      if (/^inspektur\b/i.test(colNamaCheck)) break;

      const noItems = line.items.filter((it) => it.x < bounds.colNamaX);
      const noText = joinItems(noItems);
      const matchNo = noText.match(/^(\d+)\.?$/);
      if (matchNo && /^\d+\.$/.test(noText.trim())) {
        // Pastikan ada teks di kolom Nama atau Jabatan pada baris yang sama (mencegah salah tangkap daftar bernomor perihal!)
        const namaOnRow = joinItems(line.items.filter((it) => it.x >= bounds.colNamaX && it.x < bounds.colJabatanX));
        const hasJabatanOrHari = line.items.some((it) => it.x >= bounds.colJabatanX);
        if (namaOnRow.length > 0 && hasJabatanOrHari) {
          rowStarts.push({ urutan: Number(matchNo[1]), y: line.y });
        }
      }
    }

    rowStarts.sort((a, b) => b.y - a.y);

    // Nilai batas x kolom nilai untuk memotong teks Perihal di bawah tabel
    const valueColThreshold = waktuValueX !== null ? waktuValueX - 10 : bounds.colNamaX;

    for (let i = 0; i < rowStarts.length; i += 1) {
      const start = rowStarts[i];
      const next = rowStarts[i + 1];
      const upperY = start.y + Y_TOLERANCE;
      let bottomY = next ? next.y + Y_TOLERANCE : lowerLimitY;

      // Untuk baris terakhir, cari akhir tepat pada baris NIP atau sebelum label Perihal/Waktu
      const rawBandItems = items.filter((it) => it.y <= upperY && it.y > bottomY);
      const bandLines = groupIntoLines(rawBandItems);

      let effectiveBandLines = bandLines;
      if (!next) {
        effectiveBandLines = [];
        let seenNipOrNameLine = false;
        for (let blIdx = 0; blIdx < bandLines.length; blIdx += 1) {
          const bl = bandLines[blIdx];
          const textAll = bl.text;
          const namaColText = joinItems(bl.items.filter((it) => it.x >= bounds.colNamaX && it.x < bounds.colJabatanX));
          const leftLabelText = joinItems(bl.items.filter((it) => it.x < valueColThreshold));

          if (
            blIdx > 0 &&
            (isStopMarker(textAll) ||
              isStopMarker(leftLabelText) ||
              (seenNipOrNameLine &&
                !/^nip\s*,/i.test(namaColText) &&
                !/^[A-Za-zÀ-ÿ.'\s,-]+$/.test(namaColText)))
          ) {
            break;
          }

          effectiveBandLines.push(bl);
          if (/nip\s*,/i.test(namaColText)) {
            seenNipOrNameLine = true;
            // Setelah baris NIP baris terakhir, tabel berakhir
            tableEndY = bl.y - Y_TOLERANCE;
            break;
          }
          seenNipOrNameLine = true;
          tableEndY = bl.y - Y_TOLERANCE;
        }
      }

      // Pisahkan isi kolom dalam band personil
      const namaLines: string[] = [];
      let nipDigits = '';
      const peranParts: string[] = [];
      let hariPersonil: number | null = null;

      for (const bl of effectiveBandLines) {
        const namaItems = bl.items.filter((it) => it.x >= bounds.colNamaX && it.x < bounds.colJabatanX);
        const jabItems = bl.items.filter((it) => it.x >= bounds.colJabatanX && it.x < bounds.colJumlahX);
        const jmlItems = bl.items.filter((it) => it.x >= bounds.colJumlahX);

        const namaStr = joinItems(namaItems);
        if (namaStr) {
          // Hanya cocokkan NIP diikuti KOMA ("NIP, 1968...") — abaikan "NIP." penandatangan!
          const nipMatch = namaStr.match(/NIP\s*,\s*(\d[\d\s]{16,22}\d)/i);
          if (nipMatch?.[1]) {
            const cleaned = nipMatch[1].replace(/\D/g, '');
            if (cleaned.length === 18) {
              nipDigits = cleaned;
            }
            const beforeNip = namaStr.slice(0, nipMatch.index).trim();
            if (beforeNip) namaLines.push(beforeNip);
          } else if (!/^NIP\s*\./i.test(namaStr) && !/^NIP\s*,/i.test(namaStr)) {
            namaLines.push(namaStr);
          }
        }

        const jabStr = joinItems(jabItems);
        if (jabStr) peranParts.push(jabStr);

        const jmlStr = joinItems(jmlItems);
        if (jmlStr && hariPersonil === null) {
          const hm = jmlStr.match(/(\d+)\s*hari/i) || jmlStr.match(/^(\d+)$/);
          if (hm?.[1]) hariPersonil = Number(hm[1]);
        }
      }

      const nama_snapshot = namaLines.join(' ').replace(/\s+/g, ' ').trim();
      const peran = normalizePeran(peranParts.join(' '));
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

  // 5. Perihal: baris-baris di kolom nilai antara akhir tabel dan baris Waktu
  let perihal = '';
  if (waktuY !== null) {
    const startY = tableEndY !== null ? tableEndY : bounds ? bounds.headerY - 20 : Infinity;
    const valueColX =
      waktuValueX !== null ? waktuValueX - 10 : bounds ? bounds.colNamaX : 140;

    const perihalItems = items.filter(
      (it) => it.y < startY && it.y > waktuY! + Y_TOLERANCE && it.x >= valueColX
    );
    const perihalLines = groupIntoLines(perihalItems);
    const cleanedLines = perihalLines
      .map((l) => l.text.replace(/^(?:untuk\s+melaksanakan\s*:?|:\s*)/i, '').trim())
      .filter((txt) => txt.length > 0);
    perihal = cleanedLines.join('\n').trim();
  }

  // 6. Pemeriksaan konsistensi (PRD F3 langkah 7)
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
      message: `Tanggal terbit (${tanggal_terbit}) lebih akhir dari tanggal mulai penugasan (${tanggal_mulai}).`,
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
