import { AlertTriangle, X } from 'lucide-react';
import { formatRentangTanggal } from '../domain/tanggal';
import type { OverlapCase } from '../types/models';

interface OverlapWarningModalProps {
  open: boolean;
  cases: OverlapCase[];
  submitting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function OverlapWarningModal({
  open,
  cases,
  submitting = false,
  onCancel,
  onConfirm,
}: OverlapWarningModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl rounded-xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-overlap-200 bg-overlap-50 px-5 py-4 rounded-t-xl">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-overlap-600" />
            <div>
              <h2 className="text-base font-bold text-overlap-700">
                Peringatan Tumpang Tindih Penugasan ({cases.length})
              </h2>
              <p className="mt-0.5 text-xs text-overlap-700/80">
                Personil berikut memiliki surat tugas aktif lain dengan hari aktif yang beririsan.
                Anda tetap dapat menyimpan surat ini bila diperlukan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-overlap-700/70 hover:bg-overlap-100"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-5">
          <div className="space-y-2.5">
            {cases.map((c) => {
              const lawanNomor = c.nomor_a === 'DRAF' || c.surat_a_id === '__DRAFT__' ? c.nomor_b : c.nomor_a;
              const lawanPerihal =
                c.nomor_a === 'DRAF' || c.surat_a_id === '__DRAFT__' ? c.perihal_b : c.perihal_a;
              return (
                <div
                  key={c.id}
                  className="rounded-lg border border-overlap-200 bg-overlap-50/50 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{c.nama_pegawai}</span>
                    <span className="rounded-full bg-overlap-100 px-2 py-0.5 font-semibold text-overlap-700 tabular-nums">
                      {c.jumlah_hari_irisan} hari irisan
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-slate-700">
                    Bentrok dengan: <strong className="text-overlap-700">{lawanNomor}</strong>
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-slate-600">{lawanPerihal}</p>
                  <p className="mt-1 text-overlap-700 tabular-nums">
                    Tanggal irisan: {formatRentangTanggal(c.irisan_mulai, c.irisan_selesai)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5">
          <button type="button" onClick={onCancel} disabled={submitting} className="btn-secondary">
            Kembali &amp; Periksa
          </button>
          <button
            type="button"
            id="btn-confirm-overlap-save"
            onClick={onConfirm}
            disabled={submitting}
            className="btn-danger"
          >
            {submitting ? 'Menyimpan...' : 'Simpan Tetap'}
          </button>
        </div>
      </div>
    </div>
  );
}
