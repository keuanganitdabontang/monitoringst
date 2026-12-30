import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FilePlus2,
  FileUp,
  GitBranch,
  Loader2,
  RotateCcw,
  Save,
  ScanText,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  BulkItemEvaluation,
  BulkItemStatus,
  BulkQueueItem,
  UnregisteredPegawaiCandidate,
} from '../domain/bulkQueue';
import { formatRentangTanggal } from '../domain/tanggal';
import { SyncMasterPegawaiBanner, SyncMasterPegawaiButton } from './SyncMasterPegawaiButton';

type FilterKey = 'ALL' | 'ready' | 'overlap' | 'rev_dup' | 'review_scan' | 'saved' | 'error';

interface BulkPdfQueueViewProps {
  items: BulkQueueItem[];
  evaluations: Map<string, BulkItemEvaluation>;
  unregisteredCandidates: UnregisteredPegawaiCandidate[];
  extractingProgress: { current: number; total: number } | null;
  savingProgress: { current: number; total: number; currentFile: string } | null;
  batchSummary: { saved: number; failed: number } | null;
  onAddFiles: (files: File[]) => void;
  onInspectItem: (queueId: string) => void;
  onRemoveItem: (queueId: string) => void;
  onClearQueue: () => void;
  onSaveAll: (includeOverlap: boolean) => void;
  onRetryFailed: () => void;
  onOpenBulkAddPegawai: () => void;
  onDismissBatchSummary: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function statusBadge(status: BulkItemStatus): { label: string; cls: string } {
  switch (status) {
    case 'extracting':
      return { label: 'Membaca PDF...', cls: 'bg-slate-100 text-slate-600' };
    case 'ready':
      return { label: 'Siap Simpan', cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200' };
    case 'overlap':
      return { label: 'Tumpang Tindih', cls: 'bg-overlap-50 text-overlap-700 border border-overlap-200' };
    case 'revision':
      return { label: 'Revisi', cls: 'bg-amber-50 text-amber-800 border border-amber-200' };
    case 'duplicate_in_batch':
      return { label: 'Duplikat Batch', cls: 'bg-orange-50 text-orange-800 border border-orange-200' };
    case 'needs_review':
      return { label: 'Perlu Koreksi', cls: 'bg-amber-50 text-amber-900 border border-amber-300' };
    case 'scan':
      return { label: 'PDF Scan', cls: 'bg-sky-50 text-sky-800 border border-sky-200' };
    case 'saving':
      return { label: 'Menyimpan...', cls: 'bg-sky-50 text-sky-700 border border-sky-200' };
    case 'saved':
      return { label: 'Tersimpan', cls: 'bg-emerald-100 text-emerald-800 border border-emerald-300' };
    case 'error':
      return { label: 'Gagal', cls: 'bg-overlap-100 text-overlap-700 border border-overlap-300' };
  }
}

export function BulkPdfQueueView({
  items,
  evaluations,
  unregisteredCandidates,
  extractingProgress,
  savingProgress,
  batchSummary,
  onAddFiles,
  onInspectItem,
  onRemoveItem,
  onClearQueue,
  onSaveAll,
  onRetryFailed,
  onOpenBulkAddPegawai,
  onDismissBatchSummary,
}: BulkPdfQueueViewProps) {
  const addInputRef = useRef<HTMLInputElement | null>(null);
  const [filter, setFilter] = useState<FilterKey>('ALL');
  const [includeOverlap, setIncludeOverlap] = useState(false);
  const [dragging, setDragging] = useState(false);

  const counts = useMemo(() => {
    let ready = 0;
    let overlap = 0;
    let revDup = 0;
    let reviewScan = 0;
    let saved = 0;
    let error = 0;
    let saveableFailed = 0;

    for (const item of items) {
      const ev = evaluations.get(item.queueId);
      const st = ev?.status ?? 'extracting';
      if (st === 'ready') ready += 1;
      else if (st === 'overlap') overlap += 1;
      else if (st === 'revision' || st === 'duplicate_in_batch') revDup += 1;
      else if (st === 'needs_review' || st === 'scan') reviewScan += 1;
      else if (st === 'saved') saved += 1;
      else if (st === 'error') {
        error += 1;
        if (item.saveState === 'error' && item.draft) saveableFailed += 1;
      }
    }
    return { ready, overlap, revDup, reviewScan, saved, error, saveableFailed };
  }, [items, evaluations]);

  const filteredItems = useMemo(() => {
    if (filter === 'ALL') return items;
    return items.filter((item) => {
      const st = evaluations.get(item.queueId)?.status ?? 'extracting';
      if (filter === 'ready') return st === 'ready';
      if (filter === 'overlap') return st === 'overlap';
      if (filter === 'rev_dup') return st === 'revision' || st === 'duplicate_in_batch';
      if (filter === 'review_scan') return st === 'needs_review' || st === 'scan';
      if (filter === 'saved') return st === 'saved';
      if (filter === 'error') return st === 'error';
      return true;
    });
  }, [items, evaluations, filter]);

  const saveableCount = counts.ready + (includeOverlap ? counts.overlap : 0);
  const isBusy = Boolean(extractingProgress || savingProgress);

  const filterButtons: { key: FilterKey; label: string; count: number }[] = [
    { key: 'ALL', label: 'Semua', count: items.length },
    { key: 'ready', label: 'Siap', count: counts.ready },
    { key: 'overlap', label: 'Tumpang Tindih', count: counts.overlap },
    { key: 'rev_dup', label: 'Revisi / Duplikat', count: counts.revDup },
    { key: 'review_scan', label: 'Perlu Koreksi / Scan', count: counts.reviewScan },
    { key: 'saved', label: 'Tersimpan', count: counts.saved },
    { key: 'error', label: 'Gagal', count: counts.error },
  ];

  return (
    <div
      className="space-y-4"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const dropped = Array.from(e.dataTransfer.files ?? []);
        if (dropped.length > 0) onAddFiles(dropped);
      }}
    >
      {/* Toolbar antrean */}
      <div
        className={`card flex flex-wrap items-center justify-between gap-3 p-4 transition-colors ${
          dragging ? 'border-2 border-dashed border-maritime-600 bg-maritime-50/70' : ''
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-900 text-white">
            <FileUp className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-navy-900">
              Antrean Bulk Upload PDF ({items.length} file)
            </h2>
            <p className="text-[11px] text-slate-500">
              File hanya dibaca di browser (tidak disimpan ke Drive) · Seret PDF lain ke sini untuk menambah
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={addInputRef}
            type="file"
            multiple
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []);
              if (list.length > 0) onAddFiles(list);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => addInputRef.current?.click()}
            disabled={isBusy}
            className="btn-secondary py-1.5 text-xs disabled:opacity-50"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            Tambah PDF Lain
          </button>
          <SyncMasterPegawaiButton variant="compact" />
          <button
            type="button"
            onClick={onClearQueue}
            disabled={isBusy}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-overlap-200 hover:bg-overlap-50 hover:text-overlap-700 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Kosongkan Antrean
          </button>
        </div>
      </div>

      {/* Ringkasan sinkronisasi jika baru dijalankan */}
      <SyncMasterPegawaiBanner />

      {/* Ringkasan hasil simpan massal */}
      {batchSummary && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            batchSummary.failed > 0
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : 'border-emerald-200 bg-emerald-50 text-emerald-950'
          }`}
        >
          <div className="flex items-start gap-2">
            {batchSummary.failed > 0 ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            )}
            <span>
              Simpan massal selesai: <strong>{batchSummary.saved} berhasil disimpan</strong>
              {batchSummary.failed > 0 && (
                <>
                  {' '}
                  · <strong>{batchSummary.failed} gagal</strong> (gunakan tombol{' '}
                  <strong>Coba Ulang yang Gagal</strong> atau klik <strong>Tinjau / Edit</strong>)
                </>
              )}
              .
            </span>
          </div>
          <button
            type="button"
            onClick={onDismissBatchSummary}
            className="rounded p-0.5 opacity-60 hover:opacity-100"
            aria-label="Tutup ringkasan simpan massal"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Banner pegawai baru belum ada di Master */}
      {unregisteredCandidates.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-orange-200 bg-orange-50/80 px-4 py-3 text-xs text-orange-950 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
            <div>
              <p className="font-bold">
                {unregisteredCandidates.length} pegawai baru (NIP/NIK valid) belum ada di Master Pegawai
              </p>
              <p className="mt-0.5 text-[11px] text-orange-800">
                Tidak memblokir proses simpan surat tugas. Anda dapat menambahkannya sekarang atau
                menyinkronkan ulang jika baru diubah di Google Sheet.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenBulkAddPegawai}
            disabled={isBusy}
            className="btn-secondary shrink-0 border-orange-300 bg-white text-orange-900 hover:bg-orange-100 disabled:opacity-50"
          >
            <UserPlus className="h-3.5 w-3.5 text-orange-600" />
            <span>Tambahkan Semua ke Master ({unregisteredCandidates.length})</span>
          </button>
        </div>
      )}

      {/* Panel aksi Simpan Semua + Progress */}
      <div className="card space-y-3 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-navy-900">
              Siap disimpan massal: <span className="text-emerald-700">{counts.ready} bersih</span>
              {counts.overlap > 0 && (
                <span className="text-overlap-700"> · {counts.overlap} tumpang tindih</span>
              )}
              {counts.revDup > 0 && (
                <span className="text-amber-800">
                  {' '}
                  · {counts.revDup} revisi/duplikat (ditahan)
                </span>
              )}
              {counts.reviewScan > 0 && (
                <span className="text-slate-600">
                  {' '}
                  · {counts.reviewScan} perlu koreksi/scan (ditahan)
                </span>
              )}
            </p>
            {counts.overlap > 0 && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={includeOverlap}
                  onChange={(e) => setIncludeOverlap(e.target.checked)}
                  disabled={isBusy}
                  className="h-4 w-4 rounded border-slate-300 text-overlap-600"
                />
                <span>
                  Sertakan <strong>{counts.overlap}</strong> file berstatus Tumpang Tindih dalam
                  Simpan Semua
                </span>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {counts.saveableFailed > 0 && (
              <button
                type="button"
                onClick={onRetryFailed}
                disabled={isBusy}
                className="btn-secondary border-overlap-200 bg-overlap-50 py-2 text-xs text-overlap-700 hover:bg-overlap-100 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Coba Ulang yang Gagal ({counts.saveableFailed})
              </button>
            )}
            <button
              type="button"
              id="btn-bulk-save-all"
              onClick={() => onSaveAll(includeOverlap)}
              disabled={isBusy || saveableCount === 0}
              className="btn-primary py-2 text-xs disabled:opacity-50"
            >
              {savingProgress ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>
                {savingProgress
                  ? `Menyimpan ${savingProgress.current}/${savingProgress.total}...`
                  : `Simpan Semua yang Siap (${saveableCount})`}
              </span>
            </button>
          </div>
        </div>

        {(extractingProgress || savingProgress) && (
          <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-700">
              <span>
                {extractingProgress
                  ? `Mengekstrak teks PDF (${extractingProgress.current}/${extractingProgress.total})...`
                  : savingProgress
                  ? `Menyimpan (${savingProgress.current}/${savingProgress.total}): ${savingProgress.currentFile}`
                  : ''}
              </span>
              <span className="tabular-nums">
                {extractingProgress
                  ? Math.round((extractingProgress.current / extractingProgress.total) * 100)
                  : savingProgress
                  ? Math.round((savingProgress.current / savingProgress.total) * 100)
                  : 0}
                %
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-maritime-600 transition-all duration-200"
                style={{
                  width: `${
                    extractingProgress
                      ? Math.round((extractingProgress.current / extractingProgress.total) * 100)
                      : savingProgress
                      ? Math.round((savingProgress.current / savingProgress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Filter status */}
      <div className="flex flex-wrap gap-1.5">
        {filterButtons.map((fb) => (
          <button
            key={fb.key}
            type="button"
            onClick={() => setFilter(fb.key)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
              filter === fb.key
                ? 'border-navy-900 bg-navy-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <span>{fb.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.2 tabular-nums text-[10px] ${
                filter === fb.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {fb.count}
            </span>
          </button>
        ))}
      </div>

      {/* Tabel antrean */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">File PDF</th>
                <th className="px-4 py-3">Nomor &amp; Periode</th>
                <th className="px-4 py-3">Personil</th>
                <th className="px-4 py-3">Status &amp; Catatan</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada file pada filter status ini.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const ev = evaluations.get(item.queueId);
                  const st = ev?.status ?? 'extracting';
                  const badge = statusBadge(st);
                  const d = item.draft;
                  return (
                    <tr
                      key={item.queueId}
                      className={
                        st === 'saved'
                          ? 'bg-emerald-50/30'
                          : st === 'overlap'
                          ? 'bg-overlap-50/30 hover:bg-overlap-50/50'
                          : 'hover:bg-slate-50'
                      }
                    >
                      <td className="max-w-[230px] px-4 py-3 align-top">
                        <p className="truncate font-mono text-[11px] font-semibold text-navy-900" title={item.fileName}>
                          {item.fileName}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {formatFileSize(item.fileSize)}
                          {item.pdfResult ? ` · ${item.pdfResult.pageCount} hal` : ''}
                          {item.pdfResult?.extractionSource === 'ocr' ? ' · OCR Beta' : ''}
                        </p>
                      </td>

                      <td className="min-w-[180px] px-4 py-3 align-top">
                        {d ? (
                          <>
                            <p className="font-mono text-[11px] font-semibold text-slate-800">
                              {d.nomor_surat || <span className="italic text-amber-700">(nomor kosong)</span>}
                            </p>
                            <p className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                              {d.tanggal_mulai && d.tanggal_selesai
                                ? `${formatRentangTanggal(d.tanggal_mulai, d.tanggal_selesai)} (${d.jumlah_hari} hr ${d.satuan_hari})`
                                : '-'}
                            </p>
                          </>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 align-top">
                        {d ? (
                          <div className="space-y-0.5">
                            <p className="font-semibold tabular-nums text-navy-900">
                              {d.personil.length} org
                            </p>
                            {ev && ev.unregisteredCount > 0 && st !== 'saved' && (
                              <span className="inline-block rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-medium text-orange-700">
                                {ev.unregisteredCount} blm di master
                              </span>
                            )}
                            {ev && ev.missingNipCount > 0 && (
                              <span className="inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                                {ev.missingNipCount} tanpa NIP
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      <td className="max-w-[280px] px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                          >
                            {st === 'extracting' || st === 'saving' ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : st === 'revision' ? (
                              <GitBranch className="h-3 w-3" />
                            ) : st === 'duplicate_in_batch' ? (
                              <Copy className="h-3 w-3" />
                            ) : st === 'scan' ? (
                              <ScanText className="h-3 w-3" />
                            ) : st === 'saved' ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : st === 'overlap' || st === 'error' || st === 'needs_review' ? (
                              <AlertTriangle className="h-3 w-3" />
                            ) : null}
                            {badge.label}
                          </span>
                        </div>
                        {ev && ev.issues.length > 0 && (
                          <p className="mt-1 text-[11px] leading-snug text-slate-600">
                            {ev.issues[0]}
                            {ev.issues.length > 1 ? ` (+${ev.issues.length - 1} lainnya)` : ''}
                          </p>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                        <div className="inline-flex items-center gap-1.5">
                          {st === 'saved' && item.savedResult ? (
                            <Link
                              to={`/surat/${encodeURIComponent(item.savedResult.id)}`}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Lihat Surat
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onInspectItem(item.queueId)}
                              disabled={st === 'extracting' || st === 'saving' || !item.pdfResult}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:border-maritime-600 hover:bg-slate-50 disabled:opacity-40"
                            >
                              <Eye className="h-3 w-3" />
                              Tinjau / Edit
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.queueId)}
                            disabled={st === 'saving'}
                            className="rounded-md border border-slate-200 bg-white p-1 text-slate-400 hover:border-overlap-200 hover:bg-overlap-50 hover:text-overlap-600 disabled:opacity-40"
                            title="Hapus dari antrean"
                            aria-label={`Hapus ${item.fileName}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
