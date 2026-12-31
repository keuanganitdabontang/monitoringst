import { describe, expect, it } from 'vitest';
import type { PdfExtractionResult } from '../../parser/extractPdf';
import type { Pegawai, Penugasan, SuratInputPayload, SuratTugas } from '../../types/models';
import {
  collectUnregisteredPegawai,
  diffPegawaiLists,
  evaluateBulkQueue,
  parsedSuratToDraft,
  type BulkQueueItem,
} from '../bulkQueue';

function makePdfResult(overrides: Partial<PdfExtractionResult> = {}): PdfExtractionResult {
  return {
    parsed: {
      nomor_surat: '700/100-2026/ITDA.01',
      tahun: 2026,
      tanggal_terbit: '2026-03-01',
      perihal: 'Pemeriksaan Reguler',
      tanggal_mulai: '2026-03-16',
      tanggal_selesai: '2026-03-20',
      satuan_hari: 'kerja',
      jumlah_hari: 5,
      personil: [
        {
          urutan: 1,
          id_pegawai: '196810291990032005',
          jenis_id: 'NIP',
          nama_snapshot: 'Enik Ruswati, S.E., M.M.',
          peran: 'Penanggung Jawab',
          jumlah_hari: 5,
          needsManualNik: false,
        },
      ],
      peringatan: [],
      rawTextEmpty: false,
    },
    items: Array.from({ length: 20 }, (_, i) => ({
      str: `item-${i}`,
      x: 50,
      y: 700 - i * 10,
      width: 40,
      page: 1,
    })),
    pageCount: 1,
    arrayBuffer: new ArrayBuffer(0),
    extractionSource: 'pdf-text',
    ...overrides,
  };
}

function makeQueueItem(
  queueId: string,
  draftPatch: Partial<SuratInputPayload> = {},
  itemPatch: Partial<BulkQueueItem> = {}
): BulkQueueItem {
  const pdfResult = itemPatch.pdfResult === undefined ? makePdfResult() : itemPatch.pdfResult;
  const baseDraft = pdfResult ? parsedSuratToDraft(pdfResult.parsed) : null;
  const draft = baseDraft ? { ...baseDraft, ...draftPatch } : null;
  return {
    queueId,
    fileName: `${queueId}.pdf`,
    fileSize: 12000,
    pdfResult,
    draft,
    saveState: 'idle',
    ...itemPatch,
  };
}

const masterPegawai: Pegawai[] = [
  {
    id_pegawai: '196810291990032005',
    jenis_id: 'NIP',
    nama: 'Enik Ruswati',
    nama_lengkap: 'Enik Ruswati, S.E., M.M.',
    jabatan: 'Inspektur',
    perangkat_daerah: 'Inspektorat Daerah',
    unit_kerja: 'Sekretariat',
    aktif: true,
  },
];

const existingSurats: SuratTugas[] = [
  {
    id: 'st-exist-1',
    nomor_surat: '700/051-2026/ITDA.01',
    tahun: 2026,
    tanggal_terbit: '2026-03-10',
    perihal: 'Surat Lama',
    tanggal_mulai: '2026-04-06',
    tanggal_selesai: '2026-04-10',
    satuan_hari: 'kerja',
    jumlah_hari: 5,
    revisi_ke: 0,
    sumber_input: 'pdf',
    updated_at: '2026-03-10T00:00:00Z',
  },
];

const existingPenugasans: Penugasan[] = [
  {
    id: 'pg-exist-1',
    surat_id: 'st-exist-1',
    id_pegawai: '196810291990032005',
    nama_snapshot: 'Enik Ruswati, S.E., M.M.',
    peran: 'Penanggung Jawab',
    jumlah_hari: 5,
    urutan: 1,
  },
];

describe('bulkQueue — evaluateBulkQueue & helpers', () => {
  it('classifies ready, overlap (existing + intra-batch), revision, duplicate_in_batch, needs_review, scan, saved, and error', () => {
    const items: BulkQueueItem[] = [
      // Clean ready item (different person & date)
      makeQueueItem('ready-1', {
        nomor_surat: '700/201-2026/ITDA.01',
        tanggal_mulai: '2026-05-04',
        tanggal_selesai: '2026-05-08',
        personil: [
          {
            id_pegawai: '199001012020011001',
            jenis_id: 'NIP',
            nama_snapshot: 'Budi Baru, S.E.',
            peran: 'Ketua Tim',
            jumlah_hari: 5,
            urutan: 1,
          },
        ],
      }),
      // Overlap against existing spreadsheet surat (2026-04-06..10)
      makeQueueItem('ov-existing', {
        nomor_surat: '700/202-2026/ITDA.01',
        tanggal_mulai: '2026-04-08',
        tanggal_selesai: '2026-04-14',
      }),
      // Intra-batch overlap pair (two queued PDFs sharing NIP 199505052022011002 on 2026-06-08..10)
      makeQueueItem('ov-batch-a', {
        nomor_surat: '700/203-2026/ITDA.01',
        tanggal_mulai: '2026-06-08',
        tanggal_selesai: '2026-06-12',
        personil: [
          {
            id_pegawai: '199505052022011002',
            jenis_id: 'NIP',
            nama_snapshot: 'Siti Sama, S.Ak.',
            peran: 'Anggota',
            jumlah_hari: 5,
            urutan: 1,
          },
        ],
      }),
      makeQueueItem('ov-batch-b', {
        nomor_surat: '700/204-2026/ITDA.01',
        tanggal_mulai: '2026-06-10',
        tanggal_selesai: '2026-06-16',
        personil: [
          {
            id_pegawai: '199505052022011002',
            jenis_id: 'NIP',
            nama_snapshot: 'Siti Sama, S.Ak.',
            peran: 'Anggota',
            jumlah_hari: 5,
            urutan: 1,
          },
        ],
      }),
      // Revision (nomor already exists in spreadsheet)
      makeQueueItem('rev-1', {
        nomor_surat: '700/051 - 2026/itda.01',
        tanggal_mulai: '2026-07-06',
        tanggal_selesai: '2026-07-10',
      }),
      // Duplicate nomor inside batch
      makeQueueItem('dup-a', {
        nomor_surat: '700/205-2026/ITDA.01',
        tanggal_mulai: '2026-08-03',
        tanggal_selesai: '2026-08-07',
      }),
      makeQueueItem('dup-b', {
        nomor_surat: '700/205 - 2026/ITDA.01',
        tanggal_mulai: '2026-09-07',
        tanggal_selesai: '2026-09-11',
      }),
      // Needs review (missing NIP)
      makeQueueItem('review-1', {
        nomor_surat: '700/206-2026/ITDA.01',
        personil: [
          {
            id_pegawai: '',
            jenis_id: '',
            nama_snapshot: 'Tenaga Ahli Tanpa NIP',
            peran: 'Anggota',
            jumlah_hari: 5,
            urutan: 1,
          },
        ],
      }),
      // Scan PDF
      makeQueueItem(
        'scan-1',
        {},
        {
          pdfResult: makePdfResult({
            parsed: { ...makePdfResult().parsed, rawTextEmpty: true, personil: [] },
            items: [],
          }),
        }
      ),
      // Saved item
      makeQueueItem(
        'saved-1',
        { nomor_surat: '700/207-2026/ITDA.01' },
        {
          saveState: 'saved',
          savedResult: { id: 'st-new', nomor_surat: '700/207-2026/ITDA.01', revisi_ke: 0 },
        }
      ),
      // Save error item
      makeQueueItem(
        'err-1',
        { nomor_surat: '700/208-2026/ITDA.01' },
        { saveState: 'error', saveError: 'Server sibuk' }
      ),
    ];

    const ev = evaluateBulkQueue(items, existingSurats, existingPenugasans, masterPegawai);

    expect(ev.get('ready-1')?.status).toBe('ready');
    expect(ev.get('ready-1')?.canBulkSaveClean).toBe(true);
    expect(ev.get('ready-1')?.unregisteredCount).toBe(1);

    expect(ev.get('ov-existing')?.status).toBe('overlap');
    expect(ev.get('ov-existing')?.canBulkSaveClean).toBe(false);
    expect(ev.get('ov-existing')?.canBulkSaveWithOverlap).toBe(true);

    expect(ev.get('ov-batch-a')?.status).toBe('overlap');
    expect(ev.get('ov-batch-b')?.status).toBe('overlap');

    expect(ev.get('rev-1')?.status).toBe('revision');
    expect(ev.get('rev-1')?.canBulkSaveWithOverlap).toBe(false);

    expect(ev.get('dup-a')?.status).toBe('duplicate_in_batch');
    expect(ev.get('dup-b')?.status).toBe('duplicate_in_batch');
    expect(ev.get('dup-a')?.canBulkSaveWithOverlap).toBe(false);

    expect(ev.get('review-1')?.status).toBe('needs_review');
    expect(ev.get('review-1')?.missingNipCount).toBe(1);
    expect(ev.get('review-1')?.canBulkSaveWithOverlap).toBe(false);

    expect(ev.get('scan-1')?.status).toBe('scan');
    expect(ev.get('scan-1')?.canBulkSaveWithOverlap).toBe(false);

    expect(ev.get('saved-1')?.status).toBe('saved');
    expect(ev.get('err-1')?.status).toBe('error');
  });

  it('deduplicates unregistered pegawai candidates and strips titles automatically', () => {
    const items: BulkQueueItem[] = [
      makeQueueItem('a', {
        personil: [
          {
            id_pegawai: '196810291990032005', // already in master
            jenis_id: 'NIP',
            nama_snapshot: 'Enik Ruswati, S.E., M.M.',
            peran: 'Penanggung Jawab',
            jumlah_hari: 5,
            urutan: 1,
          },
          {
            id_pegawai: '199001012020011001',
            jenis_id: 'NIP',
            nama_snapshot: 'Drs. Budi Santoso, S.E., M.Si.',
            peran: 'Ketua Tim',
            jumlah_hari: 5,
            urutan: 2,
          },
          {
            id_pegawai: '12345', // invalid ID -> ignore
            jenis_id: '',
            nama_snapshot: 'Invalid',
            peran: 'Anggota',
            jumlah_hari: 5,
            urutan: 3,
          },
        ],
      }),
      makeQueueItem('b', {
        personil: [
          {
            id_pegawai: '199001012020011001', // duplicate across file a & b
            jenis_id: 'NIP',
            nama_snapshot: 'Drs. Budi Santoso, S.E., M.Si.',
            peran: 'Anggota',
            jumlah_hari: 5,
            urutan: 1,
          },
        ],
      }),
    ];

    const byId = new Map(masterPegawai.map((p) => [p.id_pegawai, p]));
    const candidates = collectUnregisteredPegawai(items, byId);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].id_pegawai).toBe('199001012020011001');
    expect(candidates[0].nama).toBe('Budi Santoso');
    expect(candidates[0].sourceFiles).toEqual(['a.pdf', 'b.pdf']);
  });

  it('computes accurate added, removed, and updated counts in diffPegawaiLists', () => {
    const prev: Pegawai[] = [
      { id_pegawai: '111111111111111111', jenis_id: 'NIP', nama: 'Satu', nama_lengkap: 'Satu, S.E.', jabatan: '', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'A', aktif: true },
      { id_pegawai: '222222222222222222', jenis_id: 'NIP', nama: 'Dua', nama_lengkap: 'Dua, S.E.', jabatan: '', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'A', aktif: true },
    ];
    const next: Pegawai[] = [
      { id_pegawai: '111111111111111111', jenis_id: 'NIP', nama: 'Satu', nama_lengkap: 'Satu, S.E.', jabatan: '', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'B', aktif: true },
      { id_pegawai: '333333333333333333', jenis_id: 'NIP', nama: 'Tiga', nama_lengkap: 'Tiga, S.E.', jabatan: '', perangkat_daerah: 'Inspektorat Daerah', unit_kerja: 'B', aktif: true },
    ];
    const diff = diffPegawaiLists(prev, next);
    expect(diff).toEqual({ added_count: 1, removed_count: 1, updated_count: 1 });
  });
});
