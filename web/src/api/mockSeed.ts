import type {
  HariLibur,
  Ketidakhadiran,
  Pegawai,
  Penugasan,
  RefUnit,
  RiwayatRevisi,
  SuratTugas,
  UjiPembayaranRecord,
} from '../types/models';

export interface MockSuratRecord extends SuratTugas {
  is_deleted: boolean;
  created_at: string;
  deleted_at: string;
}

export interface MockDb {
  surat_tugas: MockSuratRecord[];
  penugasan: Penugasan[];
  pegawai: Pegawai[];
  ref_unit: RefUnit[];
  riwayat_revisi: RiwayatRevisi[];
  ketidakhadiran: Ketidakhadiran[];
  hari_libur: HariLibur[];
  uji_pembayaran: UjiPembayaranRecord[];
}

export const INITIAL_REF_UNIT: RefUnit[] = [
  { kode_unit: 'SEKR', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Sekretariat', urutan: 1, aktif: true },
  { kode_unit: 'IRBAN1', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu I', urutan: 2, aktif: true },
  { kode_unit: 'IRBAN2', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu II', urutan: 3, aktif: true },
  { kode_unit: 'IRBAN3', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu III', urutan: 4, aktif: true },
  { kode_unit: 'IRBANSUS', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu Khusus', urutan: 5, aktif: true },
];

export const INITIAL_PEGAWAI: Pegawai[] = [
  { id_pegawai: '196810291990032005', jenis_id: 'NIP', nama: 'Enik Ruswati', nama_lengkap: 'Enik Ruswati , S.E., M.M., Ak., CA, CRA, CGCAE, CFrA, CGRE', jabatan: 'Inspektur Daerah', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Sekretariat', aktif: true },
  { id_pegawai: '197312231993011001', jenis_id: 'NIP', nama: 'Eka Dedy Anshariddin', nama_lengkap: 'Drs. Eka Dedy Anshariddin, M.Si.', jabatan: 'Sekretaris Inspektorat', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Sekretariat', aktif: true },
  { id_pegawai: '197804122003121004', jenis_id: 'NIP', nama: 'Budi Santoso', nama_lengkap: 'Budi Santoso, S.E., M.Si., Ak.', jabatan: 'Inspektur Pembantu I', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu I', aktif: true },
  { id_pegawai: '198506152010012011', jenis_id: 'NIP', nama: 'Siti Rahmawati', nama_lengkap: 'Siti Rahmawati, S.Ak., M.Ak.', jabatan: 'Auditor Ahli Madya', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu I', aktif: true },
  { id_pegawai: '200004182022011003', jenis_id: 'NIP', nama: 'Fery Hakim Burhanuddin', nama_lengkap: 'Fery Hakim Burhanuddin, A.Md.Ak.', jabatan: 'Auditor Terampil', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu I', aktif: true },
  { id_pegawai: '199103222015031002', jenis_id: 'NIP', nama: 'Andi Pratama', nama_lengkap: 'Andi Pratama, S.E.', jabatan: 'Auditor Ahli Muda', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu II', aktif: true },
  { id_pegawai: '199307092018012007', jenis_id: 'NIP', nama: 'Dewi Lestari', nama_lengkap: 'Dewi Lestari, S.Ak.', jabatan: 'Auditor Ahli Muda', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu II', aktif: true },
  { id_pegawai: '199502142019031006', jenis_id: 'NIP', nama: 'Rizky Ramadhan', nama_lengkap: 'Rizky Ramadhan, S.Kom.', jabatan: 'Pranata Komputer Ahli Pertama', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Sekretariat', aktif: true },
  { id_pegawai: '198911032014022008', jenis_id: 'NIP', nama: 'Nurul Hidayah', nama_lengkap: 'Nurul Hidayah, S.E.', jabatan: 'Auditor Ahli Muda', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu II', aktif: true },
  { id_pegawai: '198708252011011005', jenis_id: 'NIP', nama: 'Hendra Wijaya', nama_lengkap: 'Hendra Wijaya, S.T.', jabatan: 'Auditor Ahli Muda', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu III', aktif: true },
  { id_pegawai: '199605182020122009', jenis_id: 'NIP', nama: 'Fitriani', nama_lengkap: 'Fitriani, A.Md.', jabatan: 'Auditor Terampil', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu III', aktif: true },
  { id_pegawai: '198212102006041003', jenis_id: 'NIP', nama: 'Agus Salim', nama_lengkap: 'Agus Salim, S.Sos.', jabatan: 'PPUPD Ahli Madya', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu III', aktif: true },
  { id_pegawai: '199809012022012014', jenis_id: 'NIP', nama: 'Kartika Sari', nama_lengkap: 'Kartika Sari, S.Ak.', jabatan: 'Auditor Ahli Pertama', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu I', aktif: true },
  { id_pegawai: '198802202012121002', jenis_id: 'NIP', nama: 'Ahmad Fauzi', nama_lengkap: 'Ahmad Fauzi, S.E., Ak.', jabatan: 'Auditor Ahli Muda', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu II', aktif: true },
  { id_pegawai: '199204112016022003', jenis_id: 'NIP', nama: 'Rina Marlina', nama_lengkap: 'Rina Marlina, S.E.', jabatan: 'Auditor Ahli Muda', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu III', aktif: true },
  { id_pegawai: '199409282019031004', jenis_id: 'NIP', nama: 'Dimas Saputra', nama_lengkap: 'Dimas Saputra, S.T.', jabatan: 'Auditor Ahli Pertama', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu Khusus', aktif: true },
  { id_pegawai: '198603152010011007', jenis_id: 'NIP', nama: 'Wahyu Nugroho', nama_lengkap: 'Wahyu Nugroho, S.E., M.Ak.', jabatan: 'Inspektur Pembantu Khusus', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu Khusus', aktif: true },
  { id_pegawai: '199012042014032001', jenis_id: 'NIP', nama: 'Maya Puspita', nama_lengkap: 'Maya Puspita, S.E.', jabatan: 'Auditor Ahli Muda', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu Khusus', aktif: true },
  { id_pegawai: '199707172021011008', jenis_id: 'NIP', nama: 'Bayu Kurniawan', nama_lengkap: 'Bayu Kurniawan, S.Ak.', jabatan: 'Auditor Ahli Pertama', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu Khusus', aktif: true },
  { id_pegawai: '198405092009021001', jenis_id: 'NIP', nama: 'Taufik Hidayat', nama_lengkap: 'Taufik Hidayat, S.H.', jabatan: 'PPUPD Ahli Muda', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu II', aktif: true },
  { id_pegawai: '199911222023022004', jenis_id: 'NIP', nama: 'Nadia Putri', nama_lengkap: 'Nadia Putri, S.Tr.Ak.', jabatan: 'Auditor Ahli Pertama', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu I', aktif: true },
  // 2 personil non-PNS dengan NIK 16 digit (input manual sesuai PRD §4.1 & v1.2)
  { id_pegawai: '6474011203950001', jenis_id: 'NIK', nama: 'Muhammad Iqbal', nama_lengkap: 'Muhammad Iqbal, S.T.', jabatan: 'Tenaga Ahli Teknik Sipil', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Inspektorat Pembantu III', aktif: true },
  { id_pegawai: '6474025408980002', jenis_id: 'NIK', nama: 'Putri Ayu Lestari', nama_lengkap: 'Putri Ayu Lestari, S.Psi.', jabatan: 'Staf Pendukung Administrasi', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Sekretariat', aktif: true },
  // 1 pegawai nonaktif (tetap muncul di riwayat, tidak muncul di autocomplete)
  { id_pegawai: '197001151994031002', jenis_id: 'NIP', nama: 'H. Bambang Sutrisno', nama_lengkap: 'H. Bambang Sutrisno, S.Sos., M.Si.', jabatan: 'Auditor Ahli Madya (Pensiun)', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'Sekretariat', aktif: false },
];

function roleFor(idx: number, total: number): string {
  if (idx === 0) return 'Penanggung Jawab';
  if (idx === 1 && total >= 7) return 'Wakil Penanggung Jawab';
  if (idx === 2 && total >= 7) return 'Pengendali Teknis';
  if (idx === 1 && total < 7) return 'Pengendali Teknis';
  if (idx === 3 && total >= 7) return 'Ketua Tim';
  if (idx === 2 && total < 7) return 'Ketua Tim';
  return 'Anggota';
}

function makePenugasan(suratId: string, indices: number[], hari: number, customRoles?: string[]): Penugasan[] {
  return indices.map((pegIdx, idx) => {
    const p = INITIAL_PEGAWAI[pegIdx];
    return {
      id: `${suratId}-p${idx + 1}`,
      surat_id: suratId,
      id_pegawai: p.id_pegawai,
      nama_snapshot: p.nama_lengkap,
      peran: customRoles?.[idx] ?? roleFor(idx, indices.length),
      jumlah_hari: hari,
      urutan: idx + 1,
    };
  });
}

export function createInitialMockDb(): MockDb {
  const surat_tugas: MockSuratRecord[] = [
    // 5 surat dasar dari Lampiran B (file 4 versi asli 12 hari kerja sehingga upload file 4.1 memicu revisi!)
    {
      id: 'st-051',
      nomor_surat: '700/051-2026/ITDA.01',
      tahun: 2026,
      tanggal_terbit: '2026-03-16',
      perihal: 'Reviu Laporan Keuangan Pemerintah Daerah (LKPD) Tahun Anggaran 2025\npada Badan Pengelolaan Keuangan dan Aset Daerah Kota Bontang',
      tanggal_mulai: '2026-03-16',
      tanggal_selesai: '2026-03-31',
      satuan_hari: 'kerja',
      jumlah_hari: 12,
      revisi_ke: 0,
      sumber_input: 'pdf',
      unit_kerja: '',
      is_deleted: false,
      created_at: '2026-03-16T02:00:00.000Z',
      updated_at: '2026-03-16T02:00:00.000Z',
      deleted_at: '',
    },
    {
      id: 'st-077',
      nomor_surat: '700/077-2026/ITDA.01',
      tahun: 2026,
      tanggal_terbit: '2026-05-08',
      perihal: 'Evaluasi Akuntabilitas Kinerja Instansi Pemerintah (AKIP) Tahun 2026',
      tanggal_mulai: '2026-05-11',
      tanggal_selesai: '2026-05-26',
      satuan_hari: 'kerja',
      jumlah_hari: 12,
      revisi_ke: 0,
      sumber_input: 'pdf',
      unit_kerja: '',
      is_deleted: false,
      created_at: '2026-05-08T03:00:00.000Z',
      updated_at: '2026-05-08T03:00:00.000Z',
      deleted_at: '',
    },
    // Sintetis: Sabtu–Minggu saja (kalender) — TIDAK boleh bentrok dengan st-077 (hari kerja)!
    {
      id: 'st-081',
      nomor_surat: '700/081-2026/ITDA.01',
      tahun: 2026,
      tanggal_terbit: '2026-05-14',
      perihal: 'Pendampingan Pengawasan Akhir Pekan Kegiatan Pelayanan Publik Kota Bontang',
      tanggal_mulai: '2026-05-16',
      tanggal_selesai: '2026-05-17',
      satuan_hari: 'kalender',
      jumlah_hari: 2,
      revisi_ke: 0,
      sumber_input: 'manual',
      unit_kerja: '',
      is_deleted: false,
      created_at: '2026-05-14T04:00:00.000Z',
      updated_at: '2026-05-14T04:00:00.000Z',
      deleted_at: '',
    },
    {
      id: 'st-106',
      nomor_surat: '700/106-2026/ITDA.01',
      tahun: 2026,
      tanggal_terbit: '2026-07-09',
      perihal:
        'Monitoring dan Evaluasi Penerapan Manajemen Risiko Tahun 2026 pada:\n1. Sekretariat DPRD\n2. Badan Kepegawaian dan Pengembangan Sumber Daya Manusia\n3. Dinas Perpustakaan dan Kearsipan\n4. Dinas Ketahanan Pangan, Perikanan, dan Pertanian\n5. Dinas Pemadam Kebakaran dan Penyelamatan',
      tanggal_mulai: '2026-07-13',
      tanggal_selesai: '2026-07-24',
      satuan_hari: 'kerja',
      jumlah_hari: 10,
      revisi_ke: 0,
      sumber_input: 'pdf',
      unit_kerja: '',
      is_deleted: false,
      created_at: '2026-07-09T02:15:00.000Z',
      updated_at: '2026-07-09T02:15:00.000Z',
      deleted_at: '',
    },
    // Sintetis: Tumpang tindih nyata dengan st-106 (20–24 Jul 2026 = 5 hari kerja)
    // Demo override manual unit_kerja (tanpa WPJ)
    {
      id: 'st-112',
      nomor_surat: '700/112-2026/ITDA.01',
      tahun: 2026,
      tanggal_terbit: '2026-07-17',
      perihal: 'Audit Ketaatan Pengadaan Barang dan Jasa pada RSUD Taman Husada Bontang',
      tanggal_mulai: '2026-07-20',
      tanggal_selesai: '2026-07-28',
      satuan_hari: 'kerja',
      jumlah_hari: 7,
      revisi_ke: 0,
      sumber_input: 'manual',
      unit_kerja: 'Inspektorat Pembantu Khusus',
      is_deleted: false,
      created_at: '2026-07-17T06:00:00.000Z',
      updated_at: '2026-07-17T06:00:00.000Z',
      deleted_at: '',
    },
    {
      id: 'st-135',
      nomor_surat: '700/135-2026/ITDA.01',
      tahun: 2026,
      tanggal_terbit: '2026-08-31',
      perihal: 'Audit Kinerja Penyelenggaraan Infrastruktur Daerah Tahun Anggaran 2026\npada Dinas Pekerjaan Umum dan Penataan Ruang Kota Bontang',
      tanggal_mulai: '2026-08-26',
      tanggal_selesai: '2026-09-29',
      satuan_hari: 'kerja',
      jumlah_hari: 25,
      revisi_ke: 0,
      sumber_input: 'pdf',
      unit_kerja: '',
      is_deleted: false,
      created_at: '2026-08-31T01:30:00.000Z',
      updated_at: '2026-08-31T01:30:00.000Z',
      deleted_at: '',
    },
    {
      id: 'st-160',
      nomor_surat: '700/160-2026/ITDA.01',
      tahun: 2026,
      tanggal_terbit: '2026-10-02',
      perihal: 'Pemeriksaan Kepatuhan Pengelolaan Barang Milik Daerah Tahun 2026',
      tanggal_mulai: '2026-10-05',
      tanggal_selesai: '2026-10-14',
      satuan_hari: 'kerja',
      jumlah_hari: 8,
      revisi_ke: 0,
      sumber_input: 'pdf',
      unit_kerja: '',
      is_deleted: false,
      created_at: '2026-10-02T03:45:00.000Z',
      updated_at: '2026-10-02T03:45:00.000Z',
      deleted_at: '',
    },
    // Sintetis: Aktif hari ini (28–31 Des 2026) termasuk 1 NIK non-PNS (override manual unit_kerja)
    {
      id: 'st-245',
      nomor_surat: '700/245-2026/ITDA.01',
      tahun: 2026,
      tanggal_terbit: '2026-12-23',
      perihal: 'Stock Opname Kas dan Persediaan Akhir Tahun Anggaran 2026 pada Perangkat Daerah Kota Bontang',
      tanggal_mulai: '2026-12-28',
      tanggal_selesai: '2026-12-31',
      satuan_hari: 'kerja',
      jumlah_hari: 4,
      revisi_ke: 0,
      sumber_input: 'manual',
      unit_kerja: 'Inspektorat Pembantu I',
      is_deleted: false,
      created_at: '2026-12-23T05:00:00.000Z',
      updated_at: '2026-12-23T05:00:00.000Z',
      deleted_at: '',
    },
  ];

  const penugasan: Penugasan[] = [
    ...makePenugasan('st-051', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 12),
    ...makePenugasan('st-077', [0, 1, 2, 3, 4, 5, 6, 7, 8], 12),
    // st-081 (Sabtu-Minggu kalender) menggunakan Andi Pratama (5) & Rizky Ramadhan (7) yg juga di st-077 (kerja) -> TIDAK overlap
    ...makePenugasan('st-081', [5, 7, 22], 2, ['Ketua Tim', 'Anggota', 'Anggota']),
    ...makePenugasan('st-106', [0, 1, 3, 13, 14, 15, 4], 10),
    // st-112 tumpang tindih dengan st-106 untuk Fery Hakim (4) dan Ahmad Fauzi (13)
    ...makePenugasan('st-112', [16, 13, 4, 17, 21], 7, ['Pengendali Teknis', 'Ketua Tim', 'Anggota', 'Anggota', 'Anggota']),
    ...makePenugasan('st-135', [0, 2, 16, 5, 6, 4], 25),
    ...makePenugasan('st-160', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18], 8),
    // st-245 sedang berlangsung hari ini (29 Des 2026) termasuk Muhammad Iqbal (NIK)
    ...makePenugasan('st-245', [2, 5, 4, 19, 20, 21], 4, ['Pengendali Teknis', 'Ketua Tim', 'Anggota', 'Anggota', 'Anggota', 'Anggota']),
  ];

  return {
    surat_tugas,
    penugasan,
    pegawai: INITIAL_PEGAWAI.map((p) => ({ ...p, created_at: '2026-01-05T01:00:00.000Z', updated_at: '2026-01-05T01:00:00.000Z' })),
    ref_unit: INITIAL_REF_UNIT.map((u) => ({ ...u })),
    riwayat_revisi: [],
    ketidakhadiran: [
      {
        id: 'abs-demo-1',
        id_pegawai: '198506152010012011',
        kategori: 'cuti',
        jenis: 'Cuti Tahunan',
        tanggal_mulai: '2026-07-15',
        tanggal_selesai: '2026-07-16',
        nomor_referensi: '850/042/BKPSDM/2026',
        keterangan: 'Keperluan keluarga',
        created_at: '2026-07-10T02:00:00.000Z',
        updated_at: '2026-07-10T02:00:00.000Z',
      },
      {
        id: 'abs-demo-2',
        id_pegawai: '200004182022011003',
        kategori: 'dinas_luar',
        jenis: 'Dinas Luar Kota',
        tanggal_mulai: '2026-07-20',
        tanggal_selesai: '2026-07-21',
        nomor_referensi: '094/118/ITDA/2026',
        keterangan: 'Koordinasi BPKP Samarinda',
        created_at: '2026-07-14T03:00:00.000Z',
        updated_at: '2026-07-14T03:00:00.000Z',
      },
    ],
    hari_libur: [
      { tanggal: '2026-03-19', nama: 'Hari Suci Nyepi Tahun Baru Saka 1948', jenis: 'libur_nasional', created_at: '2026-01-05T01:00:00.000Z' },
      { tanggal: '2026-05-14', nama: 'Kenaikan Yesus Kristus', jenis: 'libur_nasional', created_at: '2026-01-05T01:00:00.000Z' },
    ],
    uji_pembayaran: [],
  };
}
