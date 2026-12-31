/**
 * Config.gs — Konfigurasi terpusat berbasis Script Properties.
 * Tidak ada ID akun maupun ID Spreadsheet yang ditulis di kode.
 * File PDF surat tugas hanya dibaca di browser (pdf.js) dan tidak disimpan ke Google Drive.
 */

var SHEET_NAMES = {
  SURAT: 'surat_tugas',
  PENUGASAN: 'penugasan',
  PEGAWAI: 'pegawai',
  REF_UNIT: 'ref_unit',
  RIWAYAT: 'riwayat_revisi',
  KETIDAKHADIRAN: 'ketidakhadiran',
  HARI_LIBUR: 'hari_libur',
  UJI_PEMBAYARAN: 'uji_pembayaran',
  VALIDASI: '_validasi',
};

var HEADERS = {
  surat_tugas: [
    'id',
    'nomor_surat',
    'tahun',
    'tanggal_terbit',
    'perihal',
    'tanggal_mulai',
    'tanggal_selesai',
    'satuan_hari',
    'jumlah_hari',
    'revisi_ke',
    'sumber_input',
    'is_deleted',
    'created_at',
    'updated_at',
    'deleted_at',
    'unit_kerja',
  ],
  penugasan: [
    'id',
    'surat_id',
    'id_pegawai',
    'nama_snapshot',
    'peran',
    'jumlah_hari',
    'urutan',
  ],
  pegawai: [
    'id_pegawai',
    'jenis_id',
    'nama',
    'nama_lengkap',
    'jabatan',
    'perangkat_daerah',
    'unit_kerja',
    'aktif',
    'created_at',
    'updated_at',
  ],
  ref_unit: ['kode_unit', 'perangkat_daerah', 'unit_kerja', 'urutan', 'aktif'],
  riwayat_revisi: [
    'id',
    'surat_id',
    'revisi_ke',
    'snapshot_json',
    'diganti_pada',
  ],
  ketidakhadiran: [
    'id',
    'id_pegawai',
    'kategori',
    'jenis',
    'tanggal_mulai',
    'tanggal_selesai',
    'nomor_referensi',
    'keterangan',
    'created_at',
    'updated_at',
  ],
  hari_libur: ['tanggal', 'nama', 'jenis', 'created_at'],
  uji_pembayaran: [
    'surat_id',
    'nomor_surat',
    'status',
    'tanggal_bayar',
    'catatan',
    'detail_json',
    'updated_at',
  ],
  _validasi: ['waktu_cek', 'tingkat', 'sheet', 'baris', 'kolom', 'kode', 'pesan', 'nilai'],
};

var CONSTANTS = {
  TIMEZONE: 'Asia/Jakarta',
  CACHE_TTL_SEC: 600, // 10 menit
  CACHE_CHUNK_SIZE: 90000, // <= 90 KB aman di bawah batas 100 KB CacheService
  CACHE_INDEX_KEY: 'DASH_CACHE_INDEX_V1',
  TOKEN_TTL_MS: 8 * 60 * 60 * 1000, // 8 jam
  LOCKOUT_MAX_ATTEMPTS: 5,
  LOCKOUT_DURATION_SEC: 15 * 60, // 15 menit
  LOCKOUT_KEY: 'ADMIN_PIN_LOCKOUT_V1',
};

function getProp_(key, required) {
  var val = PropertiesService.getScriptProperties().getProperty(key);
  if (required && (!val || String(val).trim() === '')) {
    throw new Error('Script Property wajib belum diisi: ' + key);
  }
  return val ? String(val).trim() : '';
}

function getSpreadsheet_() {
  var id = getProp_('SPREADSHEET_ID', true);
  return SpreadsheetApp.openById(id);
}

function isMaskIdentitasPublic_() {
  return getProp_('MASK_IDENTITAS_PUBLIC', false).toLowerCase() === 'true';
}
