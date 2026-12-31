import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  FilePlus2,
  FileUp,
  GitBranch,
  Layers,
  Loader2,
  RotateCcw,
  ScanText,
  Sparkles,
  X,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { BulkAddPegawaiModal } from '../components/BulkAddPegawaiModal';
import { BulkPdfQueueView } from '../components/BulkPdfQueueView';
import { PdfDiagnosticPanel } from '../components/PdfDiagnosticPanel';
import { PdfPreview } from '../components/PdfPreview';
import { SuratForm, type SuratFormInitialValue } from '../components/SuratForm';
import {
  SyncMasterPegawaiBanner,
  SyncMasterPegawaiButton,
} from '../components/SyncMasterPegawaiButton';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';
import {
  collectUnregisteredPegawai,
  evaluateBulkQueue,
  parsedSuratToDraft,
  type BulkQueueItem,
} from '../domain/bulkQueue';
import { todayJakartaIso } from '../domain/tanggal';
import { buildDemoPdfFile, DEMO_PDF_LIST, type DemoPdfSpec } from '../parser/demoPdfGenerator';
import { extractPdfFile, type PdfExtractionResult } from '../parser/extractPdf';
import type { OcrProgressInfo } from '../parser/ocrPdf';
import type { ParseWarning } from '../parser/types';
import type { BulkAddPegawaiResult, SaveSuratResult } from '../types/models';

const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_BULK_FILES = 50;

function emptyFormValue(): SuratFormInitialValue {
  const today = todayJakartaIso();
  return {
    nomor_surat: '',
    tahun: Number(today.slice(0, 4)),
    tanggal_terbit: today,
    perihal: '',
    tanggal_mulai: today,
    tanggal_selesai: today,
    satuan_hari: 'kerja',
    jumlah_hari: 1,
    sumber_input: 'manual',
    unit_kerja: '',
    personil: [],
  };
}

function pdfResultToFormInitial(result: PdfExtractionResult): SuratFormInitialValue {
  const p = result.parsed;
  return {
    nomor_surat: p.nomor_surat,
    tahun: p.tahun ?? Number(todayJakartaIso().slice(0, 4)),
    tanggal_terbit: p.tanggal_terbit || todayJakartaIso(),
    perihal: p.perihal,
    tanggal_mulai: p.tanggal_mulai,
    tanggal_selesai: p.tanggal_selesai,
    satuan_hari: p.satuan_hari,
    jumlah_hari: p.jumlah_hari ?? '',
    sumber_input: 'pdf',
    unit_kerja: '',
    personil: p.personil.map((person) => ({
      id_pegawai: person.id_pegawai,
      jenis_id: person.jenis_id,
      nama_snapshot: person.nama_snapshot,
      peran: person.peran,
      jumlah_hari: person.jumlah_hari,
      urutan: person.urutan,
    })),
  };
}

function makeQueueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `q-${crypto.randomUUID()}`;
  }
  return `q-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function isPdfLike(file: File): boolean {
  return file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
}

export function AdminInputPage() {
  const { isAdmin, token } = useAuth();
  const { data, suratById, penugasanBySuratId, pegawaiById, activeUnits, invalidate } =
    useDashboard();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const addMoreInputRef = useRef<HTMLInputElement | null>(null);

  const revisiId = searchParams.get('revisi');
  const revisiSurat = revisiId ? suratById.get(revisiId) : undefined;

  const [tab, setTab] = useState<'pdf' | 'manual'>(revisiId ? 'manual' : 'pdf');
  const [dragging, setDragging] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState('');

  // Mode 1 file tunggal (fast path)
  const [pdfResult, setPdfResult] = useState<PdfExtractionResult | null>(null);
  const [pdfFileName, setPdfFileName] = useState('');
  const [pdfFileSize, setPdfFileSize] = useState(0);

  // Mode bulk upload (>= 2 file)
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkQueue, setBulkQueue] = useState<BulkQueueItem[]>([]);
  const [activeBulkId, setActiveBulkId] = useState<string | null>(null);
  const [extractingProgress, setExtractingProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [savingProgress, setSavingProgress] = useState<{
    current: number;
    total: number;
    currentFile: string;
  } | null>(null);
  const [batchSummary, setBatchSummary] = useState<{ saved: number; failed: number } | null>(null);
  const [bulkNotice, setBulkNotice] = useState('');
  const [bulkAddPegOpen, setBulkAddPegOpen] = useState(false);

  // Bersama (form key + OCR Beta)
  const [formKey, setFormKey] = useState(0);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgressInfo | null>(null);
  const [ocrError, setOcrError] = useState('');

  useEffect(() => {
    if (revisiId) {
      setTab('manual');
      setFormKey((k) => k + 1);
    }
  }, [revisiId]);

  const manualInitial: SuratFormInitialValue = useMemo(() => {
    if (revisiSurat) {
      const pgs = penugasanBySuratId.get(revisiSurat.id) ?? [];
      return {
        nomor_surat: revisiSurat.nomor_surat,
        tahun: revisiSurat.tahun,
        tanggal_terbit: revisiSurat.tanggal_terbit,
        perihal: revisiSurat.perihal,
        tanggal_mulai: revisiSurat.tanggal_mulai,
        tanggal_selesai: revisiSurat.tanggal_selesai,
        satuan_hari: revisiSurat.satuan_hari,
        jumlah_hari: revisiSurat.jumlah_hari,
        sumber_input: 'manual',
        unit_kerja: revisiSurat.unit_kerja ?? '',
        personil: pgs.map((p) => ({
          id_pegawai: p.id_pegawai,
          nama_snapshot: p.nama_snapshot,
          peran: p.peran,
          jumlah_hari: p.jumlah_hari,
          urutan: p.urutan,
        })),
      };
    }
    return emptyFormValue();
  }, [revisiSurat, penugasanBySuratId]);

  const activeBulkItem = useMemo(
    () => (bulkMode && activeBulkId ? bulkQueue.find((it) => it.queueId === activeBulkId) ?? null : null),
    [bulkMode, activeBulkId, bulkQueue]
  );

  const displayedPdfResult = bulkMode ? activeBulkItem?.pdfResult ?? null : pdfResult;
  const displayedFileName = bulkMode ? activeBulkItem?.fileName ?? '' : pdfFileName;

  const pdfInitial: SuratFormInitialValue | null = useMemo(
    () => (displayedPdfResult ? pdfResultToFormInitial(displayedPdfResult) : null),
    [displayedPdfResult]
  );

  const evaluations = useMemo(
    () =>
      evaluateBulkQueue(
        bulkQueue,
        data?.surat ?? [],
        data?.penugasan ?? [],
        data?.pegawai ?? []
      ),
    [bulkQueue, data?.surat, data?.penugasan, data?.pegawai]
  );

  const unregisteredCandidates = useMemo(
    () => collectUnregisteredPegawai(bulkQueue, pegawaiById),
    [bulkQueue, pegawaiById]
  );

  if (!isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  const processSingleFile = async (file: File) => {
    setExtractError('');
    setBulkNotice('');
    setOcrError('');
    setOcrProgress(null);
    if (!isPdfLike(file)) {
      setExtractError('Hanya file PDF (.pdf) yang diperbolehkan.');
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setExtractError('Ukuran file PDF melebihi batas maksimal 5 MB.');
      return;
    }
    setExtracting(true);
    try {
      const res = await extractPdfFile(file);
      setPdfResult(res);
      setPdfFileName(file.name);
      setPdfFileSize(file.size);
      setFormKey((k) => k + 1);
    } catch (err) {
      setExtractError(
        err instanceof Error
          ? `Gagal membaca PDF: ${err.message}`
          : 'Gagal membaca PDF. Silakan gunakan input manual.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const enqueueAndExtractFiles = async (files: File[], seedItem?: BulkQueueItem) => {
    setExtractError('');
    setBulkNotice('');
    setBatchSummary(null);
    setOcrError('');
    setOcrProgress(null);

    const existingCount = seedItem ? 1 : bulkQueue.length;
    const room = Math.max(0, MAX_BULK_FILES - existingCount);
    if (room === 0) {
      setBulkNotice(`Antrean sudah mencapai batas maksimal ${MAX_BULK_FILES} file.`);
      return;
    }

    const acceptedFiles = files.slice(0, room);
    if (files.length > room) {
      setBulkNotice(
        `Hanya ${room} file pertama yang ditambahkan (batas maksimal ${MAX_BULK_FILES} file per antrean).`
      );
    }

    const placeholders: BulkQueueItem[] = acceptedFiles.map((file) => ({
      queueId: makeQueueId(),
      fileName: file.name,
      fileSize: file.size,
      pdfResult: null,
      draft: null,
      saveState: 'idle',
    }));

    setBulkMode(true);
    setActiveBulkId(null);
    setPdfResult(null);
    setPdfFileName('');
    setPdfFileSize(0);

    setBulkQueue((prev) => {
      const base = seedItem ? [seedItem] : prev;
      return [...base, ...placeholders];
    });

    setExtractingProgress({ current: 0, total: acceptedFiles.length });
    try {
      for (let i = 0; i < acceptedFiles.length; i += 1) {
        const file = acceptedFiles[i];
        const queueId = placeholders[i].queueId;

        if (!isPdfLike(file)) {
          setBulkQueue((prev) =>
            prev.map((it) =>
              it.queueId === queueId
                ? { ...it, extractionError: 'Bukan file PDF (.pdf).' }
                : it
            )
          );
        } else if (file.size > MAX_PDF_BYTES) {
          setBulkQueue((prev) =>
            prev.map((it) =>
              it.queueId === queueId
                ? { ...it, extractionError: 'Ukuran file melebihi batas maksimal 5 MB.' }
                : it
            )
          );
        } else {
          try {
            const res = await extractPdfFile(file);
            const draft = parsedSuratToDraft(res.parsed);
            setBulkQueue((prev) =>
              prev.map((it) =>
                it.queueId === queueId
                  ? { ...it, pdfResult: res, draft, extractionError: undefined }
                  : it
              )
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Gagal mengekstrak teks PDF.';
            setBulkQueue((prev) =>
              prev.map((it) =>
                it.queueId === queueId ? { ...it, extractionError: `Gagal baca PDF: ${msg}` } : it
              )
            );
          }
        }

        setExtractingProgress({ current: i + 1, total: acceptedFiles.length });
      }
    } finally {
      setExtractingProgress(null);
    }
  };

  const handleFilesSelected = async (files: File[]) => {
    if (files.length === 0) return;

    // Jika sedang di mode bulk, tambahkan ke antrean yang ada
    if (bulkMode) {
      await enqueueAndExtractFiles(files);
      return;
    }

    // Jika sedang melihat 1 PDF tunggal dan menambah file lain -> promosikan ke antrean bulk
    if (pdfResult) {
      const seedItem: BulkQueueItem = {
        queueId: makeQueueId(),
        fileName: pdfFileName,
        fileSize: pdfFileSize,
        pdfResult,
        draft: parsedSuratToDraft(pdfResult.parsed),
        saveState: 'idle',
      };
      await enqueueAndExtractFiles(files, seedItem);
      return;
    }

    // Fast path: tepat 1 file dipilih saat belum ada PDF
    if (files.length === 1) {
      await processSingleFile(files[0]);
      return;
    }

    // >= 2 file dipilih sekaligus -> langsung masuk antrean bulk
    await enqueueAndExtractFiles(files);
  };

  const handleLoadDemoPdf = async (key: DemoPdfSpec['key']) => {
    const file = buildDemoPdfFile(key);
    await handleFilesSelected([file]);
  };

  const handleLoadAllDemoBulk = async () => {
    const files = DEMO_PDF_LIST.map((demo) => buildDemoPdfFile(demo.key));
    await enqueueAndExtractFiles(files);
  };

  const handleRunOcr = async () => {
    if (!displayedPdfResult || ocrRunning) return;
    setOcrError('');
    setOcrRunning(true);
    setOcrProgress({
      page: 1,
      totalPages: Math.max(1, Math.min(displayedPdfResult.pageCount, 5)),
      status: 'Memuat modul OCR di browser...',
      progress: 0,
    });
    try {
      const { runBrowserOcrOnPdf } = await import('../parser/ocrPdf');
      const ocrRes = await runBrowserOcrOnPdf(
        displayedPdfResult.arrayBuffer,
        displayedPdfResult.pageCount,
        (info) => setOcrProgress(info)
      );
      if (bulkMode && activeBulkId) {
        const updatedDraft = parsedSuratToDraft(ocrRes.parsed);
        setBulkQueue((prev) =>
          prev.map((it) =>
            it.queueId === activeBulkId
              ? { ...it, pdfResult: ocrRes, draft: updatedDraft, extractionError: undefined }
              : it
          )
        );
      } else {
        setPdfResult(ocrRes);
      }
      setFormKey((k) => k + 1);
    } catch (err) {
      setOcrError(
        err instanceof Error
          ? `OCR gagal dijalankan: ${err.message}. Silakan lanjutkan input manual.`
          : 'OCR gagal dijalankan. Silakan lanjutkan input manual.'
      );
    } finally {
      setOcrRunning(false);
    }
  };

  const runSequentialBulkSave = async (targetIds: string[]) => {
    if (!token || targetIds.length === 0 || savingProgress) return;
    setBatchSummary(null);
    let savedCount = 0;
    let failedCount = 0;

    setSavingProgress({ current: 0, total: targetIds.length, currentFile: '' });
    try {
      for (let i = 0; i < targetIds.length; i += 1) {
        const qId = targetIds[i];
        const targetItem = bulkQueue.find((it) => it.queueId === qId);
        if (!targetItem || !targetItem.draft) continue;

        setSavingProgress({
          current: i + 1,
          total: targetIds.length,
          currentFile: targetItem.fileName,
        });
        setBulkQueue((prev) =>
          prev.map((it) =>
            it.queueId === qId ? { ...it, saveState: 'saving', saveError: undefined } : it
          )
        );

        try {
          const res = await apiClient.saveSurat(token, {
            data: targetItem.draft,
            mode: 'baru',
          });
          if (!res.ok || !res.data) {
            failedCount += 1;
            const msg = res.error?.message || 'Gagal menyimpan surat tugas.';
            setBulkQueue((prev) =>
              prev.map((it) =>
                it.queueId === qId ? { ...it, saveState: 'error', saveError: msg } : it
              )
            );
          } else {
            savedCount += 1;
            const savedData: SaveSuratResult = res.data;
            setBulkQueue((prev) =>
              prev.map((it) =>
                it.queueId === qId
                  ? { ...it, saveState: 'saved', saveError: undefined, savedResult: savedData }
                  : it
              )
            );
          }
        } catch (err) {
          failedCount += 1;
          const msg = err instanceof Error ? err.message : 'Gagal menghubungi server.';
          setBulkQueue((prev) =>
            prev.map((it) =>
              it.queueId === qId ? { ...it, saveState: 'error', saveError: msg } : it
            )
          );
        }
      }
    } finally {
      setSavingProgress(null);
      setBatchSummary({ saved: savedCount, failed: failedCount });
      if (savedCount > 0) {
        await invalidate();
      }
    }
  };

  const handleBulkSaveAll = async (includeOverlap: boolean) => {
    const targetIds = bulkQueue
      .filter((item) => {
        const ev = evaluations.get(item.queueId);
        if (!ev) return false;
        return includeOverlap ? ev.canBulkSaveWithOverlap : ev.canBulkSaveClean;
      })
      .map((item) => item.queueId);
    await runSequentialBulkSave(targetIds);
  };

  const handleBulkRetryFailed = async () => {
    const targetIds = bulkQueue
      .filter((item) => item.saveState === 'error' && item.draft !== null)
      .map((item) => item.queueId);
    await runSequentialBulkSave(targetIds);
  };

  const handleRemoveBulkItem = (queueId: string) => {
    setBulkQueue((prev) => {
      const next = prev.filter((it) => it.queueId !== queueId);
      if (next.length === 0) {
        setBulkMode(false);
        setActiveBulkId(null);
        setBatchSummary(null);
      }
      return next;
    });
    if (activeBulkId === queueId) setActiveBulkId(null);
  };

  const handleClearQueue = () => {
    setBulkQueue([]);
    setBulkMode(false);
    setActiveBulkId(null);
    setBatchSummary(null);
    setBulkNotice('');
    setOcrError('');
    setOcrProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (addMoreInputRef.current) addMoreInputRef.current.value = '';
  };

  const clearSinglePdf = () => {
    setPdfResult(null);
    setPdfFileName('');
    setPdfFileSize(0);
    setExtractError('');
    setOcrError('');
    setOcrProgress(null);
    setOcrRunning(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (addMoreInputRef.current) addMoreInputRef.current.value = '';
  };

  const handleResetDemo = async () => {
    apiClient.resetMockDb();
    clearSinglePdf();
    handleClearQueue();
    await invalidate();
  };

  const handleSavedSingleOrManual = (result: SaveSuratResult) => {
    navigate(`/surat/${encodeURIComponent(result.id)}`);
  };

  const handleSavedFromBulkInspect = (result: SaveSuratResult) => {
    if (!activeBulkId) {
      handleSavedSingleOrManual(result);
      return;
    }
    setBulkQueue((prev) =>
      prev.map((it) =>
        it.queueId === activeBulkId
          ? { ...it, saveState: 'saved', saveError: undefined, savedResult: result }
          : it
      )
    );
    setActiveBulkId(null);
    setOcrError('');
    setOcrProgress(null);
  };

  const handleBulkAddPegawaiSuccess = async (res: BulkAddPegawaiResult) => {
    await invalidate();
    const parts: string[] = [];
    if (res.added.length > 0) parts.push(`${res.added.length} pegawai berhasil ditambahkan ke Master`);
    if (res.skipped.length > 0) parts.push(`${res.skipped.length} sudah ada (dilewati)`);
    if (res.errors.length > 0) parts.push(`${res.errors.length} gagal`);
    setBulkNotice(`${parts.join(' · ')}.`);
  };

  const parseWarnings: ParseWarning[] = displayedPdfResult?.parsed.peringatan ?? [];
  const showSingleOrInspectView =
    displayedPdfResult !== null && pdfInitial !== null && (!bulkMode || activeBulkItem !== null);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">
            Input Surat Tugas
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Unggah 1 PDF atau banyak PDF sekaligus (bulk) untuk ekstraksi otomatis di browser, atau
            input manual
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!bulkMode && <SyncMasterPegawaiButton variant="compact" />}
          {apiClient.isMock && (
            <button
              type="button"
              onClick={handleResetDemo}
              className="btn-secondary py-1.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Data Demo
            </button>
          )}
        </div>
      </div>

      {!bulkMode && <SyncMasterPegawaiBanner />}

      {revisiSurat && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Mode revisi untuk nomor <strong className="font-mono">{revisiSurat.nomor_surat}</strong>{' '}
            (saat ini Revisi ke-{revisiSurat.revisi_ke}). Saat disimpan, sistem akan menampilkan
            perbandingan perubahan berdampingan sebelum menyimpan sebagai Revisi ke-
            {revisiSurat.revisi_ke + 1}.
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        <button
          type="button"
          id="tab-upload-pdf"
          onClick={() => setTab('pdf')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            tab === 'pdf' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <FileUp className="h-4 w-4" />
          Upload PDF (Tunggal / Bulk)
        </button>
        <button
          type="button"
          id="tab-input-manual"
          onClick={() => setTab('manual')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            tab === 'manual' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <FilePlus2 className="h-4 w-4" />
          Input Manual
        </button>
      </div>

      {tab === 'manual' ? (
        <SuratForm
          key={`manual-${formKey}`}
          mode="input"
          initialValue={manualInitial}
          onSaved={handleSavedSingleOrManual}
          submitLabel={revisiSurat ? 'Tinjau & Simpan Revisi' : 'Simpan Surat Tugas'}
        />
      ) : (
        <div className="space-y-5">
          {bulkNotice && (
            <div className="flex items-start justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
              <span>{bulkNotice}</span>
              <button
                type="button"
                onClick={() => setBulkNotice('')}
                className="rounded p-0.5 text-sky-700 hover:bg-sky-100"
                aria-label="Tutup pemberitahuan"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Dropzone saat belum ada PDF tunggal maupun antrean bulk */}
          {!bulkMode && !pdfResult && (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const dropped = Array.from(e.dataTransfer.files ?? []);
                  if (dropped.length > 0) void handleFilesSelected(dropped);
                }}
                className={`card flex flex-col items-center justify-center border-2 border-dashed px-6 py-12 text-center transition-colors ${
                  dragging
                    ? 'border-maritime-600 bg-maritime-50/70'
                    : 'border-slate-300 bg-white hover:border-slate-400'
                }`}
              >
                {extracting ? (
                  <div className="flex flex-col items-center gap-3 text-sm text-navy-900">
                    <Loader2 className="h-8 w-8 animate-spin text-maritime-600" />
                    <span className="font-semibold">Mengekstrak koordinat teks PDF...</span>
                  </div>
                ) : (
                  <>
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
                      <FileUp className="h-6 w-6" />
                    </div>
                    <h2 className="mt-4 text-base font-bold text-navy-900">
                      Pilih atau seret 1 atau banyak file PDF Surat Tugas
                    </h2>
                    <p className="mt-1 max-w-lg text-xs text-slate-500">
                      Ekstraksi dilakukan sepenuhnya di browser dengan pdf.js (maks. 5 MB/file,
                      hingga {MAX_BULK_FILES} file sekaligus). File PDF hanya dibaca untuk pratinjau
                      &amp; ekstraksi data, tidak disimpan ke Google Drive.
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        const list = Array.from(e.target.files ?? []);
                        if (list.length > 0) void handleFilesSelected(list);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-primary mt-5"
                    >
                      Pilih File PDF (1 atau Banyak)
                    </button>
                  </>
                )}
              </div>

              {extractError && (
                <div className="flex items-start gap-2 rounded-lg border border-overlap-200 bg-overlap-50 px-4 py-3 text-xs text-overlap-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-overlap-600" />
                  <span>{extractError}</span>
                </div>
              )}

              {/* Tombol Demo PDF Uji */}
              <div className="card p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                    <Sparkles className="h-3.5 w-3.5 text-maritime-600" />
                    <span>Muat Contoh PDF Uji (Ekstraksi Langsung pdf.js)</span>
                  </div>
                  <button
                    type="button"
                    id="btn-demo-pdf-bulk"
                    disabled={extracting}
                    onClick={() => void handleLoadAllDemoBulk()}
                    className="btn-secondary py-1 text-[11px] disabled:opacity-50"
                  >
                    <Layers className="h-3.5 w-3.5 text-maritime-600" />
                    Uji Bulk (4 Contoh PDF)
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {DEMO_PDF_LIST.map((demo) => (
                    <button
                      key={demo.key}
                      type="button"
                      id={`btn-demo-pdf-${demo.key}`}
                      disabled={extracting}
                      onClick={() => void handleLoadDemoPdf(demo.key)}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-left transition-colors hover:border-maritime-600 hover:bg-maritime-50/60 disabled:opacity-50"
                    >
                      <p className="text-xs font-bold text-navy-900">{demo.label}</p>
                      <p className="mt-1 text-[11px] leading-snug text-slate-500">
                        {demo.description}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Antrean Bulk Upload */}
          {bulkMode && !activeBulkItem && (
            <BulkPdfQueueView
              items={bulkQueue}
              evaluations={evaluations}
              unregisteredCandidates={unregisteredCandidates}
              extractingProgress={extractingProgress}
              savingProgress={savingProgress}
              batchSummary={batchSummary}
              onAddFiles={(files) => void handleFilesSelected(files)}
              onInspectItem={(queueId) => {
                setOcrError('');
                setOcrProgress(null);
                setActiveBulkId(queueId);
                setFormKey((k) => k + 1);
              }}
              onRemoveItem={handleRemoveBulkItem}
              onClearQueue={handleClearQueue}
              onSaveAll={(includeOverlap) => void handleBulkSaveAll(includeOverlap)}
              onRetryFailed={() => void handleBulkRetryFailed()}
              onOpenBulkAddPegawai={() => setBulkAddPegOpen(true)}
              onDismissBatchSummary={() => setBatchSummary(null)}
            />
          )}

          {/* Split-screen pratinjau PDF + form tinjauan (1 file tunggal ATAU tinjau item bulk) */}
          {showSingleOrInspectView && displayedPdfResult && pdfInitial && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {bulkMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setOcrError('');
                        setOcrProgress(null);
                        setActiveBulkId(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-slate-100"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Kembali ke Antrean ({bulkQueue.length} file)
                    </button>
                  )}
                  <span className="font-semibold text-navy-900">File aktif:</span>
                  <span className="font-mono text-slate-600">{displayedFileName}</span>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      displayedPdfResult.parsed.rawTextEmpty
                        ? 'bg-amber-50 text-amber-800'
                        : displayedPdfResult.extractionSource === 'ocr'
                        ? 'bg-sky-50 text-sky-800'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {displayedPdfResult.parsed.rawTextEmpty
                      ? '0 item teks (Scan)'
                      : displayedPdfResult.extractionSource === 'ocr'
                      ? `OCR Beta · ${displayedPdfResult.parsed.personil.length} personil`
                      : `${displayedPdfResult.parsed.personil.length} personil terdeteksi`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {bulkMode && <SyncMasterPegawaiButton variant="compact" />}
                  {!bulkMode && (
                    <>
                      <input
                        ref={addMoreInputRef}
                        type="file"
                        multiple
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          const list = Array.from(e.target.files ?? []);
                          if (list.length > 0) void handleFilesSelected(list);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => addMoreInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-navy-900 hover:border-maritime-600 hover:bg-slate-50"
                      >
                        <Layers className="h-3.5 w-3.5 text-maritime-600" />
                        Tambah PDF (Bulk)
                      </button>
                      <button
                        type="button"
                        onClick={clearSinglePdf}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        Ganti PDF
                      </button>
                    </>
                  )}
                </div>
              </div>

              {(displayedPdfResult.parsed.rawTextEmpty ||
                (displayedPdfResult.extractionSource === 'pdf-text' &&
                  displayedPdfResult.items.length < 10)) && (
                <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-4 text-xs text-sky-950">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 font-bold text-navy-900">
                        <ScanText className="h-4 w-4 text-maritime-600" />
                        <span>PDF terdeteksi sebagai hasil scan / minim teks digital</span>
                      </div>
                      <p className="text-slate-600">
                        Anda dapat langsung mengisi form secara manual sambil melihat pratinjau, atau
                        mencoba OCR lokal di browser (Beta, ±5–15 detik/halaman, tanpa mengirim file
                        ke server).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRunOcr()}
                      disabled={ocrRunning}
                      className="btn-secondary shrink-0 border-sky-300 bg-white text-navy-900 hover:bg-sky-50 disabled:opacity-60"
                    >
                      {ocrRunning ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin text-maritime-600" />
                          <span>Memproses OCR...</span>
                        </>
                      ) : (
                        <>
                          <ScanText className="h-4 w-4 text-maritime-600" />
                          <span>Coba OCR di Browser (Beta)</span>
                        </>
                      )}
                    </button>
                  </div>

                  {ocrRunning && ocrProgress && (
                    <div className="mt-3 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-medium text-sky-900">
                        <span>
                          Hal. {ocrProgress.page}/{ocrProgress.totalPages}: {ocrProgress.status}
                        </span>
                        <span className="tabular-nums">
                          {Math.round(ocrProgress.progress * 100)}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-sky-200/80">
                        <div
                          className="h-full bg-maritime-600 transition-all duration-200"
                          style={{ width: `${Math.round(ocrProgress.progress * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {ocrError && (
                    <div className="mt-3 flex items-start gap-2 rounded-lg border border-overlap-200 bg-overlap-50 px-3 py-2 text-xs text-overlap-700">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-overlap-600" />
                      <span>{ocrError}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                <div className="h-[520px] lg:sticky lg:top-6 lg:col-span-5 lg:h-[calc(100vh-7rem)]">
                  <PdfPreview
                    arrayBuffer={displayedPdfResult.arrayBuffer}
                    pageCount={displayedPdfResult.pageCount}
                    fileName={displayedFileName}
                  />
                </div>
                <div className="lg:col-span-7">
                  <SuratForm
                    key={`pdf-${activeBulkId ?? 'single'}-${formKey}`}
                    mode="input"
                    initialValue={pdfInitial}
                    parseWarnings={parseWarnings}
                    onSaved={bulkMode ? handleSavedFromBulkInspect : handleSavedSingleOrManual}
                    submitLabel={bulkMode ? 'Simpan & Kembali ke Antrean' : undefined}
                  />
                </div>
              </div>

              <PdfDiagnosticPanel fileName={displayedFileName} result={displayedPdfResult} />
            </div>
          )}
        </div>
      )}

      <BulkAddPegawaiModal
        open={bulkAddPegOpen}
        onClose={() => setBulkAddPegOpen(false)}
        candidates={unregisteredCandidates}
        units={activeUnits}
        onSuccess={(res) => void handleBulkAddPegawaiSuccess(res)}
      />
    </div>
  );
}
