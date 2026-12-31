import { formatRentangTanggal, formatTanggalPendek } from '../domain/tanggal';
import type { RekapPersonilRow } from '../domain/rekap';
import type { OverlapIndex, Penugasan, SuratTugas } from '../types/models';

export async function exportDaftarSuratExcel(
  rows: SuratTugas[],
  penugasanBySuratId: Map<string, Penugasan[]>,
  overlapIndex: OverlapIndex,
  filename = 'Daftar_Surat_Tugas.xlsx'
): Promise<void> {
  const XLSX = await import('xlsx');
  const sheetRows = rows.map((s) => ({
    'Nomor Surat': s.nomor_surat,
    'Revisi Ke': s.revisi_ke,
    'Tanggal Terbit': formatTanggalPendek(s.tanggal_terbit),
    Perihal: s.perihal.replace(/\n/g, ' '),
    'Tanggal Mulai': formatTanggalPendek(s.tanggal_mulai),
    'Tanggal Selesai': formatTanggalPendek(s.tanggal_selesai),
    Periode: formatRentangTanggal(s.tanggal_mulai, s.tanggal_selesai),
    'Jumlah Hari': s.jumlah_hari,
    'Satuan Hari': s.satuan_hari,
    'Jumlah Personil': (penugasanBySuratId.get(s.id) ?? []).length,
    'Kasus Tumpang Tindih': (overlapIndex.bySuratId.get(s.id) ?? []).length,
  }));

  const ws = XLSX.utils.json_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 24 },
    { wch: 10 },
    { wch: 16 },
    { wch: 48 },
    { wch: 13 },
    { wch: 13 },
    { wch: 22 },
    { wch: 12 },
    { wch: 12 },
    { wch: 14 },
    { wch: 18 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Surat Tugas');
  XLSX.writeFile(wb, filename);
}

export async function exportDaftarSuratPdf(
  rows: SuratTugas[],
  penugasanBySuratId: Map<string, Penugasan[]>,
  overlapIndex: OverlapIndex,
  subtitle = 'Inspektorat Daerah Kota Bontang',
  filename = 'Daftar_Surat_Tugas.pdf'
): Promise<void> {
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableMod.default;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('Daftar Surat Tugas', 40, 38);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(80, 90, 105);
  doc.text(subtitle, 40, 54);

  autoTable(doc, {
    startY: 66,
    head: [['Nomor Surat', 'Tgl Terbit', 'Perihal', 'Periode', 'Durasi', 'Personil', 'Tumpang Tindih']],
    body: rows.map((s) => {
      const ov = (overlapIndex.bySuratId.get(s.id) ?? []).length;
      return [
        `${s.nomor_surat}${s.revisi_ke > 0 ? ` (Rev ${s.revisi_ke})` : ''}`,
        formatTanggalPendek(s.tanggal_terbit),
        s.perihal.replace(/\n/g, ' '),
        formatRentangTanggal(s.tanggal_mulai, s.tanggal_selesai),
        `${s.jumlah_hari} hari ${s.satuan_hari}`,
        String((penugasanBySuratId.get(s.id) ?? []).length),
        ov > 0 ? `${ov} kasus` : '-',
      ];
    }),
    styles: { fontSize: 8, cellPadding: 5, valign: 'top' },
    headStyles: { fillColor: [15, 41, 66], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      2: { cellWidth: 260 },
    },
  });

  doc.save(filename);
}

export async function exportRekapExcel(
  rows: RekapPersonilRow[],
  filename = 'Rekap_Penugasan_Personil.xlsx'
): Promise<void> {
  const XLSX = await import('xlsx');
  const sheetRows = rows.map((r) => ({
    'NIP/NIK': r.id_pegawai,
    Jenis: r.jenis_id,
    'Nama Lengkap': r.nama_lengkap,
    'Unit Kerja': r.unit_kerja || '-',
    'Jumlah Surat': r.jumlah_surat,
    'Jumlah Hari Tugas (Unik)': r.jumlah_hari_tugas,
    'Jumlah Tumpang Tindih': r.jumlah_tumpang_tindih,
    'Peran Terbanyak': r.peran_terbanyak,
  }));
  const ws = XLSX.utils.json_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 22 },
    { wch: 6 },
    { wch: 36 },
    { wch: 26 },
    { wch: 13 },
    { wch: 22 },
    { wch: 20 },
    { wch: 22 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap Personil');
  XLSX.writeFile(wb, filename);
}

export async function exportRekapPdf(
  rows: RekapPersonilRow[],
  subtitle = 'Inspektorat Daerah Kota Bontang',
  filename = 'Rekap_Penugasan_Personil.pdf'
): Promise<void> {
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableMod.default;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('Rekap Penugasan per Personil', 40, 38);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(80, 90, 105);
  doc.text(subtitle, 40, 54);

  autoTable(doc, {
    startY: 66,
    head: [['NIP/NIK', 'Nama Lengkap', 'Unit Kerja', 'Jml Surat', 'Hari Tugas (Unik)', 'Tumpang Tindih', 'Peran Terbanyak']],
    body: rows.map((r) => [
      r.id_pegawai,
      r.nama_lengkap,
      r.unit_kerja || '-',
      String(r.jumlah_surat),
      `${r.jumlah_hari_tugas} hari`,
      r.jumlah_tumpang_tindih > 0 ? `${r.jumlah_tumpang_tindih} kasus` : '-',
      r.peran_terbanyak,
    ]),
    styles: { fontSize: 8, cellPadding: 5 },
    headStyles: { fillColor: [15, 41, 66], textColor: 255, fontStyle: 'bold' },
  });

  doc.save(filename);
}
