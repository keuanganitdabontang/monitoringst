import type { DashboardCompactPayload, DashboardData } from '../types/models';

export function encodeDashboardCompact(data: DashboardData): DashboardCompactPayload {
  return {
    v: 1,
    masked: data.masked,
    tahun_tersedia: data.tahun_tersedia,
    surat: data.surat.map((s) => [
      s.id,
      s.nomor_surat,
      s.tahun,
      s.tanggal_terbit,
      s.perihal,
      s.tanggal_mulai,
      s.tanggal_selesai,
      s.satuan_hari,
      s.jumlah_hari,
      s.revisi_ke,
      s.sumber_input,
      s.updated_at,
    ]),
    penugasan: data.penugasan.map((p) => [
      p.id,
      p.surat_id,
      p.id_pegawai,
      p.nama_snapshot,
      p.peran,
      p.jumlah_hari,
      p.urutan,
    ]),
    pegawai: data.pegawai.map((pg) => [
      pg.id_pegawai,
      pg.jenis_id,
      pg.nama,
      pg.nama_lengkap,
      pg.jabatan,
      pg.unit,
      pg.aktif,
    ]),
    ref_unit: data.ref_unit.map((u) => [u.kode_unit, u.nama_unit, u.urutan, u.aktif]),
  };
}

export function decodeDashboardCompact(payload: DashboardCompactPayload): DashboardData {
  return {
    masked: Boolean(payload.masked),
    tahun_tersedia: payload.tahun_tersedia ?? [],
    surat: (payload.surat ?? []).map((row) => ({
      id: String(row[0]),
      nomor_surat: String(row[1]),
      tahun: Number(row[2]),
      tanggal_terbit: String(row[3]),
      perihal: String(row[4]),
      tanggal_mulai: String(row[5]),
      tanggal_selesai: String(row[6]),
      satuan_hari: row[7] === 'kalender' ? 'kalender' : 'kerja',
      jumlah_hari: Number(row[8]),
      revisi_ke: Number(row[9] ?? 0),
      sumber_input: row[10] ?? 'manual',
      updated_at: String(row[11] ?? ''),
    })),
    penugasan: (payload.penugasan ?? []).map((row) => ({
      id: String(row[0]),
      surat_id: String(row[1]),
      id_pegawai: String(row[2]),
      nama_snapshot: String(row[3]),
      peran: String(row[4]),
      jumlah_hari: Number(row[5]),
      urutan: Number(row[6]),
    })),
    pegawai: (payload.pegawai ?? []).map((row) => ({
      id_pegawai: String(row[0]),
      jenis_id: row[1] === 'NIK' ? 'NIK' : 'NIP',
      nama: String(row[2]),
      nama_lengkap: String(row[3]),
      jabatan: String(row[4] ?? ''),
      unit: String(row[5] ?? ''),
      aktif: Boolean(row[6]),
    })),
    ref_unit: (payload.ref_unit ?? []).map((row) => ({
      kode_unit: String(row[0] ?? ''),
      nama_unit: String(row[1]),
      urutan: Number(row[2] ?? 0),
      aktif: Boolean(row[3]),
    })),
  };
}
