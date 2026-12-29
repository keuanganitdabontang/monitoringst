import { describe, expect, it } from 'vitest';
import type { Pegawai, Penugasan, SuratTugas } from '../../types/models';
import { computeOverlaps } from '../overlap';
import { computeBerandaStats, computeDetailPersonil, computeRekapPersonil } from '../rekap';

const pegawai: Pegawai[] = [
  {
    id_pegawai: '200004182022011003',
    jenis_id: 'NIP',
    nama: 'Fery Hakim Burhanuddin',
    nama_lengkap: 'Fery Hakim Burhanuddin, A.Md.Ak.',
    jabatan: 'Auditor',
    unit: 'Inspektorat Pembantu I',
    aktif: true,
  },
];

const surats: SuratTugas[] = [
  {
    id: 's1',
    nomor_surat: '700/106-2026/ITDA.01',
    tahun: 2026,
    tanggal_terbit: '2026-07-09',
    perihal: 'Monev MR',
    tanggal_mulai: '2026-07-13', // Mon
    tanggal_selesai: '2026-07-24', // Fri (10 kerja)
    satuan_hari: 'kerja',
    jumlah_hari: 10,
    revisi_ke: 0,
    sumber_input: 'pdf',
    updated_at: '2026-07-09T00:00:00Z',
  },
  {
    id: 's2',
    nomor_surat: '700/112-2026/ITDA.01',
    tahun: 2026,
    tanggal_terbit: '2026-07-17',
    perihal: 'Audit Tematik',
    tanggal_mulai: '2026-07-20', // Mon
    tanggal_selesai: '2026-07-28', // Tue (7 kerja; overlaps 5 kerja: Jul 20-24)
    satuan_hari: 'kerja',
    jumlah_hari: 7,
    revisi_ke: 0,
    sumber_input: 'manual',
    updated_at: '2026-07-17T00:00:00Z',
  },
];

const penugasans: Penugasan[] = [
  {
    id: 'p1',
    surat_id: 's1',
    id_pegawai: '200004182022011003',
    nama_snapshot: 'Fery Hakim Burhanuddin, A.Md.Ak.',
    peran: 'Anggota',
    jumlah_hari: 10,
    urutan: 1,
  },
  {
    id: 'p2',
    surat_id: 's2',
    id_pegawai: '200004182022011003',
    nama_snapshot: 'Fery Hakim Burhanuddin, A.Md.Ak.',
    peran: 'Ketua Tim',
    jumlah_hari: 7,
    urutan: 1,
  },
];

describe('computeRekapPersonil (PRD §10 criterion #5)', () => {
  it('does NOT double-count overlapping active days in jumlah_hari_tugas', () => {
    const overlapIndex = computeOverlaps(surats, penugasans, pegawai);
    const rekap = computeRekapPersonil(surats, penugasans, pegawai, overlapIndex, {
      periode: { mulai: '2026-01-01', selesai: '2026-12-31' },
    });
    expect(rekap).toHaveLength(1);
    // 10 + 7 - 5 irisan = 12 hari aktif unik (Jul 13-17, 20-24, 27-28)
    expect(rekap[0].jumlah_surat).toBe(2);
    expect(rekap[0].jumlah_hari_tugas).toBe(12);
    expect(rekap[0].jumlah_tumpang_tindih).toBe(1);
  });

  it('clips assignment days to the selected period boundary', () => {
    const overlapIndex = computeOverlaps(surats, penugasans, pegawai);
    const rekap = computeRekapPersonil(surats, penugasans, pegawai, overlapIndex, {
      periode: { mulai: '2026-07-13', selesai: '2026-07-22' },
    });
    // Mon 13-Fri 17 (5) + Mon 20-Wed 22 (3) = 8 hari unik
    expect(rekap[0].jumlah_hari_tugas).toBe(8);
  });

  it('computes beranda active-today count accurately', () => {
    const overlapIndex = computeOverlaps(surats, penugasans, pegawai);
    const statsWeekday = computeBerandaStats(
      surats,
      penugasans,
      pegawai,
      overlapIndex,
      '2026-07-21', // Selasa
      { mulai: '2026-01-01', selesai: '2026-12-31' }
    );
    expect(statsWeekday.sedang_bertugas_hari_ini).toBe(1);
    expect(statsWeekday.jumlah_tumpang_tindih).toBe(1);

    const statsWeekend = computeBerandaStats(
      surats,
      penugasans,
      pegawai,
      overlapIndex,
      '2026-07-18', // Sabtu
      { mulai: '2026-01-01', selesai: '2026-12-31' }
    );
    expect(statsWeekend.sedang_bertugas_hari_ini).toBe(0);
  });

  it('builds detail personil history with overlap counterpart and annual union', () => {
    const overlapIndex = computeOverlaps(surats, penugasans, pegawai);
    const detail = computeDetailPersonil('200004182022011003', surats, penugasans, overlapIndex);
    expect(detail.riwayat).toHaveLength(2);
    expect(detail.riwayat[0].overlaps[0].lawan_nomor).toBe('700/106-2026/ITDA.01');
    expect(detail.ringkasanTahunan[0].jumlah_hari_tugas).toBe(12);
  });
});
