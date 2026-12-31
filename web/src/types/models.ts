export type JenisId = 'NIP' | 'NIK';
export type SatuanHari = 'kerja' | 'kalender';
export type SumberInput = 'pdf' | 'manual' | 'impor';

export interface SuratTugas {
  id: string;
  nomor_surat: string;
  tahun: number;
  tanggal_terbit: string; // YYYY-MM-DD
  perihal: string;
  tanggal_mulai: string; // YYYY-MM-DD
  tanggal_selesai: string; // YYYY-MM-DD
  satuan_hari: SatuanHari;
  jumlah_hari: number;
  revisi_ke: number;
  sumber_input: SumberInput;
  unit_kerja?: string;
  is_deleted?: boolean;
  created_at?: string;
  updated_at: string;
  deleted_at?: string;
}

export interface SuratTugasAdmin extends SuratTugas {
  riwayat_revisi: RiwayatRevisi[];
}

export interface Penugasan {
  id: string;
  surat_id: string;
  id_pegawai: string; // 16-digit NIK or 18-digit NIP (or opaque key when masked)
  nama_snapshot: string;
  peran: string;
  jumlah_hari: number;
  urutan: number;
}

export interface Pegawai {
  id_pegawai: string;
  jenis_id: JenisId;
  nama: string; // Tanpa gelar
  nama_lengkap: string; // Dengan gelar
  jabatan: string;
  perangkat_daerah: string;
  unit_kerja: string; // Eselon 3: Bidang, Bagian, Irban, Sekretariat
  aktif: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface RefUnit {
  kode_unit: string;
  perangkat_daerah: string;
  unit_kerja: string;
  urutan: number;
  aktif: boolean;
}

export interface RiwayatRevisi {
  id: string;
  surat_id: string;
  revisi_ke: number;
  snapshot_json: string;
  diganti_pada: string;
}

export interface DashboardData {
  masked: boolean;
  tahun_tersedia: number[];
  surat: SuratTugas[];
  penugasan: Penugasan[];
  pegawai: Pegawai[];
  ref_unit: RefUnit[];
}

/**
 * Compact array-of-arrays payload (PRD §8 note).
 * PDF surat tugas hanya dibaca di browser (tidak disimpan ke Google Drive).
 * Trailing tuple elements are optional for backward compatibility with older GAS deployments.
 */
export interface DashboardCompactPayload {
  v: 1;
  masked: boolean;
  tahun_tersedia: number[];
  surat: [
    id: string,
    nomor_surat: string,
    tahun: number,
    tanggal_terbit: string,
    perihal: string,
    tanggal_mulai: string,
    tanggal_selesai: string,
    satuan_hari: SatuanHari,
    jumlah_hari: number,
    revisi_ke: number,
    sumber_input: SumberInput,
    updated_at: string,
    unit_kerja?: string
  ][];
  penugasan: [
    id: string,
    surat_id: string,
    id_pegawai: string,
    nama_snapshot: string,
    peran: string,
    jumlah_hari: number,
    urutan: number
  ][];
  pegawai: [
    id_pegawai: string,
    jenis_id: JenisId,
    nama: string,
    nama_lengkap: string,
    jabatan: string,
    perangkat_daerah: string,
    aktif: boolean,
    unit_kerja?: string
  ][];
  ref_unit: [
    kode_unit: string,
    unit_kerja: string,
    urutan: number,
    aktif: boolean,
    perangkat_daerah?: string
  ][];
}

export interface ApiError {
  code: string;
  message: string;
  existing?: {
    surat: SuratTugas;
    penugasan: Penugasan[];
  };
}

export interface ApiResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: ApiError;
}

export interface SuratInputPersonil {
  id_pegawai: string;
  jenis_id?: JenisId | '';
  nama_snapshot: string;
  peran: string;
  jumlah_hari: number;
  urutan: number;
}

export interface SuratInputPayload {
  id?: string;
  nomor_surat: string;
  tahun: number;
  tanggal_terbit: string;
  perihal: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  satuan_hari: SatuanHari;
  jumlah_hari: number;
  sumber_input: SumberInput;
  unit_kerja?: string;
  personil: SuratInputPersonil[];
}

export interface LoginResult {
  token: string;
  exp: number;
}

export interface SaveSuratResult {
  id: string;
  nomor_surat: string;
  revisi_ke: number;
}

export interface OverlapCase {
  id: string;
  id_pegawai: string;
  nama_pegawai: string;
  surat_a_id: string;
  nomor_a: string;
  perihal_a: string;
  surat_b_id: string;
  nomor_b: string;
  perihal_b: string;
  tanggal_irisan: string[];
  irisan_mulai: string;
  irisan_selesai: string;
  jumlah_hari_irisan: number;
}

export interface OverlapIndex {
  cases: OverlapCase[];
  bySuratId: Map<string, OverlapCase[]>;
  byPegawaiId: Map<string, OverlapCase[]>;
  overlappingSuratIds: Set<string>;
}

export interface PegawaiSyncAnomaly {
  row?: number;
  id_pegawai: string;
  nama: string;
  jenis: 'INVALID_ID' | 'DUPLICATE_ID' | 'MISSING_NAME';
  message: string;
}

export interface SyncMasterPegawaiServerResult {
  total_pegawai: number;
  aktif_pegawai: number;
  total_unit: number;
  anomalies: PegawaiSyncAnomaly[];
  synced_at: string;
  server_cache_cleared: boolean;
}

export interface SyncMasterPegawaiResult extends SyncMasterPegawaiServerResult {
  added_count: number;
  removed_count: number;
  updated_count: number;
  notice?: string;
}

export interface AddPegawaiInput {
  id_pegawai: string;
  jenis_id?: JenisId;
  nama: string;
  nama_lengkap: string;
  jabatan?: string;
  unit?: string;
}

export interface BulkAddPegawaiResult {
  added: Pegawai[];
  skipped: string[];
  errors: { id_pegawai: string; message: string }[];
}

export type KategoriKetidakhadiran = 'cuti' | 'dinas_luar';

export interface Ketidakhadiran {
  id: string;
  id_pegawai: string;
  kategori: KategoriKetidakhadiran;
  jenis: string;
  tanggal_mulai: string; // YYYY-MM-DD
  tanggal_selesai: string; // YYYY-MM-DD
  nomor_referensi: string;
  keterangan: string;
  created_at?: string;
  updated_at?: string;
}

export type JenisHariLibur = 'libur_nasional' | 'cuti_bersama';

export interface HariLibur {
  tanggal: string; // YYYY-MM-DD
  nama: string;
  jenis: JenisHariLibur;
  created_at?: string;
}

export type StatusUjiPembayaran = 'belum_diuji' | 'draft' | 'dibayar';
export type DateOverrideAction = 'pay' | 'deduct';

export interface UjiPersonilSnapshot {
  id_pegawai: string;
  nama_snapshot: string;
  peran: string;
  hari_bruto: number;
  hari_kalender: number;
  potong_libur: number;
  potong_tumpang_tindih: number;
  potong_cuti: number;
  potong_dinas_luar: number;
  potong_manual: number;
  hari_netto: number;
  terkena_cap: boolean;
  tanggal_dibayar: string[];
  overrides: Record<string, DateOverrideAction>;
  catatan_personil?: string;
}

export interface UjiPembayaranDetail {
  personil: UjiPersonilSnapshot[];
}

export interface UjiPembayaranRecord {
  surat_id: string;
  nomor_surat: string;
  status: 'draft' | 'dibayar';
  tanggal_bayar: string; // YYYY-MM-DD or ''
  catatan: string;
  detail: UjiPembayaranDetail;
  updated_at: string;
}

export interface AdminPembayaranData {
  ketidakhadiran: Ketidakhadiran[];
  hari_libur: HariLibur[];
  uji_pembayaran: UjiPembayaranRecord[];
}
