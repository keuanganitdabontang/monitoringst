import { jsPDF } from 'jspdf';

export interface DemoPdfSpec {
  key: 'file4_1' | 'file7' | 'file8' | 'scan_kosong';
  label: string;
  description: string;
  filename: string;
}

export const DEMO_PDF_LIST: DemoPdfSpec[] = [
  {
    key: 'file4_1',
    label: 'File 4.1 (Revisi)',
    description: '700/051-2026/ITDA.01 · 16 hari kalender (memicu alur revisi)',
    filename: 'ST_700_051-2026_ITDA.01_rev.pdf',
  },
  {
    key: 'file7',
    label: 'File 7 (Perihal Bernomor)',
    description: '700/106-2026/ITDA.01 · 7 personil · daftar bernomor',
    filename: 'ST_700_106-2026_ITDA.01.pdf',
  },
  {
    key: 'file8',
    label: 'File 8 (Spasi Nomor)',
    description: '700/135 - 2026/ITDA.01 · terbit setelah mulai',
    filename: 'ST_700_135-2026_ITDA.01.pdf',
  },
  {
    key: 'scan_kosong',
    label: 'PDF Scan Kosong',
    description: 'Tanpa lapisan teks (menguji fallback input manual)',
    filename: 'ST_Scan_Tanpa_Teks.pdf',
  },
];

interface DemoContent {
  nomor: string;
  tahun: string;
  personil: { nama: string; nip: string; peran: string; hari: string }[];
  perihalLines: string[];
  waktu: string;
  terbit: string;
}

const DEMO_DATA: Record<Exclude<DemoPdfSpec['key'], 'scan_kosong'>, DemoContent> = {
  file4_1: {
    nomor: '700/051-2026/ITDA.01',
    tahun: '2026',
    personil: [
      { nama: 'Enik Ruswati , S.E., M.M., Ak., CA, CRA, CGCAE, CFrA, CGRE', nip: '196810291990032005', peran: 'Penanggung Jawab', hari: '16 hari' },
      { nama: 'Drs. Eka Dedy Anshariddin, M.Si.', nip: '197312231993011001', peran: 'Wakil Penanggung Jawab', hari: '16 hari' },
      { nama: 'Budi Santoso, S.E., M.Si., Ak.', nip: '197804122003121004', peran: 'Pengendali Teknis', hari: '16 hari' },
      { nama: 'Siti Rahmawati, S.Ak., M.Ak.', nip: '198506152010012011', peran: 'Ketua Tim', hari: '16 hari' },
      { nama: 'Fery Hakim Burhanuddin, A.Md.Ak.', nip: '200004182022011003', peran: 'Anggota', hari: '16 hari' },
      { nama: 'Andi Pratama, S.E.', nip: '199103222015031002', peran: 'Anggota', hari: '16 hari' },
      { nama: 'Dewi Lestari, S.Ak.', nip: '199307092018012007', peran: 'Anggota', hari: '16 hari' },
      { nama: 'Rizky Ramadhan, S.Kom.', nip: '199502142019031006', peran: 'Anggota', hari: '16 hari' },
      { nama: 'Nurul Hidayah, S.E.', nip: '198911032014022008', peran: 'Anggota', hari: '16 hari' },
      { nama: 'Hendra Wijaya, S.T.', nip: '198708252011011005', peran: 'Anggota', hari: '16 hari' },
      { nama: 'Fitriani, A.Md.', nip: '199605182020122009', peran: 'Anggota', hari: '16 hari' },
      { nama: 'Agus Salim, S.Sos.', nip: '198212102006041003', peran: 'Anggota', hari: '16 hari' },
      { nama: 'Kartika Sari, S.Ak.', nip: '199809012022012014', peran: 'Anggota', hari: '16 hari' },
    ],
    perihalLines: [
      'Reviu Laporan Keuangan Pemerintah Daerah (LKPD) Tahun Anggaran 2025',
      'pada Badan Pengelolaan Keuangan dan Aset Daerah Kota Bontang',
    ],
    waktu: '16 hari kalender pada tanggal 16 Maret 2026 - 31 Maret 2026',
    terbit: '16 Maret 2026',
  },
  file7: {
    nomor: '700/106-2026/ITDA.01',
    tahun: '2026',
    personil: [
      { nama: 'Enik Ruswati , S.E., M.M., Ak., CA, CRA, CGCAE, CFrA, CGRE', nip: '196810291990032005', peran: 'Penanggung Jawab', hari: '10 hari' },
      { nama: 'Drs. Eka Dedy Anshariddin, M.Si.', nip: '197312231993011001', peran: 'Wakil Penanggung Jawab', hari: '10 hari' },
      { nama: 'Siti Rahmawati, S.Ak., M.Ak.', nip: '198506152010012011', peran: 'Pengendali Teknis', hari: '10 hari' },
      { nama: 'Ahmad Fauzi, S.E., Ak.', nip: '198802202012121002', peran: 'Ketua Tim', hari: '10 hari' },
      { nama: 'Rina Marlina, S.E.', nip: '199204112016022003', peran: 'Anggota', hari: '10 hari' },
      { nama: 'Dimas Saputra, S.T.', nip: '199409282019031004', peran: 'Anggota', hari: '10 hari' },
      { nama: 'Fery Hakim Burhanuddin, A.Md.Ak.', nip: '200004182022011003', peran: 'Anggota', hari: '10 hari' },
    ],
    perihalLines: [
      'Monitoring dan Evaluasi Penerapan Manajemen Risiko Tahun 2026 pada:',
      '1. Sekretariat DPRD',
      '2. Badan Kepegawaian dan Pengembangan Sumber Daya Manusia',
      '3. Dinas Perpustakaan dan Kearsipan',
      '4. Dinas Ketahanan Pangan, Perikanan, dan Pertanian',
      '5. Dinas Pemadam Kebakaran dan Penyelamatan',
    ],
    waktu: '10 hari kerja pada tanggal 13 Juli 2026 - 24 Juli 2026',
    terbit: '9 Juli 2026',
  },
  file8: {
    nomor: '700/135 - 2026/ITDA.01',
    tahun: '2026',
    personil: [
      { nama: 'Enik Ruswati , S.E., M.M., Ak., CA, CRA, CGCAE, CFrA, CGRE', nip: '196810291990032005', peran: 'Penanggung Jawab', hari: '25 hari' },
      { nama: 'Budi Santoso, S.E., M.Si., Ak.', nip: '197804122003121004', peran: 'Pengendali Teknis', hari: '25 hari' },
      { nama: 'Wahyu Nugroho, S.E., M.Ak.', nip: '198603152010011007', peran: 'Ketua Tim', hari: '25 hari' },
      { nama: 'Andi Pratama, S.E.', nip: '199103222015031002', peran: 'Anggota', hari: '25 hari' },
      { nama: 'Dewi Lestari, S.Ak.', nip: '199307092018012007', peran: 'Anggota', hari: '25 hari' },
      { nama: 'Fery Hakim Burhanuddin, A.Md.Ak.', nip: '200004182022011003', peran: 'Anggota', hari: '25 hari' },
    ],
    perihalLines: [
      'Audit Kinerja Penyelenggaraan Infrastruktur Daerah Tahun Anggaran 2026',
      'pada Dinas Pekerjaan Umum dan Penataan Ruang Kota Bontang',
    ],
    waktu: '25 hari kerja pada tanggal 26 Agustus 2026 - 29 September 2026',
    terbit: '31 Agustus 2026',
  },
};

/**
 * Menghasilkan file PDF biner nyata di browser agar admin dapat langsung menguji
 * ekstraksi pdf.js, pratinjau berdampingan, dan alur revisi (F3 + F7).
 */
export function buildDemoPdfFile(key: DemoPdfSpec['key']): File {
  const spec = DEMO_PDF_LIST.find((d) => d.key === key)!;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  if (key === 'scan_kosong') {
    // Hanya gambar vektor/blok tanpa teks sama sekali sehingga pdf.js menghasilkan 0 item teks
    doc.setFillColor(242, 244, 247);
    doc.rect(40, 40, 515, 760, 'F');
    doc.setDrawColor(180, 188, 198);
    doc.setLineWidth(1.5);
    doc.rect(40, 40, 515, 760, 'S');
    for (let y = 120; y < 560; y += 32) {
      doc.setFillColor(215, 222, 232);
      doc.rect(72, y, y % 64 === 0 ? 410 : 340, 12, 'F');
    }
    const blob = doc.output('blob');
    return new File([blob], spec.filename, { type: 'application/pdf' });
  }

  const data = DEMO_DATA[key];

  // Kop Surat
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('PEMERINTAH KOTA BONTANG', 297, 46, { align: 'center' });
  doc.setFontSize(14);
  doc.text('INSPEKTORAT DAERAH', 297, 64, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Jl. Awang Long No. 01 Bontang Baru, Kota Bontang, Kalimantan Timur', 297, 78, { align: 'center' });
  doc.setLineWidth(1.5);
  doc.line(48, 86, 547, 86);
  doc.setLineWidth(0.5);
  doc.line(48, 89, 547, 89);

  // Judul & Nomor Surat
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('SURAT TUGAS', 297, 114, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`No Surat:${data.nomor}   Tahun:${data.tahun}`, 297, 130, { align: 'center' });

  // Tabel Personil
  const colNoX = 52;
  const colNamaX = 86;
  const colJabatanX = 365;
  const colJumlahX = 486;

  let y = 160;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setFillColor(235, 240, 247);
  doc.rect(48, y - 12, 499, 20, 'F');
  doc.text('No', colNoX, y);
  doc.text('Nama', colNamaX, y);
  doc.text('Jabatan', colJabatanX, y);
  doc.text('Jumlah hari', colJumlahX, y);

  y += 22;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  data.personil.forEach((p, idx) => {
    doc.text(`${idx + 1}.`, colNoX, y);
    doc.text(p.nama, colNamaX, y, { maxWidth: 270 });
    doc.text(p.peran, colJabatanX, y);
    doc.text(p.hari, colJumlahX, y);
    y += 12;
    doc.setFontSize(8);
    doc.text(`NIP, ${p.nip}`, colNamaX, y);
    doc.setFontSize(8.5);
    y += 16;
  });

  // Perihal
  y += 8;
  const valueColX = 165;
  doc.setFont('helvetica', 'bold');
  doc.text('Untuk Melaksanakan:', 52, y);
  doc.setFont('helvetica', 'normal');
  data.perihalLines.forEach((line) => {
    doc.text(line, valueColX, y);
    y += 13;
  });

  // Waktu
  y += 10;
  doc.setFont('helvetica', 'bold');
  doc.text('Waktu:', 52, y);
  doc.setFont('helvetica', 'normal');
  doc.text(data.waktu, valueColX, y);

  // Tanggal terbit & Penandatangan (NIP. dengan titik!)
  y += 42;
  doc.text(`Dikeluarkan di : Bontang`, 340, y);
  y += 14;
  doc.text(`Pada Tanggal : ${data.terbit}`, 340, y);
  y += 20;
  doc.setFont('helvetica', 'bold');
  doc.text('INSPEKTUR', 340, y);
  y += 48;
  doc.text('Enik Ruswati, S.E., M.M., Ak., CA', 340, y);
  y += 13;
  doc.setFont('helvetica', 'normal');
  doc.text('NIP.196810291990032005', 340, y);

  // Footer
  doc.setFontSize(7.5);
  doc.setTextColor(120, 120, 120);
  doc.text('Pemeriksa Inspektorat DILARANG menerima gratifikasi dalam bentuk apapun.', 297, 810, {
    align: 'center',
  });

  const blob = doc.output('blob');
  return new File([blob], spec.filename, { type: 'application/pdf' });
}
