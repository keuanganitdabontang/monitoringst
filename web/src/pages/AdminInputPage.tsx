import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  FilePlus2,
  FileUp,
  GitBranch,
  Loader2,
  RotateCcw,
  ScanText,
  Sparkles,
  X,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { PdfDiagnosticPanel } from '../components/PdfDiagnosticPanel';
import { PdfPreview } from '../components/PdfPreview';
import { SuratForm, type SuratFormInitialValue } from '../components/SuratForm';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';
import { todayJakartaIso } from '../domain/tanggal';
import { buildDemoPdfFile, DEMO_PDF_LIST, type DemoPdfSpec } from '../parser/demoPdfGenerator';
import { extractPdfFile, type PdfExtractionResult } from '../parser/extractPdf';
import type { OcrProgressInfo } from '../parser/ocrPdf';
import type { ParseWarning } from '../parser/types';

const MAX_PDF_BYTES = 5 * 1024 * 1024;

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
    personil: [],
  };
}

export function AdminInputPage() {
  const { isAdmin } = useAuth();
  const { suratById, penugasanBySuratId, invalidate } = useDashboard();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const revisiId = searchParams.get('revisi');
  const revisiSurat = revisiId ? suratById.get(revisiId) : undefined;

  const [tab, setTab] = useState<'pdf' | 'manual'>(revisiId ? 'manual' : 'pdf');
  const [dragging, setDragging] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [pdfResult, setPdfResult] = useState<PdfExtractionResult | null>(null);
  const [pdfFileName, setPdfFileName] = useState('');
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

  const pdfInitial: SuratFormInitialValue | null = useMemo(() => {
    if (!pdfResult) return null;
    const p = pdfResult.parsed;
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
      personil: p.personil.map((person) => ({
        id_pegawai: person.id_pegawai,
        jenis_id: person.jenis_id,
        nama_snapshot: person.nama_snapshot,
        peran: person.peran,
        jumlah_hari: person.jumlah_hari,
        urutan: person.urutan,
      })),
    };
  }, [pdfResult]);

  if (!isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  const processFile = async (file: File) => {
    setExtractError('');
    setOcrError('');
    setOcrProgress(null);
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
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

  const handleLoadDemoPdf = async (key: DemoPdfSpec['key']) => {
    const file = buildDemoPdfFile(key);
    await processFile(file);
  };

  const handleRunOcr = async () => {
    if (!pdfResult || ocrRunning) return;
    setOcrError('');
    setOcrRunning(true);
    setOcrProgress({
      page: 1,
      totalPages: Math.max(1, Math.min(pdfResult.pageCount, 5)),
      status: 'Memuat modul OCR di browser...',
      progress: 0,
    });
    try {
      const { runBrowserOcrOnPdf } = await import('../parser/ocrPdf');
      const ocrRes = await runBrowserOcrOnPdf(
        pdfResult.arrayBuffer,
        pdfResult.pageCount,
        (info) => setOcrProgress(info)
      );
      setPdfResult(ocrRes);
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

  const clearPdf = () => {
    setPdfResult(null);
    setPdfFileName('');
    setExtractError('');
    setOcrError('');
    setOcrProgress(null);
    setOcrRunning(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleResetDemo = async () => {
    apiClient.resetMockDb();
    clearPdf();
    await invalidate();
  };

  const handleSaved = (result: { id: string }) => {
    navigate(`/surat/${encodeURIComponent(result.id)}`);
  };

  const parseWarnings: ParseWarning[] = pdfResult?.parsed.peringatan ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">
            Input Surat Tugas
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Unggah PDF untuk ekstraksi otomatis berbasis koordinat di browser, atau input manual
          </p>
        </div>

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
          Upload PDF (Ekstraksi Otomatis)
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
          onSaved={handleSaved}
          submitLabel={revisiSurat ? 'Tinjau & Simpan Revisi' : 'Simpan Surat Tugas'}
        />
      ) : (
        <div className="space-y-5">
          {/* Dropzone saat belum ada PDF */}
          {!pdfResult && (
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
                  const f = e.dataTransfer.files?.[0];
                  if (f) processFile(f);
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
                      Pilih atau seret file PDF Surat Tugas
                    </h2>
                    <p className="mt-1 max-w-md text-xs text-slate-500">
                      Ekstraksi dilakukan sepenuhnya di browser dengan pdf.js (maksimal 5 MB). File
                      PDF hanya dibaca untuk pratinjau &amp; ekstraksi data, tidak disimpan ke Google
                      Drive.
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) processFile(f);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-primary mt-5"
                    >
                      Pilih File PDF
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
                <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                  <Sparkles className="h-3.5 w-3.5 text-maritime-600" />
                  <span>Muat Contoh PDF Uji (Ekstraksi Langsung pdf.js)</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {DEMO_PDF_LIST.map((demo) => (
                    <button
                      key={demo.key}
                      type="button"
                      id={`btn-demo-pdf-${demo.key}`}
                      disabled={extracting}
                      onClick={() => handleLoadDemoPdf(demo.key)}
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

          {/* Split-screen pratinjau PDF + form tinjauan */}
          {pdfResult && pdfInitial && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-navy-900">File aktif:</span>
                  <span className="font-mono text-slate-600">{pdfFileName}</span>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      pdfResult.parsed.rawTextEmpty
                        ? 'bg-amber-50 text-amber-800'
                        : pdfResult.extractionSource === 'ocr'
                        ? 'bg-sky-50 text-sky-800'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {pdfResult.parsed.rawTextEmpty
                      ? '0 item teks (Scan)'
                      : pdfResult.extractionSource === 'ocr'
                      ? `OCR Beta · ${pdfResult.parsed.personil.length} personil`
                      : `${pdfResult.parsed.personil.length} personil terdeteksi`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={clearPdf}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" />
                  Ganti PDF
                </button>
              </div>

              {(pdfResult.parsed.rawTextEmpty ||
                (pdfResult.extractionSource === 'pdf-text' && pdfResult.items.length < 10)) && (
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
                      onClick={handleRunOcr}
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
                    arrayBuffer={pdfResult.arrayBuffer}
                    pageCount={pdfResult.pageCount}
                    fileName={pdfFileName}
                  />
                </div>
                <div className="lg:col-span-7">
                  <SuratForm
                    key={`pdf-${formKey}`}
                    mode="input"
                    initialValue={pdfInitial}
                    parseWarnings={parseWarnings}
                    onSaved={handleSaved}
                  />
                </div>
              </div>

              <PdfDiagnosticPanel fileName={pdfFileName} result={pdfResult} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
