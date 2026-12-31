import {
  GANTT_COLORS,
  GANTT_LEGEND_ITEMS,
  groupDatesByMonth,
  type EvaluatedSuratPembayaran,
  type GanttCellColor,
} from '../domain/ujiPembayaran';
import { formatRentangTanggal, formatTanggalDmy } from '../domain/tanggal';

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const textEncoder = new TextEncoder();

function strBytes(s: string): Uint8Array {
  return textEncoder.encode(s);
}

/**
 * Minimal pure-TS ZIP archive builder (stored method 0) — zero Node dependencies,
 * safe for browser/Vite/Cloudflare Workers builds.
 */
function buildStoredZip(entries: ZipEntry[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = strBytes(entry.name);
    const data = entry.data;
    const crc = crc32(data);
    const size = data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(localHeader.buffer);
    ldv.setUint32(0, 0x04034b50, true); // Local file header signature
    ldv.setUint16(4, 20, true); // Version needed
    ldv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    ldv.setUint16(8, 0, true); // Compression method 0 (stored)
    ldv.setUint16(10, 0, true); // Mod time
    ldv.setUint16(12, 0x5421, true); // Mod date
    ldv.setUint32(14, crc, true);
    ldv.setUint32(18, size, true);
    ldv.setUint32(22, size, true);
    ldv.setUint16(26, nameBytes.length, true);
    ldv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(centralHeader.buffer);
    cdv.setUint32(0, 0x02014b50, true); // Central dir signature
    cdv.setUint16(4, 20, true); // Version made by
    cdv.setUint16(6, 20, true); // Version needed
    cdv.setUint16(8, 0x0800, true); // UTF-8 flag
    cdv.setUint16(10, 0, true); // Stored
    cdv.setUint16(12, 0, true);
    cdv.setUint16(14, 0x5421, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, size, true);
    cdv.setUint32(24, size, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true); // End of central dir signature
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, entries.length, true);
  edv.setUint16(10, entries.length, true);
  edv.setUint32(12, centralSize, true);
  edv.setUint32(16, offset, true);
  edv.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

function escapeXml(raw: string): string {
  return String(raw)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(idx1Based: number): string {
  let n = idx1Based;
  let res = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    res = String.fromCharCode(65 + rem) + res;
    n = Math.floor((n - 1) / 26);
  }
  return res;
}

function inlineStrCell(ref: string, value: string, styleId: number): string {
  return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function numberCell(ref: string, value: number, styleId: number): string {
  return `<c r="${ref}" s="${styleId}"><v>${Number.isFinite(value) ? value : 0}</v></c>`;
}

function blankCell(ref: string, styleId: number): string {
  return `<c r="${ref}" s="${styleId}"/>`;
}

function richNameCell(ref: string, nama: string, jenisId: string, idPegawai: string, styleId: number): string {
  const safeNama = escapeXml(nama);
  const safeId = escapeXml(`${jenisId}. ${idPegawai}`);
  return (
    `<c r="${ref}" s="${styleId}" t="inlineStr"><is>` +
    `<r><rPr><rFont val="Calibri"/><b/><color rgb="FF0F172A"/><sz val="10"/><u/></rPr><t xml:space="preserve">${safeNama}</t></r>` +
    `<r><rPr><rFont val="Calibri"/><color rgb="FF334155"/><sz val="9.5"/></rPr><t xml:space="preserve">&#10;${safeId}</t></r>` +
    `</is></c>`
  );
}

function styleForColor(color: GanttCellColor): number {
  switch (color) {
    case 'normal_uh':
      return 9;
    case 'tidak_hadir':
      return 10;
    case 'double_penugasan':
      return 11;
    case 'holiday_uh':
      return 12;
    default:
      return 13;
  }
}

function legendSwatchStyle(color: GanttCellColor): number {
  switch (color) {
    case 'normal_uh':
      return 18;
    case 'tidak_hadir':
      return 19;
    case 'double_penugasan':
      return 20;
    default:
      return 21;
  }
}

function statusLabel(status: EvaluatedSuratPembayaran['status']): string {
  if (status === 'dibayar') return 'Sudah Dibayar';
  if (status === 'draft') return 'Draft Uji';
  return 'Belum Diuji';
}

function buildStylesXml(): string {
  // OOXML requires fills[0] = none and fills[1] = gray125 before custom solid fills.
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="6">' +
    '<font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' + // 0: regular
    '<font><b/><sz val="13"/><color rgb="FF0F2942"/><name val="Calibri"/></font>' + // 1: title
    '<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' + // 2: bold dark
    '<font><b/><sz val="10"/><color rgb="FFDC2626"/><name val="Calibri"/></font>' + // 3: bold red date
    '<font><sz val="9.5"/><color rgb="FF475569"/><name val="Calibri"/></font>' + // 4: muted label
    '<font><b/><sz val="9.5"/><color rgb="FF0F2942"/><name val="Calibri"/></font>' + // 5: meta value
    '</fonts>' +
    '<fills count="8">' +
    '<fill><patternFill patternType="none"/></fill>' + // 0
    '<fill><patternFill patternType="gray125"/></fill>' + // 1
    `<fill><patternFill patternType="solid"><fgColor rgb="${GANTT_COLORS.normal_uh.argb}"/><bgColor indexed="64"/></patternFill></fill>` + // 2
    `<fill><patternFill patternType="solid"><fgColor rgb="${GANTT_COLORS.tidak_hadir.argb}"/><bgColor indexed="64"/></patternFill></fill>` + // 3
    `<fill><patternFill patternType="solid"><fgColor rgb="${GANTT_COLORS.double_penugasan.argb}"/><bgColor indexed="64"/></patternFill></fill>` + // 4
    `<fill><patternFill patternType="solid"><fgColor rgb="${GANTT_COLORS.holiday_uh.argb}"/><bgColor indexed="64"/></patternFill></fill>` + // 5
    `<fill><patternFill patternType="solid"><fgColor rgb="${GANTT_COLORS.kosong.argb}"/><bgColor indexed="64"/></patternFill></fill>` + // 6
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>' + // 7: soft gray TOTAL
    '</fills>' +
    '<borders count="2">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' + // 0: none
    '<border>' + // 1: thin dark box
    '<left style="thin"><color rgb="FF1E293B"/></left>' +
    '<right style="thin"><color rgb="FF1E293B"/></right>' +
    '<top style="thin"><color rgb="FF1E293B"/></top>' +
    '<bottom style="thin"><color rgb="FF1E293B"/></bottom>' +
    '<diagonal/>' +
    '</border>' +
    '</borders>' +
    '<cellStyleXfs count="1">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>' +
    '</cellStyleXfs>' +
    '<cellXfs count="22">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' + // 0: default
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' + // 1: title
    '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' + // 2: meta label
    '<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>' + // 3: meta value
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 4: month header
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' + // 5: header dark
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 6: header red
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 7: NO body
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>' + // 8: Nama/NIP body
    '<xf numFmtId="0" fontId="0" fillId="2" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 9: normal_uh
    '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 10: tidak_hadir
    '<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 11: double_penugasan
    '<xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 12: holiday_uh
    '<xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 13: kosong
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 14: Jml UH body
    '<xf numFmtId="0" fontId="2" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' + // 15: TOTAL label
    '<xf numFmtId="0" fontId="2" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 16: TOTAL val
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>' + // 17: legend text
    '<xf numFmtId="0" fontId="0" fillId="2" borderId="1" xfId="0" applyFill="1" applyBorder="1"/>' + // 18: legend normal_uh
    '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1"/>' + // 19: legend tidak_hadir
    '<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1"/>' + // 20: legend double_penugasan
    '<xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1"/>' + // 21: legend holiday_uh
    '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '</styleSheet>'
  );
}

/**
 * Menghasilkan bytes berkas Excel (.xlsx) berisi Gantt Chart berwarna uji pembayaran
 * (header ringkas ST + matriks tanggal kalender + Jml UH + TOTAL + legenda 4 warna).
 */
export function buildGanttXlsxBytes(
  evaluated: EvaluatedSuratPembayaran,
  meta: { tanggalBayar: string; catatan: string }
): Uint8Array {
  const s = evaluated.surat;
  const dates = evaluated.calendarDates;
  const redSet = new Set(evaluated.redDateSet);
  const monthGroups = groupDatesByMonth(dates);
  const totalCols = Math.max(4, 2 + dates.length + 1); // NO + Nama/NIP + dates + Jml UH
  const lastCol = colLetter(totalCols);
  const uhColIdx = 2 + dates.length + 1;
  const uhCol = colLetter(uhColIdx);

  const merges: string[] = [];
  const rows: string[] = [];

  // Title & Metadata (rows 1..7)
  rows.push(`<row r="1" ht="22" customHeight="1">${inlineStrCell('A1', 'KERTAS KERJA UJI PEMBAYARAN (GANTT CHART HARI NETTO)', 1)}</row>`);
  merges.push(`A1:${lastCol}1`);

  rows.push(`<row r="2" ht="16" customHeight="1">${inlineStrCell('A2', 'Inspektorat Daerah Kota Bontang', 2)}</row>`);
  merges.push(`A2:${lastCol}2`);

  const metaPairs: [string, string][] = [
    ['Nomor Surat Tugas', s.nomor_surat],
    ['Periode / Satuan', `${formatRentangTanggal(s.tanggal_mulai, s.tanggal_selesai)} (${s.jumlah_hari} hari ${s.satuan_hari})`],
    ['Perihal', s.perihal.replace(/\n/g, ' ')],
    ['Status & Tgl Bayar', `${statusLabel(evaluated.status)}${meta.tanggalBayar ? ` · Tgl Bayar: ${formatTanggalDmy(meta.tanggalBayar)}` : ''}`],
    ['Catatan / No. SPM', meta.catatan || '-'],
  ];
  const valEndCol = colLetter(Math.max(3, totalCols));
  metaPairs.forEach(([label, val], idx) => {
    const rNum = 4 + idx;
    merges.push(`A${rNum}:B${rNum}`);
    if (totalCols > 3) merges.push(`C${rNum}:${valEndCol}${rNum}`);
    const perihalH = label === 'Perihal' && val.length > 90 ? 30 : 18;
    rows.push(
      `<row r="${rNum}" ht="${perihalH}" customHeight="1">` +
        inlineStrCell(`A${rNum}`, label, 2) +
        inlineStrCell(`C${rNum}`, val, 3) +
        '</row>'
    );
  });

  // Month header row (row 10)
  const monthRow = 10;
  let monthCells = '';
  let cursorCol = 3;
  for (const mg of monthGroups) {
    const startL = colLetter(cursorCol);
    const endL = colLetter(cursorCol + mg.count - 1);
    monthCells += inlineStrCell(`${startL}${monthRow}`, mg.monthLabel, 4);
    if (mg.count > 1) {
      merges.push(`${startL}${monthRow}:${endL}${monthRow}`);
    }
    cursorCol += mg.count;
  }
  rows.push(`<row r="${monthRow}" ht="20" customHeight="1">${monthCells}</row>`);

  // Column header row (row 11)
  const headerRow = 11;
  let hdrCells =
    inlineStrCell(`A${headerRow}`, 'NO', 5) +
    inlineStrCell(`B${headerRow}`, 'NAMA / NIP', 5);
  dates.forEach((iso, idx) => {
    const colL = colLetter(3 + idx);
    const dayNum = Number(iso.slice(8, 10));
    const st = redSet.has(iso) ? 6 : 5;
    hdrCells += numberCell(`${colL}${headerRow}`, dayNum, st);
  });
  hdrCells += inlineStrCell(`${uhCol}${headerRow}`, 'Jml UH', 5);
  rows.push(`<row r="${headerRow}" ht="26" customHeight="1">${hdrCells}</row>`);

  // Personil rows (row 12..)
  let rNum = headerRow + 1;
  evaluated.personil.forEach((p, idx) => {
    const estimatedLines = Math.max(1, Math.ceil(p.nama_tampil.length / 36));
    const rowHt = Math.max(30, estimatedLines * 14 + 16);
    let cells =
      numberCell(`A${rNum}`, idx + 1, 7) +
      richNameCell(`B${rNum}`, p.nama_tampil, p.jenis_id, p.id_pegawai, 8);
    p.days.forEach((d, dIdx) => {
      cells += blankCell(`${colLetter(3 + dIdx)}${rNum}`, styleForColor(d.ganttColor));
    });
    cells += numberCell(`${uhCol}${rNum}`, p.hari_netto, 14);
    rows.push(`<row r="${rNum}" ht="${rowHt}" customHeight="1">${cells}</row>`);
    rNum += 1;
  });

  // TOTAL row
  const totalLabelEndCol = colLetter(2 + dates.length);
  let totalCells = inlineStrCell(`A${rNum}`, 'TOTAL', 15);
  for (let c = 2; c <= 2 + dates.length; c += 1) {
    totalCells += blankCell(`${colLetter(c)}${rNum}`, 15);
  }
  if (2 + dates.length > 1) {
    merges.push(`A${rNum}:${totalLabelEndCol}${rNum}`);
  }
  totalCells += numberCell(`${uhCol}${rNum}`, evaluated.totals.hari_netto, 16);
  rows.push(`<row r="${rNum}" ht="22" customHeight="1">${totalCells}</row>`);
  rNum += 2; // 1 blank row before legend

  // Legend (4 exact colors)
  const legendSwatchColIdx = 1;
  const legendTextStartIdx = 2;
  const legendTextEndIdx = Math.min(totalCols, Math.max(legendTextStartIdx + 3, totalCols));
  for (const key of GANTT_LEGEND_ITEMS) {
    const swatchRef = `${colLetter(legendSwatchColIdx)}${rNum}`;
    const textStartRef = `${colLetter(legendTextStartIdx)}${rNum}`;
    const textEndRef = `${colLetter(legendTextEndIdx)}${rNum}`;
    const label = GANTT_COLORS[key].label;
    rows.push(
      `<row r="${rNum}" ht="20" customHeight="1">` +
        blankCell(swatchRef, legendSwatchStyle(key)) +
        inlineStrCell(textStartRef, label, 17) +
        '</row>'
    );
    if (legendTextEndIdx > legendTextStartIdx) {
      merges.push(`${textStartRef}:${textEndRef}`);
    }
    rNum += 1;
  }

  // Column widths
  let colsXml = '<cols>';
  colsXml += '<col min="1" max="1" width="6" customWidth="1"/>';
  colsXml += '<col min="2" max="2" width="42" customWidth="1"/>';
  for (let i = 0; i < dates.length; i += 1) {
    const cIdx = 3 + i;
    colsXml += `<col min="${cIdx}" max="${cIdx}" width="6" customWidth="1"/>`;
  }
  colsXml += `<col min="${uhColIdx}" max="${uhColIdx}" width="10" customWidth="1"/>`;
  colsXml += '</cols>';

  const mergeXml =
    merges.length > 0
      ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
      : '';

  const sheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
    '<sheetViews><sheetView workbookViewId="0"/></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="18"/>' +
    colsXml +
    `<sheetData>${rows.join('')}</sheetData>` +
    mergeXml +
    '<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>' +
    '<pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/>' +
    '</worksheet>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '</Types>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets><sheet name="Uji Pembayaran" sheetId="1" r:id="rId1"/></sheets>' +
    '</workbook>';

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

  return buildStoredZip([
    { name: '[Content_Types].xml', data: strBytes(contentTypesXml) },
    { name: '_rels/.rels', data: strBytes(rootRelsXml) },
    { name: 'xl/workbook.xml', data: strBytes(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: strBytes(workbookRelsXml) },
    { name: 'xl/styles.xml', data: strBytes(buildStylesXml()) },
    { name: 'xl/worksheets/sheet1.xml', data: strBytes(sheetXml) },
  ]);
}

export function downloadXlsxBytes(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([new Uint8Array(bytes)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
