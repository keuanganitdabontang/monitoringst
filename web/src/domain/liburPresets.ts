import type { HariLibur } from '../types/models';

export const JENIS_CUTI_OPTIONS = [
  'Cuti Tahunan',
  'Cuti Sakit',
  'Cuti Melahirkan',
  'Cuti Alasan Penting',
  'Cuti Besar',
  'Cuti di Luar Tanggungan Negara',
  'Izin',
] as const;

/**
 * Daftar referensi Hari Libur Nasional & Cuti Bersama Indonesia 2026.
 * Admin tetap dapat menambah, mengubah, atau menghapus tanggal sesuai SKB 3 Menteri terbaru.
 */
export const LIBUR_NASIONAL_2026: Omit<HariLibur, 'created_at'>[] = [
  { tanggal: '2026-01-01', nama: 'Tahun Baru 2026 Masehi', jenis: 'libur_nasional' },
  { tanggal: '2026-01-16', nama: 'Isra Mikraj Nabi Muhammad SAW', jenis: 'libur_nasional' },
  { tanggal: '2026-02-16', nama: 'Cuti Bersama Tahun Baru Imlek', jenis: 'cuti_bersama' },
  { tanggal: '2026-02-17', nama: 'Tahun Baru Imlek 2577 Kongzili', jenis: 'libur_nasional' },
  { tanggal: '2026-03-18', nama: 'Cuti Bersama Hari Suci Nyepi', jenis: 'cuti_bersama' },
  { tanggal: '2026-03-19', nama: 'Hari Suci Nyepi Tahun Baru Saka 1948', jenis: 'libur_nasional' },
  { tanggal: '2026-03-20', nama: 'Cuti Bersama Idul Fitri 1447 H', jenis: 'cuti_bersama' },
  { tanggal: '2026-03-21', nama: 'Hari Raya Idul Fitri 1447 H', jenis: 'libur_nasional' },
  { tanggal: '2026-03-22', nama: 'Hari Raya Idul Fitri 1447 H (Hari ke-2)', jenis: 'libur_nasional' },
  { tanggal: '2026-03-23', nama: 'Cuti Bersama Idul Fitri 1447 H', jenis: 'cuti_bersama' },
  { tanggal: '2026-03-24', nama: 'Cuti Bersama Idul Fitri 1447 H', jenis: 'cuti_bersama' },
  { tanggal: '2026-04-03', nama: 'Wafat Yesus Kristus', jenis: 'libur_nasional' },
  { tanggal: '2026-04-05', nama: 'Kebangkitan Yesus Kristus (Paskah)', jenis: 'libur_nasional' },
  { tanggal: '2026-05-01', nama: 'Hari Buruh Internasional', jenis: 'libur_nasional' },
  { tanggal: '2026-05-14', nama: 'Kenaikan Yesus Kristus', jenis: 'libur_nasional' },
  { tanggal: '2026-05-15', nama: 'Cuti Bersama Kenaikan Yesus Kristus', jenis: 'cuti_bersama' },
  { tanggal: '2026-05-27', nama: 'Hari Raya Idul Adha 1447 H', jenis: 'libur_nasional' },
  { tanggal: '2026-05-28', nama: 'Cuti Bersama Idul Adha 1447 H', jenis: 'cuti_bersama' },
  { tanggal: '2026-05-31', nama: 'Hari Raya Waisak 2570 BE', jenis: 'libur_nasional' },
  { tanggal: '2026-06-01', nama: 'Hari Lahir Pancasila', jenis: 'libur_nasional' },
  { tanggal: '2026-06-16', nama: 'Tahun Baru Islam 1448 H', jenis: 'libur_nasional' },
  { tanggal: '2026-08-17', nama: 'Hari Kemerdekaan RI ke-81', jenis: 'libur_nasional' },
  { tanggal: '2026-08-25', nama: 'Maulid Nabi Muhammad SAW', jenis: 'libur_nasional' },
  { tanggal: '2026-12-24', nama: 'Cuti Bersama Hari Raya Natal', jenis: 'cuti_bersama' },
  { tanggal: '2026-12-25', nama: 'Hari Raya Natal', jenis: 'libur_nasional' },
];
