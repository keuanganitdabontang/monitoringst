import { describe, expect, it } from 'vitest';
import type { Penugasan, SuratTugas } from '../../types/models';
import { computeOverlaps, detectDraftOverlaps } from '../overlap';

const baseSurat = (overrides: Partial<SuratTugas>): SuratTugas => ({
  id: 's1',
  nomor_surat: '700/001-2026/ITDA.01',
  tahun: 2026,
  tanggal_terbit: '2026-05-01',
  perihal: 'Tugas uji',
  tanggal_mulai: '2026-05-11',
  tanggal_selesai: '2026-05-15',
  satuan_hari: 'kerja',
  jumlah_hari: 5,
  revisi_ke: 0,
  sumber_input: 'manual',
  updated_at: '2026-05-01T00:00:00Z',
  ...overrides,
});

const pg = (surat_id: string, id_pegawai: string, nama = 'Auditor A'): Penugasan => ({
  id: `${surat_id}-${id_pegawai}`,
  surat_id,
  id_pegawai,
  nama_snapshot: nama,
  peran: 'Anggota',
  jumlah_hari: 5,
  urutan: 1,
});

describe('computeOverlaps (PRD §10 criterion #4)', () => {
  it('detects 1-workday overlap', () => {
    const s1 = baseSurat({ id: 's1', nomor_surat: 'A', tanggal_mulai: '2026-05-11', tanggal_selesai: '2026-05-15' });
    const s2 = baseSurat({ id: 's2', nomor_surat: 'B', tanggal_mulai: '2026-05-15', tanggal_selesai: '2026-05-20' });
    const res = computeOverlaps([s1, s2], [pg('s1', '199001012020011001'), pg('s2', '199001012020011001')]);
    expect(res.cases).toHaveLength(1);
    expect(res.cases[0].jumlah_hari_irisan).toBe(1);
    expect(res.cases[0].tanggal_irisan).toEqual(['2026-05-15']);
  });

  it('does NOT flag overlap between kerja (Mon-Fri) and kalender weekend-only (Sat-Sun)', () => {
    const sKerja = baseSurat({
      id: 's1',
      nomor_surat: 'KERJA',
      tanggal_mulai: '2026-05-11', // Mon
      tanggal_selesai: '2026-05-26', // Tue
      satuan_hari: 'kerja',
      jumlah_hari: 12,
    });
    const sWeekend = baseSurat({
      id: 's2',
      nomor_surat: 'WEEKEND',
      tanggal_mulai: '2026-05-16', // Sat
      tanggal_selesai: '2026-05-17', // Sun
      satuan_hari: 'kalender',
      jumlah_hari: 2,
    });
    const res = computeOverlaps(
      [sKerja, sWeekend],
      [pg('s1', '199001012020011001'), pg('s2', '199001012020011001')]
    );
    expect(res.cases).toHaveLength(0);
    expect(res.overlappingSuratIds.size).toBe(0);
  });

  it('does NOT flag adjacent non-overlapping ranges', () => {
    const s1 = baseSurat({ id: 's1', tanggal_mulai: '2026-05-11', tanggal_selesai: '2026-05-15' });
    const s2 = baseSurat({ id: 's2', tanggal_mulai: '2026-05-18', tanggal_selesai: '2026-05-22' });
    const res = computeOverlaps([s1, s2], [pg('s1', '199001012020011001'), pg('s2', '199001012020011001')]);
    expect(res.cases).toHaveLength(0);
  });

  it('ignores soft-deleted letters', () => {
    const s1 = baseSurat({ id: 's1', tanggal_mulai: '2026-05-11', tanggal_selesai: '2026-05-15' });
    const s2 = baseSurat({
      id: 's2',
      tanggal_mulai: '2026-05-12',
      tanggal_selesai: '2026-05-14',
      is_deleted: true,
    });
    const res = computeOverlaps([s1, s2], [pg('s1', '199001012020011001'), pg('s2', '199001012020011001')]);
    expect(res.cases).toHaveLength(0);
  });

  it('excludes itself when checking draft overlap during revision or edit', () => {
    const s1 = baseSurat({
      id: 's1',
      nomor_surat: '700/051-2026/ITDA.01',
      tanggal_mulai: '2026-03-16',
      tanggal_selesai: '2026-03-31',
      satuan_hari: 'kerja',
      jumlah_hari: 12,
    });
    const draft = {
      nomor_surat: '700/051-2026/ITDA.01',
      tahun: 2026,
      tanggal_terbit: '2026-03-16',
      perihal: 'Revisi kalender',
      tanggal_mulai: '2026-03-16',
      tanggal_selesai: '2026-03-31',
      satuan_hari: 'kalender' as const,
      jumlah_hari: 16,
      sumber_input: 'pdf' as const,
      personil: [
        {
          id_pegawai: '199001012020011001',
          nama_snapshot: 'Auditor A',
          peran: 'Anggota',
          jumlah_hari: 16,
          urutan: 1,
        },
      ],
    };

    const withExclude = detectDraftOverlaps(draft, [s1], [pg('s1', '199001012020011001')], [], 's1');
    expect(withExclude).toHaveLength(0);

    const withoutExclude = detectDraftOverlaps(draft, [s1], [pg('s1', '199001012020011001')], []);
    expect(withoutExclude).toHaveLength(1);
  });

  it('detects weekend overlap when BOTH surats are kalender', () => {
    const s1 = baseSurat({
      id: 's1',
      tanggal_mulai: '2026-05-15',
      tanggal_selesai: '2026-05-17',
      satuan_hari: 'kalender',
      jumlah_hari: 3,
    });
    const s2 = baseSurat({
      id: 's2',
      tanggal_mulai: '2026-05-16',
      tanggal_selesai: '2026-05-18',
      satuan_hari: 'kalender',
      jumlah_hari: 3,
    });
    const res = computeOverlaps([s1, s2], [pg('s1', '199001012020011001'), pg('s2', '199001012020011001')]);
    expect(res.cases).toHaveLength(1);
    expect(res.cases[0].tanggal_irisan).toEqual(['2026-05-16', '2026-05-17']);
  });
});
