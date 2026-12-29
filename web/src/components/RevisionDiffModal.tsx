import { GitCompare, X } from 'lucide-react';
import { formatTanggalPendek } from '../domain/tanggal';
import type { Penugasan, SuratInputPayload, SuratTugas } from '../types/models';

interface RevisionDiffModalProps {
  open: boolean;
  oldSurat: SuratTugas;
  oldPenugasan: Penugasan[];
  newDraft: SuratInputPayload;
  submitting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

interface DiffField {
  label: string;
  oldVal: string;
  newVal: string;
  changed: boolean;
}

export function RevisionDiffModal({
  open,
  oldSurat,
  oldPenugasan,
  newDraft,
  submitting = false,
  onCancel,
  onConfirm,
}: RevisionDiffModalProps) {
  if (!open) return null;

  const oldPersonilSummary = oldPenugasan
    .map((p) => `${p.id_pegawai} (${p.peran}, ${p.jumlah_hari}h)`)
    .sort()
    .join('\n');
  const newPersonilSummary = newDraft.personil
    .map((p) => `${p.id_pegawai} (${p.peran}, ${p.jumlah_hari}h)`)
    .sort()
    .join('\n');

  const fields: DiffField[] = [
    {
      label: 'Tanggal Terbit',
      oldVal: formatTanggalPendek(oldSurat.tanggal_terbit),
      newVal: formatTanggalPendek(newDraft.tanggal_terbit),
      changed: oldSurat.tanggal_terbit !== newDraft.tanggal_terbit,
    },
    {
      label: 'Periode Penugasan',
      oldVal: `${formatTanggalPendek(oldSurat.tanggal_mulai)} s.d. ${formatTanggalPendek(oldSurat.tanggal_selesai)}`,
      newVal: `${formatTanggalPendek(newDraft.tanggal_mulai)} s.d. ${formatTanggalPendek(newDraft.tanggal_selesai)}`,
      changed:
        oldSurat.tanggal_mulai !== newDraft.tanggal_mulai ||
        oldSurat.tanggal_selesai !== newDraft.tanggal_selesai,
    },
    {
      label: 'Satuan & Jumlah Hari',
      oldVal: `${oldSurat.jumlah_hari} hari ${oldSurat.satuan_hari}`,
      newVal: `${newDraft.jumlah_hari} hari ${newDraft.satuan_hari}`,
      changed:
        oldSurat.jumlah_hari !== newDraft.jumlah_hari ||
        oldSurat.satuan_hari !== newDraft.satuan_hari,
    },
    {
      label: 'Perihal',
      oldVal: oldSurat.perihal,
      newVal: newDraft.perihal,
      changed: oldSurat.perihal.trim() !== newDraft.perihal.trim(),
    },
    {
      label: 'Daftar Personil',
      oldVal: `${oldPenugasan.length} personil\n${oldPenilNames(oldPenugasan)}`,
      newVal: `${newDraft.personil.length} personil\n${newDraft.personil
        .map((p, i) => `${i + 1}. ${p.nama_snapshot} — ${p.peran} (${p.jumlah_hari}h)`)
        .join('\n')}`,
      changed: oldPersonilSummary !== newPersonilSummary,
    },
  ];

  const changedCount = fields.filter((f) => f.changed).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-amber-200 bg-amber-50 px-5 py-4 rounded-t-xl">
          <div className="flex items-start gap-3">
            <GitCompare className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <h2 className="text-base font-bold text-amber-950">
                Nomor Surat Sudah Ada — Konfirmasi Revisi
              </h2>
              <p className="mt-0.5 text-xs text-amber-900/80">
                Nomor <strong className="font-mono">{oldSurat.nomor_surat}</strong> saat ini berada pada{' '}
                <strong>Revisi ke-{oldSurat.revisi_ke}</strong>. Memperbarui akan membuat{' '}
                <strong>Revisi ke-{oldSurat.revisi_ke + 1}</strong> dan menyimpan versi lama ke riwayat.
                ({changedCount} bagian berubah)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-amber-800/70 hover:bg-amber-100"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="w-40 border-b border-slate-200 px-3 py-2.5">Bagian</th>
                  <th className="border-b border-slate-200 px-3 py-2.5">
                    Data Lama (Rev. {oldSurat.revisi_ke})
                  </th>
                  <th className="border-b border-slate-200 px-3 py-2.5">
                    Data Baru (Rev. {oldSurat.revisi_ke + 1})
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {fields.map((f) => (
                  <tr key={f.label} className={f.changed ? 'bg-amber-50/40' : 'bg-white'}>
                    <td className="px-3 py-2.5 align-top font-semibold text-slate-700">
                      {f.label}
                      {f.changed && (
                        <span className="ml-1.5 inline-block rounded bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          Berubah
                        </span>
                      )}
                    </td>
                    <td className="whitespace-pre-line px-3 py-2.5 align-top text-slate-600">
                      {f.oldVal}
                    </td>
                    <td
                      className={`whitespace-pre-line px-3 py-2.5 align-top ${
                        f.changed ? 'font-medium text-amber-950' : 'text-slate-600'
                      }`}
                    >
                      {f.newVal}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5">
          <button type="button" onClick={onCancel} disabled={submitting} className="btn-secondary">
            Batal
          </button>
          <button
            type="button"
            id="btn-confirm-revisi"
            onClick={onConfirm}
            disabled={submitting}
            className="btn-primary"
          >
            {submitting ? 'Memproses Revisi...' : 'Perbarui Sebagai Revisi'}
          </button>
        </div>
      </div>
    </div>
  );
}

function oldPenilNames(list: Penugasan[]): string {
  return [...list]
    .sort((a, b) => a.urutan - b.urutan)
    .map((p, i) => `${i + 1}. ${p.nama_snapshot} — ${p.peran} (${p.jumlah_hari}h)`)
    .join('\n');
}
