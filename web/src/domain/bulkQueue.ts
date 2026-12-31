import type { PdfExtractionResult } from '../parser/extractPdf';
import type { ParsedSurat } from '../parser/types';
import type {
  JenisId,
  OverlapCase,
  Pegawai,
  Penugasan,
  SaveSuratResult,
  SuratInputPayload,
  SuratTugas,
} from '../types/models';
import {
  detectJenisId,
  normalizeNomorSurat,
  stripGelar,
  validateIdPegawai,
} from './normalize';
import { detectDraftOverlaps } from './overlap';
import { isValidIsoDate } from './tanggal';

export type BulkItemStatus =
  | 'extracting'
  | 'ready'
  | 'overlap'
  | 'revision'
  | 'duplicate_in_batch'
  | 'needs_review'
  | 'scan'
  | 'saving'
  | 'saved'
  | 'error';

export interface BulkQueueItem {
  queueId: string;
  fileName: string;
  fileSize: number;
  pdfResult: PdfExtractionResult | null;
  draft: SuratInputPayload | null;
  extractionError?: string;
  saveState: 'idle' | 'saving' | 'saved' | 'error';
  saveError?: string;
  savedResult?: SaveSuratResult;
}

export interface BulkItemEvaluation {
  status: BulkItemStatus;
  issues: string[];
  overlaps: OverlapCase[];
  existingSurat?: SuratTugas;
  unregisteredCount: number;
  missingNipCount: number;
  canBulkSaveClean: boolean;
  canBulkSaveWithOverlap: boolean;
}

export interface UnregisteredPegawaiCandidate {
  id_pegawai: string;
  jenis_id: JenisId;
  nama: string;
  nama_lengkap: string;
  sourceFiles: string[];
}

export function parsedSuratToDraft(
  parsed: ParsedSurat,
  defaultYear = new Date().getFullYear()
): SuratInputPayload {
  const normNomor = normalizeNomorSurat(parsed.nomor_surat || '');
  const tahun =
    parsed.tahun ??
    (isValidIsoDate(parsed.tanggal_terbit)
      ? Number(parsed.tanggal_terbit.slice(0, 4))
      : defaultYear);
  const jumlahHari = parsed.jumlah_hari && parsed.jumlah_hari > 0 ? parsed.jumlah_hari : 0;

  return {
    nomor_surat: normNomor,
    tahun,
    tanggal_terbit: parsed.tanggal_terbit || '',
    perihal: (parsed.perihal || '').trim(),
    tanggal_mulai: parsed.tanggal_mulai || '',
    tanggal_selesai: parsed.tanggal_selesai || '',
    satuan_hari: parsed.satuan_hari === 'kalender' ? 'kalender' : 'kerja',
    jumlah_hari: jumlahHari,
    sumber_input: 'pdf',
    personil: parsed.personil.map((person, idx) => ({
      id_pegawai: (person.id_pegawai || '').trim(),
      jenis_id: person.jenis_id || detectJenisId(person.id_pegawai || ''),
      nama_snapshot: (person.nama_snapshot || '').trim(),
      peran: (person.peran || 'Anggota').trim(),
      jumlah_hari: person.jumlah_hari > 0 ? person.jumlah_hari : jumlahHari,
      urutan: person.urutan || idx + 1,
    })),
  };
}

function validateDraftForBulk(draft: SuratInputPayload): {
  issues: string[];
  missingNipCount: number;
} {
  const issues: string[] = [];
  let missingNipCount = 0;

  if (!normalizeNomorSurat(draft.nomor_surat)) {
    issues.push('Nomor surat belum terbaca.');
  }
  if (!isValidIsoDate(draft.tanggal_terbit)) {
    issues.push('Tanggal terbit kosong atau tidak valid.');
  }
  if (!draft.perihal.trim()) {
    issues.push('Perihal penugasan belum terbaca.');
  }
  if (!isValidIsoDate(draft.tanggal_mulai) || !isValidIsoDate(draft.tanggal_selesai)) {
    issues.push('Tanggal mulai/selesai belum lengkap.');
  } else if (draft.tanggal_selesai < draft.tanggal_mulai) {
    issues.push('Tanggal selesai lebih awal dari tanggal mulai.');
  }
  if (!Number.isFinite(draft.jumlah_hari) || draft.jumlah_hari <= 0) {
    issues.push('Jumlah hari harus lebih dari 0.');
  }
  if (draft.personil.length === 0) {
    issues.push('Tidak ada personil yang terdeteksi.');
  } else {
    const seen = new Set<string>();
    for (let i = 0; i < draft.personil.length; i += 1) {
      const p = draft.personil[i];
      const id = p.id_pegawai.trim();
      if (!validateIdPegawai(id)) {
        missingNipCount += 1;
        issues.push(
          `Baris #${i + 1} (${p.nama_snapshot || 'Tanpa nama'}): NIP/NIK wajib diisi manual (16/18 digit).`
        );
      } else if (seen.has(id)) {
        issues.push(`NIP/NIK duplikat dalam satu surat: ${id}.`);
      } else {
        seen.add(id);
      }
      if (!p.nama_snapshot.trim()) {
        issues.push(`Baris #${i + 1}: Nama personil kosong.`);
      }
    }
  }

  return { issues, missingNipCount };
}

function isScanResult(pdfResult: PdfExtractionResult): boolean {
  return (
    pdfResult.parsed.rawTextEmpty ||
    (pdfResult.extractionSource === 'pdf-text' && pdfResult.items.length < 10)
  );
}

/**
 * Evaluasi seluruh antrean bulk PDF sekaligus terhadap database aktif
 * dan sesama file di dalam antrean (duplikat nomor & tumpang tindih intra-batch).
 */
export function evaluateBulkQueue(
  items: BulkQueueItem[],
  existingSurats: SuratTugas[],
  existingPenugasans: Penugasan[],
  pegawais: Pegawai[]
): Map<string, BulkItemEvaluation> {
  const result = new Map<string, BulkItemEvaluation>();

  const existingByNomor = new Map<string, SuratTugas>();
  for (const s of existingSurats) {
    if (s.is_deleted) continue;
    const norm = normalizeNomorSurat(s.nomor_surat);
    if (norm && !existingByNomor.has(norm)) {
      existingByNomor.set(norm, s);
    }
  }

  const pegawaiIdSet = new Set(pegawais.map((p) => p.id_pegawai.trim()));

  // Hitung duplikasi nomor surat di antara item aktif (belum tersimpan) dalam antrean
  const batchNomorCounts = new Map<string, number>();
  for (const item of items) {
    if (item.saveState === 'saved' || !item.draft) continue;
    const norm = normalizeNomorSurat(item.draft.nomor_surat);
    if (!norm) continue;
    batchNomorCounts.set(norm, (batchNomorCounts.get(norm) ?? 0) + 1);
  }

  // Susun daftar surat sintetis dari item antrean lain yang punya rentang tanggal valid
  // agar deteksi tumpang tindih juga menangkap bentrokan antar-PDF dalam satu batch.
  const validPeerEntries: {
    queueId: string;
    surat: SuratTugas;
    penugasan: Penugasan[];
  }[] = [];
  for (const item of items) {
    if (item.saveState === 'saved' || item.extractionError || !item.draft || !item.pdfResult) continue;
    if (isScanResult(item.pdfResult)) continue;
    const d = item.draft;
    if (!isValidIsoDate(d.tanggal_mulai) || !isValidIsoDate(d.tanggal_selesai)) continue;
    if (d.tanggal_selesai < d.tanggal_mulai) continue;

    const synId = `__BATCH_${item.queueId}`;
    const synSurat: SuratTugas = {
      id: synId,
      nomor_surat: normalizeNomorSurat(d.nomor_surat) || item.fileName,
      tahun: d.tahun,
      tanggal_terbit: d.tanggal_terbit,
      perihal: d.perihal,
      tanggal_mulai: d.tanggal_mulai,
      tanggal_selesai: d.tanggal_selesai,
      satuan_hari: d.satuan_hari,
      jumlah_hari: d.jumlah_hari,
      revisi_ke: 0,
      sumber_input: 'pdf',
      updated_at: '',
    };
    const synPenugasan: Penugasan[] = d.personil
      .filter((p) => validateIdPegawai(p.id_pegawai.trim()))
      .map((p, idx) => ({
        id: `${synId}_p${idx}`,
        surat_id: synId,
        id_pegawai: p.id_pegawai.trim(),
        nama_snapshot: p.nama_snapshot.trim(),
        peran: p.peran.trim() || 'Anggota',
        jumlah_hari: p.jumlah_hari || d.jumlah_hari,
        urutan: p.urutan || idx + 1,
      }));
    if (synPenugasan.length > 0) {
      validPeerEntries.push({ queueId: item.queueId, surat: synSurat, penugasan: synPenugasan });
    }
  }

  for (const item of items) {
    const unregisteredCount = item.draft
      ? new Set(
          item.draft.personil
            .map((p) => p.id_pegawai.trim())
            .filter((id) => validateIdPegawai(id) && !pegawaiIdSet.has(id))
        ).size
      : 0;

    if (item.saveState === 'saved') {
      result.set(item.queueId, {
        status: 'saved',
        issues: [],
        overlaps: [],
        unregisteredCount: 0,
        missingNipCount: 0,
        canBulkSaveClean: false,
        canBulkSaveWithOverlap: false,
      });
      continue;
    }

    if (item.saveState === 'saving') {
      result.set(item.queueId, {
        status: 'saving',
        issues: [],
        overlaps: [],
        unregisteredCount,
        missingNipCount: 0,
        canBulkSaveClean: false,
        canBulkSaveWithOverlap: false,
      });
      continue;
    }

    if (item.saveState === 'error') {
      result.set(item.queueId, {
        status: 'error',
        issues: [item.saveError || 'Gagal menyimpan surat tugas.'],
        overlaps: [],
        unregisteredCount,
        missingNipCount: 0,
        canBulkSaveClean: false,
        canBulkSaveWithOverlap: false,
      });
      continue;
    }

    if (item.extractionError) {
      result.set(item.queueId, {
        status: 'error',
        issues: [item.extractionError],
        overlaps: [],
        unregisteredCount: 0,
        missingNipCount: 0,
        canBulkSaveClean: false,
        canBulkSaveWithOverlap: false,
      });
      continue;
    }

    if (!item.pdfResult || !item.draft) {
      result.set(item.queueId, {
        status: 'extracting',
        issues: [],
        overlaps: [],
        unregisteredCount: 0,
        missingNipCount: 0,
        canBulkSaveClean: false,
        canBulkSaveWithOverlap: false,
      });
      continue;
    }

    if (isScanResult(item.pdfResult)) {
      result.set(item.queueId, {
        status: 'scan',
        issues: ['PDF tidak memiliki lapisan teks digital (hasil scan). Klik Tinjau untuk OCR Beta atau input manual.'],
        overlaps: [],
        unregisteredCount: 0,
        missingNipCount: 0,
        canBulkSaveClean: false,
        canBulkSaveWithOverlap: false,
      });
      continue;
    }

    const { issues, missingNipCount } = validateDraftForBulk(item.draft);
    if (issues.length > 0) {
      result.set(item.queueId, {
        status: 'needs_review',
        issues,
        overlaps: [],
        unregisteredCount,
        missingNipCount,
        canBulkSaveClean: false,
        canBulkSaveWithOverlap: false,
      });
      continue;
    }

    const normNomor = normalizeNomorSurat(item.draft.nomor_surat);
    if ((batchNomorCounts.get(normNomor) ?? 0) > 1) {
      result.set(item.queueId, {
        status: 'duplicate_in_batch',
        issues: [`Nomor surat ${normNomor} muncul lebih dari sekali di antrean ini.`],
        overlaps: [],
        unregisteredCount,
        missingNipCount: 0,
        canBulkSaveClean: false,
        canBulkSaveWithOverlap: false,
      });
      continue;
    }

    const existingSurat = existingByNomor.get(normNomor);
    if (existingSurat) {
      result.set(item.queueId, {
        status: 'revision',
        issues: [
          `Nomor surat ${normNomor} sudah terdaftar (Revisi ke-${existingSurat.revisi_ke}). Tinjau manual untuk konfirmasi revisi.`,
        ],
        overlaps: [],
        existingSurat,
        unregisteredCount,
        missingNipCount: 0,
        canBulkSaveClean: false,
        canBulkSaveWithOverlap: false,
      });
      continue;
    }

    // Gabungkan data aktif Spreadsheet + surat valid lain dalam antrean (tanpa nomor duplikat)
    const peerSurats: SuratTugas[] = [];
    const peerPenugasans: Penugasan[] = [];
    for (const peer of validPeerEntries) {
      if (peer.queueId === item.queueId) continue;
      peerSurats.push(peer.surat);
      peerPenugasans.push(...peer.penugasan);
    }

    const overlaps = detectDraftOverlaps(
      { ...item.draft, nomor_surat: normNomor },
      [...existingSurats, ...peerSurats],
      [...existingPenugasans, ...peerPenugasans],
      pegawais
    );

    if (overlaps.length > 0) {
      result.set(item.queueId, {
        status: 'overlap',
        issues: [`Terdeteksi ${overlaps.length} kasus tumpang tindih hari aktif.`],
        overlaps,
        unregisteredCount,
        missingNipCount: 0,
        canBulkSaveClean: false,
        canBulkSaveWithOverlap: true,
      });
      continue;
    }

    result.set(item.queueId, {
      status: 'ready',
      issues: [],
      overlaps: [],
      unregisteredCount,
      missingNipCount: 0,
      canBulkSaveClean: true,
      canBulkSaveWithOverlap: true,
    });
  }

  return result;
}

/**
 * Mengumpulkan seluruh NIP/NIK valid dari item antrean yang belum tersimpan
 * dan belum terdaftar di Master Pegawai (terdeduplikasi per id_pegawai).
 */
export function collectUnregisteredPegawai(
  items: BulkQueueItem[],
  pegawaiById: Map<string, Pegawai>
): UnregisteredPegawaiCandidate[] {
  const map = new Map<string, UnregisteredPegawaiCandidate>();

  for (const item of items) {
    if (item.saveState === 'saved' || !item.draft) continue;
    for (const person of item.draft.personil) {
      const id = person.id_pegawai.trim();
      if (!validateIdPegawai(id) || pegawaiById.has(id)) continue;

      const existing = map.get(id);
      if (existing) {
        if (!existing.sourceFiles.includes(item.fileName)) {
          existing.sourceFiles.push(item.fileName);
        }
        continue;
      }

      const namaLengkap = person.nama_snapshot.trim();
      const namaTanpaGelar = stripGelar(namaLengkap) || namaLengkap;
      const jenisId: JenisId = detectJenisId(id) === 'NIK' ? 'NIK' : 'NIP';
      map.set(id, {
        id_pegawai: id,
        jenis_id: jenisId,
        nama: namaTanpaGelar,
        nama_lengkap: namaLengkap,
        sourceFiles: [item.fileName],
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
}

/**
 * Menghitung ringkasan selisih data Master Pegawai sebelum & sesudah sinkronisasi.
 */
export function diffPegawaiLists(
  prev: Pegawai[],
  next: Pegawai[]
): { added_count: number; removed_count: number; updated_count: number } {
  const prevMap = new Map<string, Pegawai>();
  for (const p of prev) {
    const id = p.id_pegawai.trim();
    if (id && !prevMap.has(id)) prevMap.set(id, p);
  }
  const nextMap = new Map<string, Pegawai>();
  for (const p of next) {
    const id = p.id_pegawai.trim();
    if (id && !nextMap.has(id)) nextMap.set(id, p);
  }

  let added_count = 0;
  let removed_count = 0;
  let updated_count = 0;

  for (const [id, np] of nextMap.entries()) {
    const pp = prevMap.get(id);
    if (!pp) {
      added_count += 1;
      continue;
    }
    const changed =
      pp.jenis_id !== np.jenis_id ||
      pp.nama !== np.nama ||
      pp.nama_lengkap !== np.nama_lengkap ||
      pp.jabatan !== np.jabatan ||
      pp.perangkat_daerah !== np.perangkat_daerah ||
      pp.unit_kerja !== np.unit_kerja ||
      pp.aktif !== np.aktif;
    if (changed) updated_count += 1;
  }

  for (const id of prevMap.keys()) {
    if (!nextMap.has(id)) removed_count += 1;
  }

  return { added_count, removed_count, updated_count };
}
