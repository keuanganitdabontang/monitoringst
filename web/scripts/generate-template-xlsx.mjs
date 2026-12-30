import ExcelJS from 'exceljs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../../docs/template-spreadsheet.xlsx');

const SHEETS = {
  surat_tugas: [
    'id', 'nomor_surat', 'tahun', 'tanggal_terbit', 'perihal',
    'tanggal_mulai', 'tanggal_selesai', 'satuan_hari', 'jumlah_hari',
    'revisi_ke', 'sumber_input', 'is_deleted',
    'created_at', 'updated_at', 'deleted_at',
  ],
  penugasan: ['id', 'surat_id', 'id_pegawai', 'nama_snapshot', 'peran', 'jumlah_hari', 'urutan'],
  pegawai: ['id_pegawai', 'jenis_id', 'nama', 'nama_lengkap', 'jabatan', 'unit', 'aktif', 'created_at', 'updated_at'],
  ref_unit: ['kode_unit', 'nama_unit', 'urutan', 'aktif'],
  riwayat_revisi: ['id', 'surat_id', 'revisi_ke', 'snapshot_json', 'diganti_pada'],
};

const wb = new ExcelJS.Workbook();
wb.creator = 'Monitoring Surat Tugas — Inspektorat Daerah Kota Bontang';
wb.created = new Date();

function styleHeader(ws) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2942' } };
  row.alignment = { vertical: 'middle', horizontal: 'left' };
  row.height = 24;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

for (const [name, headers] of Object.entries(SHEETS)) {
  const ws = wb.addWorksheet(name);
  ws.addRow(headers);
  styleHeader(ws);
  headers.forEach((h, i) => {
    ws.getColumn(i + 1).width = Math.max(16, h.length + 6);
  });
}

// Pre-format kolom id_pegawai sebagai Teks ('@')
const wsPg = wb.getWorksheet('penugasan');
const wsPeg = wb.getWorksheet('pegawai');
for (let r = 2; r <= 500; r += 1) {
  wsPg.getCell(r, 3).numFmt = '@';
  wsPeg.getCell(r, 1).numFmt = '@';
}

// Contoh ref_unit
const wsUnit = wb.getWorksheet('ref_unit');
[
  ['SEKR', 'Sekretariat', 1, 'TRUE'],
  ['IRBAN1', 'Inspektorat Pembantu I', 2, 'TRUE'],
  ['IRBAN2', 'Inspektorat Pembantu II', 3, 'TRUE'],
  ['IRBAN3', 'Inspektorat Pembantu III', 4, 'TRUE'],
  ['IRBANSUS', 'Inspektorat Pembantu Khusus', 5, 'TRUE'],
].forEach((row) => wsUnit.addRow(row));

// Data Validations & format tanggal dd/mm/yyyy
const wsSurat = wb.getWorksheet('surat_tugas');
for (let r = 2; r <= 500; r += 1) {
  wsSurat.getCell(r, 4).numFmt = 'dd/mm/yyyy';
  wsSurat.getCell(r, 6).numFmt = 'dd/mm/yyyy';
  wsSurat.getCell(r, 7).numFmt = 'dd/mm/yyyy';
  wsSurat.getCell(r, 8).dataValidation = { type: 'list', allowBlank: true, formulae: ['"kerja,kalender"'] };
  wsSurat.getCell(r, 11).dataValidation = { type: 'list', allowBlank: true, formulae: ['"pdf,manual,impor"'] };
  wsSurat.getCell(r, 12).dataValidation = { type: 'list', allowBlank: true, formulae: ['"TRUE,FALSE"'] };
  wsPeg.getCell(r, 2).dataValidation = { type: 'list', allowBlank: true, formulae: ['"NIP,NIK"'] };
  wsPeg.getCell(r, 6).dataValidation = { type: 'list', allowBlank: true, formulae: ['ref_unit!$B$2:$B$200'] };
  wsPeg.getCell(r, 7).dataValidation = { type: 'list', allowBlank: true, formulae: ['"TRUE,FALSE"'] };
  if (r <= 200) {
    wsUnit.getCell(r, 4).dataValidation = { type: 'list', allowBlank: true, formulae: ['"TRUE,FALSE"'] };
  }
}

// Petunjuk impor
const wsHelp = wb.addWorksheet('PETUNJUK_IMPOR');
wsHelp.addRow(['Topik', 'Penjelasan']);
styleHeader(wsHelp);
wsHelp.getColumn(1).width = 28;
wsHelp.getColumn(2).width = 92;
[
  ['1. Format NIP / NIK', 'Kolom id_pegawai pada sheet pegawai dan penugasan sudah diformat sebagai Teks (@). Jangan ubah menjadi General/Number agar 16/18 digit tidak terpotong atau berubah menjadi notasi ilmiah (E+).'],
  ['2. Format Tanggal', 'Gunakan format dd/mm/yyyy (contoh: 13/07/2026) pada kolom tanggal_terbit, tanggal_mulai, dan tanggal_selesai.'],
  ['3. Impor Data Historis', 'Kosongkan kolom id, created_at, revisi_ke, dan sumber_input jika belum ada. Setelah ditempel, buka menu Monitoring ST -> Validasi Data untuk mengisi otomatis dan memeriksa konsistensi.'],
  ['4. NIK Non-PNS', 'Personil tanpa NIP diinput manual menggunakan NIK 16 digit dengan jenis_id = NIK.'],
  ['5. Unit Kerja (ref_unit)', 'Sesuaikan daftar unit kerja pada sheet ref_unit. Dropdown kolom pegawai.unit merujuk otomatis ke ref_unit!$B$2:$B$200.'],
  ['6. File PDF Surat Tugas', 'File PDF hanya dibaca di browser (pdf.js) untuk ekstraksi data dan tidak disimpan ke Google Drive.'],
  ['7. Penghapusan / Pemulihan', 'Hapus surat dari aplikasi hanya menandai is_deleted = TRUE. Untuk memulihkan surat terhapus, ubah kembali menjadi FALSE di sheet surat_tugas.'],
].forEach((row) => wsHelp.addRow(row));

await wb.xlsx.writeFile(OUT_FILE);
console.log('Generated:', OUT_FILE);
