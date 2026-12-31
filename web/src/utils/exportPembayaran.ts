import type { EvaluatedSuratPembayaran } from '../domain/ujiPembayaran';
import { formatRentangTanggal, formatTanggalDmy, todayJakartaIso } from '../domain/tanggal';

interface ExportMeta {
  tanggalBayar: string;
  catatan: string;
}

function statusLabel(status: EvaluatedSuratPembayaran['status']): string {
  if (status === 'dibayar') return 'Sudah Dibayar';
  if (status === 'draft') return 'Draft Uji';
  return 'Belum Diuji';
}

function categoryLabel(cat: string): string {
  if (cat === 'libur') return 'Hari Libur';
  if (cat === 'cuti') return 'Cuti';
  if (cat === 'dinas_luar') return 'Dinas Luar Kota';
  if (cat === 'tumpang_tindih') return 'Tumpang Tindih ST';
  if (cat === 'manual') return 'Potongan Manual';
  return 'Dibayar';
}

function sanitizeFilePart(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'surat_tugas';
}

export async function exportKertasKerjaExcel(
  evaluated: EvaluatedSuratPembayaran,
  meta: ExportMeta,
  filename?: string
): Promise<void> {
  const XLSX = await import('xlsx');
  const s = evaluated.surat;
  const outName = filename || `Kertas_Kerja_Pembayaran_${sanitizeFilePart(s.nomor_surat)}.xlsx`;

  const aoa: (string | number)[][] = [
    ['KERTAS KERJA UJI PEMBAYARAN (PERHITUNGAN HARI NETTO)'],
    ['Inspektorat Daerah Kota Bontang'],
    [],
    ['Nomor Surat Tugas', s.nomor_surat],
    ['Tanggal Terbit', formatTanggalDmy(s.tanggal_terbit)],
    ['Perihal', s.perihal.replace(/\n/g, ' ')],
    ['Periode Penugasan', `${formatRentangTanggal(s.tanggal_mulai, s.tanggal_selesai)} (${s.jumlah_hari} hari ${s.satuan_hari})`],
    ['Status Uji Pembayaran', statusLabel(evaluated.status)],
    ['Tanggal Pembayaran', meta.tanggalBayar ? formatTanggalDmy(meta.tanggalBayar) : '-'],
    ['Catatan / No. SPM', meta.catatan || '-'],
    [],
    [
      'No',
      'NIP/NIK',
      'Nama Lengkap',
      'Peran Tim',
      'Hari Bruto',
      'Hari Aktif',
      'Pot. Libur',
      'Pot. Tumpang Tindih',
      'Pot. Cuti',
      'Pot. Dinas Luar',
      'Pot. Manual',
      'Hari Netto',
      'Keterangan',
    ],
  ];

  evaluated.personil.forEach((p, idx) => {
    const notes: string[] = [];
    if (p.terkena_cap) notes.push(`Dibatasi cap ${p.hari_bruto} hr`);
    if (p.unresolvedOverlapCount > 0) notes.push(`${p.unresolvedOverlapCount} bentrok belum diputuskan`);
    if (p.catatan_personil) notes.push(p.catatan_personil);
    aoa.push([
      idx + 1,
      p.id_pegawai,
      p.nama_tampil,
      p.peran,
      p.hari_bruto,
      p.hari_kalender,
      p.potong_libur,
      p.potong_tumpang_tindih,
      p.potong_cuti,
      p.potong_dinas_luar,
      p.potong_manual,
      p.hari_netto,
      notes.join(' · ') || '-',
    ]);
  });

  const t = evaluated.totals;
  aoa.push([
    '',
    '',
    'TOTAL',
    '',
    t.hari_bruto,
    t.hari_kalender,
    t.potong_libur,
    t.potong_tumpang_tindih,
    t.potong_cuti,
    t.potong_dinas_luar,
    t.potong_manual,
    t.hari_netto,
    '',
  ]);

  const wsMain = XLSX.utils.aoa_to_sheet(aoa);
  wsMain['!cols'] = [
    { wch: 6 },
    { wch: 22 },
    { wch: 36 },
    { wch: 22 },
    { wch: 11 },
    { wch: 11 },
    { wch: 11 },
    { wch: 18 },
    { wch: 10 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 34 },
  ];

  // Sheet 2: Rincian tanggal yang dipotong
  const detailRows: (string | number)[][] = [
    ['No', 'NIP/NIK', 'Nama Lengkap', 'Tanggal', 'Kategori', 'Alasan / Referensi', 'Override Admin'],
  ];
  let seq = 1;
  for (const p of evaluated.personil) {
    for (const d of p.days) {
      if (!d.isDeducted) continue;
      const reason =
        d.factors.length > 0
          ? d.factors.map((f) => `${f.label}: ${f.detail}`).join(' | ')
          : 'Potongan manual oleh Admin';
      detailRows.push([
        seq,
        p.id_pegawai,
        p.nama_tampil,
        formatTanggalDmy(d.tanggal),
        categoryLabel(d.effectiveCategory),
        reason,
        d.override === 'deduct' ? 'Ya (Potong Manual)' : 'Tidak (Otomatis)',
      ]);
      seq += 1;
    }
  }
  if (seq === 1) {
    detailRows.push(['', '', 'Tidak ada pengurangan tanggal pada surat tugas ini.', '', '', '', '']);
  }

  const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
  wsDetail['!cols'] = [
    { wch: 6 },
    { wch: 22 },
    { wch: 34 },
    { wch: 14 },
    { wch: 18 },
    { wch: 48 },
    { wch: 20 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, 'Kertas Kerja Hari Netto');
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Rincian Potongan');
  XLSX.writeFile(wb, outName);
}

/**
 * Cetak PDF Kertas Kerja Uji Pembayaran (tanpa blok tanda tangan sesuai pilihan user).
 */
export async function exportKertasKerjaPdf(
  evaluated: EvaluatedSuratPembayaran,
  meta: ExportMeta,
  filename?: string
): Promise<void> {
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableMod.default;
  const s = evaluated.surat;
  const outName = filename || `Kertas_Kerja_Pembayaran_${sanitizeFilePart(s.nomor_surat)}.pdf`;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 41, 66);
  doc.text('KERTAS KERJA UJI PEMBAYARAN (PERHITUNGAN HARI NETTO)', 40, 38);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Inspektorat Daerah Kota Bontang', 40, 53);

  doc.setDrawColor(203, 213, 225);
  doc.line(40, 62, pageWidth - 40, 62);

  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  const leftMeta = [
    `Nomor Surat   : ${s.nomor_surat}`,
    `Tgl Terbit    : ${formatTanggalDmy(s.tanggal_terbit)}`,
    `Periode       : ${formatRentangTanggal(s.tanggal_mulai, s.tanggal_selesai)} (${s.jumlah_hari} hari ${s.satuan_hari})`,
    `Perihal       : ${s.perihal.replace(/\n/g, ' ')}`,
  ];
  const rightMeta = [
    `Status Uji    : ${statusLabel(evaluated.status)}`,
    `Tgl Bayar     : ${meta.tanggalBayar ? formatTanggalDmy(meta.tanggalBayar) : '-'}`,
    `Catatan / SPM : ${meta.catatan || '-'}`,
  ];

  let y = 78;
  for (let i = 0; i < rightMeta.length; i += 1) {
    doc.text(leftMeta[i], 40, y);
    doc.text(rightMeta[i], pageWidth - 290, y);
    y += 13;
  }
  const perihalLines = doc.splitTextToSize(leftMeta[3], pageWidth - 80) as string[];
  doc.text(perihalLines, 40, y);
  y += perihalLines.length * 11 + 8;

  const t = evaluated.totals;
  autoTable(doc, {
    startY: y,
    head: [
      [
        'No',
        'NIP / NIK',
        'Nama Lengkap',
        'Peran',
        'Bruto',
        'Aktif',
        'Libur',
        'Bentrok',
        'Cuti',
        'DL',
        'Manual',
        'Hari Netto',
        'Keterangan',
      ],
    ],
    body: evaluated.personil.map((p, idx) => {
      const notes: string[] = [];
      if (p.terkena_cap) notes.push(`Cap ${p.hari_bruto} hr`);
      if (p.unresolvedOverlapCount > 0) notes.push(`${p.unresolvedOverlapCount} bentrok blm diputuskan`);
      if (p.catatan_personil) notes.push(p.catatan_personil);
      return [
        String(idx + 1),
        p.id_pegawai,
        p.nama_tampil,
        p.peran,
        String(p.hari_bruto),
        String(p.hari_kalender),
        String(p.potong_libur),
        String(p.potong_tumpang_tindih),
        String(p.potong_cuti),
        String(p.potong_dinas_luar),
        String(p.potong_manual),
        String(p.hari_netto),
        notes.join(' · ') || '-',
      ];
    }),
    foot: [
      [
        '',
        '',
        'TOTAL',
        '',
        String(t.hari_bruto),
        String(t.hari_kalender),
        String(t.potong_libur),
        String(t.potong_tumpang_tindih),
        String(t.potong_cuti),
        String(t.potong_dinas_luar),
        String(t.potong_manual),
        String(t.hari_netto),
        '',
      ],
    ],
    styles: { fontSize: 7.5, cellPadding: 4, valign: 'middle' },
    headStyles: { fillColor: [15, 41, 66], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 41, 66], fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 26 },
      4: { halign: 'center', cellWidth: 34 },
      5: { halign: 'center', cellWidth: 34 },
      6: { halign: 'center', cellWidth: 34 },
      7: { halign: 'center', cellWidth: 42 },
      8: { halign: 'center', cellWidth: 32 },
      9: { halign: 'center', cellWidth: 30 },
      10: { halign: 'center', cellWidth: 38 },
      11: { halign: 'center', cellWidth: 48, fontStyle: 'bold' },
    },
  });

  // Rincian potongan per tanggal bila ada
  const deductedRows: string[][] = [];
  let seq = 1;
  for (const p of evaluated.personil) {
    for (const d of p.days) {
      if (!d.isDeducted) continue;
      const reason =
        d.factors.length > 0
          ? d.factors.map((f) => `${f.label}: ${f.detail}`).join(' | ')
          : 'Potongan manual oleh Admin';
      deductedRows.push([
        String(seq),
        p.nama_tampil,
        formatTanggalDmy(d.tanggal),
        categoryLabel(d.effectiveCategory),
        reason,
      ]);
      seq += 1;
    }
  }

  const docAny = doc as unknown as { lastAutoTable?: { finalY?: number } };
  let nextY = (docAny.lastAutoTable?.finalY ?? y + 60) + 18;

  if (deductedRows.length > 0) {
    if (nextY > doc.internal.pageSize.getHeight() - 100) {
      doc.addPage();
      nextY = 40;
    }
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 41, 66);
    doc.text('Lampiran Rincian Tanggal yang Dikurangkan', 40, nextY);

    autoTable(doc, {
      startY: nextY + 8,
      head: [['No', 'Nama Lengkap', 'Tanggal', 'Kategori', 'Alasan / Referensi']],
      body: deductedRows,
      styles: { fontSize: 7.5, cellPadding: 4, valign: 'top' },
      headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { halign: 'center', cellWidth: 28 },
        2: { halign: 'center', cellWidth: 68 },
        3: { cellWidth: 96 },
      },
    });
    nextY = (docAny.lastAutoTable?.finalY ?? nextY + 40) + 16;
  }

  // Footer tanpa blok tanda tangan (sesuai permintaan user)
  const footerY = Math.min(doc.internal.pageSize.getHeight() - 24, Math.max(nextY + 8, doc.internal.pageSize.getHeight() - 24));
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Dicetak dari Aplikasi Monitoring Surat Tugas · Bontang, ${formatTanggalDmy(todayJakartaIso())}`,
    40,
    footerY
  );

  doc.save(outName);
}
