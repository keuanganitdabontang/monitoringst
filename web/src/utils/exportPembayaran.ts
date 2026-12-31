import {
  GANTT_COLORS,
  GANTT_LEGEND_ITEMS,
  groupDatesByMonth,
  type EvaluatedSuratPembayaran,
} from '../domain/ujiPembayaran';
import { formatRentangTanggal, formatTanggalDmy, todayJakartaIso } from '../domain/tanggal';
import { buildGanttXlsxBytes, downloadXlsxBytes } from './xlsxWriter';

export { buildGanttXlsxBytes };

interface ExportMeta {
  tanggalBayar: string;
  catatan: string;
}

function statusLabel(status: EvaluatedSuratPembayaran['status']): string {
  if (status === 'dibayar') return 'Sudah Dibayar';
  if (status === 'draft') return 'Draft Uji';
  return 'Belum Diuji';
}

function sanitizeFilePart(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'surat_tugas';
}

export async function exportKertasKerjaExcel(
  evaluated: EvaluatedSuratPembayaran,
  meta: ExportMeta,
  filename?: string
): Promise<void> {
  const s = evaluated.surat;
  const outName = filename || `Kertas_Kerja_Pembayaran_${sanitizeFilePart(s.nomor_surat)}.xlsx`;
  const bytes = buildGanttXlsxBytes(evaluated, meta);
  downloadXlsxBytes(bytes, outName);
}

/**
 * Cetak PDF Kertas Kerja Uji Pembayaran dalam format Gantt Chart berwarna
 * (tanpa tabel rincian hari-hari dan tanpa blok tanda tangan).
 */
export async function exportKertasKerjaPdf(
  evaluated: EvaluatedSuratPembayaran,
  meta: ExportMeta,
  filename?: string
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const s = evaluated.surat;
  const outName = filename || `Kertas_Kerja_Pembayaran_${sanitizeFilePart(s.nomor_surat)}.pdf`;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const usableW = pageW - marginX * 2;
  const bottomLimit = pageH - 38;

  const drawFooter = () => {
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dicetak dari Aplikasi Monitoring Surat Tugas · Bontang, ${formatTanggalDmy(todayJakartaIso())}`,
      marginX,
      pageH - 18
    );
  };

  // Header ST
  doc.setFontSize(12.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 41, 66);
  doc.text('KERTAS KERJA UJI PEMBAYARAN (GANTT CHART HARI NETTO)', marginX, 34);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Inspektorat Daerah Kota Bontang', marginX, 48);

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.75);
  doc.line(marginX, 55, pageW - marginX, 55);

  doc.setFontSize(8.2);
  doc.setTextColor(30, 41, 59);
  const leftMeta = [
    `Nomor Surat   : ${s.nomor_surat}`,
    `Tgl Terbit    : ${formatTanggalDmy(s.tanggal_terbit)}`,
    `Periode       : ${formatRentangTanggal(s.tanggal_mulai, s.tanggal_selesai)} (${s.jumlah_hari} hari ${s.satuan_hari})`,
  ];
  const rightMeta = [
    `Status Uji    : ${statusLabel(evaluated.status)}`,
    `Tgl Bayar     : ${meta.tanggalBayar ? formatTanggalDmy(meta.tanggalBayar) : '-'}`,
    `Catatan / SPM : ${meta.catatan || '-'}`,
  ];

  let y = 70;
  for (let i = 0; i < 3; i += 1) {
    doc.text(leftMeta[i], marginX, y);
    doc.text(rightMeta[i], pageW - marginX - 240, y);
    y += 12;
  }
  const perihalLines = doc.splitTextToSize(
    `Perihal       : ${s.perihal.replace(/\n/g, ' ')}`,
    usableW
  ) as string[];
  doc.text(perihalLines, marginX, y);
  y += perihalLines.length * 10.5 + 10;

  const redSet = new Set(evaluated.redDateSet);
  const allDates = evaluated.calendarDates;
  const maxColsPerBlock = allDates.length > 24 ? 22 : Math.max(1, allDates.length);
  const chunks: { startIdx: number; dates: string[] }[] = [];
  for (let i = 0; i < allDates.length; i += maxColsPerBlock) {
    chunks.push({ startIdx: i, dates: allDates.slice(i, i + maxColsPerBlock) });
  }
  if (chunks.length === 0) {
    chunks.push({ startIdx: 0, dates: [] });
  }

  const noW = 28;
  const nameW = 210;
  const uhW = 46;
  const availDatesW = usableW - noW - nameW - uhW;
  const borderRgb: [number, number, number] = [30, 41, 59];

  const drawChunkHeader = (chunkDates: string[], startY: number): number => {
    const dayW = chunkDates.length > 0 ? availDatesW / chunkDates.length : availDatesW;
    const months = groupDatesByMonth(chunkDates);

    // Month header row
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    let mx = marginX + noW + nameW;
    for (const mg of months) {
      const spanW = mg.count * dayW;
      doc.text(mg.monthLabel, mx + spanW / 2, startY + 11, { align: 'center' });
      mx += spanW;
    }

    const rowY = startY + 18;
    const hdrH = 26;
    doc.setDrawColor(...borderRgb);
    doc.setLineWidth(0.75);

    // NO
    doc.setFillColor(255, 255, 255);
    doc.rect(marginX, rowY, noW, hdrH, 'FD');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('NO', marginX + noW / 2, rowY + hdrH / 2 + 3, { align: 'center' });

    // NAMA / NIP
    doc.rect(marginX + noW, rowY, nameW, hdrH, 'FD');
    doc.text('NAMA / NIP', marginX + noW + 8, rowY + hdrH / 2 + 3);

    // Date headers
    chunkDates.forEach((iso, idx) => {
      const dx = marginX + noW + nameW + idx * dayW;
      doc.rect(dx, rowY, dayW, hdrH, 'FD');
      if (redSet.has(iso)) doc.setTextColor(220, 38, 38);
      else doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(chunkDates.length > 18 ? 7.5 : 9);
      doc.text(String(Number(iso.slice(8, 10))), dx + dayW / 2, rowY + hdrH / 2 + 3, {
        align: 'center',
      });
    });

    // Jml UH
    const uhX = marginX + noW + nameW + availDatesW;
    doc.setTextColor(15, 23, 42);
    doc.rect(uhX, rowY, uhW, hdrH, 'FD');
    doc.setFontSize(8);
    doc.text('Jml UH', uhX + uhW / 2, rowY + hdrH / 2 + 3, { align: 'center' });

    return rowY + hdrH;
  };

  chunks.forEach((chunk, cIdx) => {
    if (cIdx > 0) {
      if (y + 90 > bottomLimit) {
        drawFooter();
        doc.addPage();
        y = 32;
      } else {
        y += 14;
      }
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(71, 85, 105);
      doc.text(`Lanjutan Gantt Chart (Bagian ${cIdx + 1}/${chunks.length})`, marginX, y);
      y += 8;
    }

    const dayW = chunk.dates.length > 0 ? availDatesW / chunk.dates.length : availDatesW;
    y = drawChunkHeader(chunk.dates, y);

    evaluated.personil.forEach((p, pIdx) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      const nameLines = doc.splitTextToSize(p.nama_tampil, nameW - 14) as string[];
      const rowH = Math.max(28, nameLines.length * 10 + 16);

      if (y + rowH > bottomLimit) {
        drawFooter();
        doc.addPage();
        y = drawChunkHeader(chunk.dates, 30);
      }

      doc.setDrawColor(...borderRgb);
      doc.setLineWidth(0.6);

      // NO
      doc.setFillColor(255, 255, 255);
      doc.rect(marginX, y, noW, rowH, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(String(pIdx + 1), marginX + noW / 2, y + rowH / 2 + 3, { align: 'center' });

      // Name (bold + underline) + NIP/NIK
      doc.rect(marginX + noW, y, nameW, rowH, 'FD');
      const totalTextH = nameLines.length * 10 + 10;
      let textY = y + (rowH - totalTextH) / 2 + 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(15, 23, 42);
      for (const line of nameLines) {
        const tx = marginX + noW + 7;
        doc.text(line, tx, textY);
        const tw = doc.getTextWidth(line);
        doc.setLineWidth(0.45);
        doc.line(tx, textY + 1.5, tx + tw, textY + 1.5);
        textY += 10;
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(51, 65, 85);
      doc.text(`${p.jenis_id}. ${p.id_pegawai}`, marginX + noW + 7, textY);

      // Date cells
      doc.setLineWidth(0.6);
      chunk.dates.forEach((_, dOffset) => {
        const dayObj = p.days[chunk.startIdx + dOffset];
        const colorSpec = GANTT_COLORS[dayObj?.ganttColor ?? 'kosong'];
        const dx = marginX + noW + nameW + dOffset * dayW;
        doc.setFillColor(...colorSpec.rgb);
        doc.rect(dx, y, dayW, rowH, 'FD');
      });

      // Jml UH
      const uhX = marginX + noW + nameW + availDatesW;
      doc.setFillColor(255, 255, 255);
      doc.rect(uhX, y, uhW, rowH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(String(p.hari_netto), uhX + uhW / 2, y + rowH / 2 + 3, { align: 'center' });

      y += rowH;
    });

    // TOTAL row on final chunk
    if (cIdx === chunks.length - 1) {
      const totalH = 22;
      if (y + totalH > bottomLimit) {
        drawFooter();
        doc.addPage();
        y = 32;
      }
      doc.setDrawColor(...borderRgb);
      doc.setLineWidth(0.75);
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, y, noW + nameW + availDatesW, totalH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 41, 66);
      doc.text('TOTAL', marginX + noW + nameW + availDatesW - 10, y + totalH / 2 + 3, {
        align: 'right',
      });
      const uhX = marginX + noW + nameW + availDatesW;
      doc.rect(uhX, y, uhW, totalH, 'FD');
      doc.text(String(evaluated.totals.hari_netto), uhX + uhW / 2, y + totalH / 2 + 3, {
        align: 'center',
      });
      y += totalH;
    }
  });

  // Legenda 4 warna persis seperti gambar contoh
  const legendBoxH = 18;
  const legendTotalH = GANTT_LEGEND_ITEMS.length * legendBoxH + 14;
  if (y + legendTotalH > bottomLimit) {
    drawFooter();
    doc.addPage();
    y = 36;
  } else {
    y += 18;
  }

  const legendX = Math.max(marginX, pageW - marginX - 310);
  const swatchW = 48;
  doc.setDrawColor(...borderRgb);
  doc.setLineWidth(0.6);

  GANTT_LEGEND_ITEMS.forEach((key, idx) => {
    const spec = GANTT_COLORS[key];
    const ly = y + idx * legendBoxH;
    doc.setFillColor(...spec.rgb);
    doc.rect(legendX, ly, swatchW, legendBoxH, 'FD');

    doc.setFillColor(255, 255, 255);
    doc.rect(legendX + swatchW, ly, 262, legendBoxH, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
    doc.text(spec.label, legendX + swatchW + 8, ly + legendBoxH / 2 + 2.8);
  });

  drawFooter();
  doc.save(outName);
}
