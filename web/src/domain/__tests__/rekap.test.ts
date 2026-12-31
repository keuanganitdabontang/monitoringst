import { describe, expect, it } from 'vitest';
import type { Pegawai, Penugasan, SuratTugas } from '../../types/models';
import { computeOverlaps } from '../overlap';
import {
  computeBerandaStats,
  computeDetailPersonil,
  computeRekapPersonil,
  computeStatistik,
  UNASSIGNED_UNIT_KERJA,
} from '../rekap';

const pegawai: Pegawai[] = [
  {
    id_pegawai: '200004182022011003',
    jenis_id: 'NIP',
    nama: 'Fery Hakim Burhanuddin',
    nama_lengkap: 'Fery Hakim Burhanuddin, A.Md.Ak.',
    jabatan: 'Auditor',
    perangkat_daerah: 'Inspektorat Daerah',
    unit_kerja: 'Inspektorat Pembantu I',
    aktif: true,
  },
  {
    id_pegawai: '197312231993011001',
    jenis_id: 'NIP',
    nama: 'Eka Dedy Anshariddin',
    nama_lengkap: 'Drs. Eka Dedy Anshariddin, M.Si.',
    jabatan: 'Sekretaris',
    perangkat_daerah: 'Inspektorat Daerah',
    unit_kerja: 'Sekretariat',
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
    unit_kerja: '',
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
    unit_kerja: '',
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
  it('does NOT double-count overlapping active days in jumlah_hari_tugas, while jumlah_hari_aktual counts all overlaps', () => {
    const overlapIndex = computeOverlaps(surats, penugasans, pegawai);
    const rekap = computeRekapPersonil(surats, penugasans, pegawai, overlapIndex, {
      periode: { mulai: '2026-01-01', selesai: '2026-12-31' },
      onlyWithAssignment: true,
    });
    expect(rekap).toHaveLength(1);
    // 10 + 7 - 5 irisan = 12 hari aktif unik (Jul 13-17, 20-24, 27-28); aktual = 10 + 7 = 17
    expect(rekap[0].jumlah_surat).toBe(2);
    expect(rekap[0].jumlah_hari_tugas).toBe(12);
    expect(rekap[0].jumlah_hari_aktual).toBe(17);
    expect(rekap[0].jumlah_tumpang_tindih).toBe(1);
  });

  it('clips assignment days to the selected period boundary and caps aktual at pg.jumlah_hari', () => {
    const overlapIndex = computeOverlaps(surats, penugasans, pegawai);
    const rekap = computeRekapPersonil(surats, penugasans, pegawai, overlapIndex, {
      periode: { mulai: '2026-07-13', selesai: '2026-07-22' },
      onlyWithAssignment: true,
    });
    // Mon 13-Fri 17 (5) + Mon 20-Wed 22 (3) = 8 hari unik; s1 clipped=8, s2 clipped=3 -> aktual=11
    expect(rekap[0].jumlah_hari_tugas).toBe(8);
    expect(rekap[0].jumlah_hari_aktual).toBe(11);

    // Cap test: pg.jumlah_hari smaller than date span (3 vs 10)
    const cappedPenugasan: Penugasan[] = [{ ...penugasans[0], jumlah_hari: 3 }];
    const rekapCap = computeRekapPersonil([surats[0]], cappedPenugasan, pegawai, overlapIndex, {
      periode: { mulai: '2026-01-01', selesai: '2026-12-31' },
      onlyWithAssignment: true,
    });
    expect(rekapCap[0].jumlah_hari_aktual).toBe(3);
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

  it('computes Statistik: single-series perBulan, Top 10 Hari Aktual vs Hari Unik, and suratPerUnitKerja (manual > WPJ > unassigned last)', () => {
    const statSurats: SuratTugas[] = [
      // s-wpj: no manual override, has WPJ Eka Dedy (Sekretariat)
      {
        ...surats[0],
        id: 's-wpj',
        nomor_surat: '700/201-2026/ITDA.01',
        unit_kerja: '',
      },
      // s-override: has WPJ Eka Dedy (Sekretariat), but overridden manually to Irban II
      {
        ...surats[1],
        id: 's-override',
        nomor_surat: '700/202-2026/ITDA.01',
        unit_kerja: 'Inspektorat Pembantu II',
      },
      // s-none: no WPJ and no manual override -> Lainnya / Belum Ditentukan (must be last)
      {
        ...surats[0],
        id: 's-none',
        nomor_surat: '700/203-2026/ITDA.01',
        tanggal_mulai: '2026-08-03',
        tanggal_selesai: '2026-08-07',
        jumlah_hari: 5,
        unit_kerja: '',
      },
      // s-irban2: override manual so Irban II has 2 surats (ahead of Sekretariat=1)
      {
        ...surats[0],
        id: 's-irban2',
        nomor_surat: '700/204-2026/ITDA.01',
        tanggal_mulai: '2026-09-07',
        tanggal_selesai: '2026-09-11',
        jumlah_hari: 5,
        unit_kerja: 'Inspektorat Pembantu II',
      },
    ];
    const statPenugasan: Penugasan[] = [
      { id: 'sp1', surat_id: 's-wpj', id_pegawai: '197312231993011001', nama_snapshot: 'Drs. Eka Dedy Anshariddin, M.Si.', peran: 'Wakil Penanggung Jawab', jumlah_hari: 10, urutan: 1 },
      { id: 'sp2', surat_id: 's-override', id_pegawai: '197312231993011001', nama_snapshot: 'Drs. Eka Dedy Anshariddin, M.Si.', peran: 'WPJ', jumlah_hari: 7, urutan: 1 },
      { id: 'sp3', surat_id: 's-none', id_pegawai: '200004182022011003', nama_snapshot: 'Fery Hakim Burhanuddin, A.Md.Ak.', peran: 'Anggota', jumlah_hari: 5, urutan: 1 },
      { id: 'sp4', surat_id: 's-irban2', id_pegawai: '200004182022011003', nama_snapshot: 'Fery Hakim Burhanuddin, A.Md.Ak.', peran: 'Ketua Tim', jumlah_hari: 5, urutan: 1 },
    ];
    const ov = computeOverlaps(statSurats, statPenugasan, pegawai);
    const stat = computeStatistik(statSurats, statPenugasan, pegawai, ov, 2026);

    expect(stat.perBulan).toHaveLength(12);
    expect(Object.keys(stat.perBulan[0])).toEqual(['bulan', 'jumlahSurat']);
    expect(stat.perBulan[6].jumlahSurat).toBe(2); // Jul: s-wpj, s-override
    expect(stat.topPersonilByHariAktual[0].id_pegawai).toBe('197312231993011001');
    expect(stat.topPersonilByHariAktual[0].hariAktual).toBe(17);
    expect(stat.topPersonilByHariAktual[0].hariUnik).toBe(12);
    expect(stat.suratPerUnitKerja).toEqual([
      { unitKerja: 'Inspektorat Pembantu II', jumlahSurat: 2, isUnassigned: false },
      { unitKerja: 'Sekretariat', jumlahSurat: 1, isUnassigned: false },
      { unitKerja: UNASSIGNED_UNIT_KERJA, jumlahSurat: 1, isUnassigned: true },
    ]);
    expect('distribusiPeran' in stat).toBe(false);
  });
});
