import { useEffect, useState } from 'react';
import { AlertTriangle, UserPlus, X } from 'lucide-react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { UnregisteredPegawaiCandidate } from '../domain/bulkQueue';
import type { AddPegawaiInput, BulkAddPegawaiResult, RefUnit } from '../types/models';

interface EditableCandidate extends UnregisteredPegawaiCandidate {
  selected: boolean;
  jabatan: string;
  unit: string;
}

interface BulkAddPegawaiModalProps {
  open: boolean;
  onClose: () => void;
  candidates: UnregisteredPegawaiCandidate[];
  units: RefUnit[];
  onSuccess: (result: BulkAddPegawaiResult) => void;
}

export function BulkAddPegawaiModal({
  open,
  onClose,
  candidates,
  units,
  onSuccess,
}: BulkAddPegawaiModalProps) {
  const { token } = useAuth();
  const [rows, setRows] = useState<EditableCandidate[]>([]);
  const [bulkUnit, setBulkUnit] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setRows(
      candidates.map((c) => ({
        ...c,
        selected: true,
        jabatan: '',
        unit: '',
      }))
    );
    setBulkUnit('');
    setError('');
  }, [open, candidates]);

  if (!open) return null;

  const selectedRows = rows.filter((r) => r.selected);

  const updateRow = (idx: number, patch: Partial<EditableCandidate>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const toggleAll = (checked: boolean) => {
    setRows((prev) => prev.map((r) => ({ ...r, selected: checked })));
  };

  const applyUnitToAll = () => {
    setRows((prev) => prev.map((r) => (r.selected ? { ...r, unit: bulkUnit } : r)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!token) {
      setError('Sesi admin tidak aktif. Silakan login ulang.');
      return;
    }
    if (selectedRows.length === 0) {
      setError('Pilih minimal 1 pegawai untuk ditambahkan.');
      return;
    }
    for (const r of selectedRows) {
      if (!r.nama.trim() || !r.nama_lengkap.trim()) {
        setError(`Nama dan Nama Lengkap wajib diisi untuk NIP/NIK ${r.id_pegawai}.`);
        return;
      }
    }

    const records: AddPegawaiInput[] = selectedRows.map((r) => ({
      id_pegawai: r.id_pegawai,
      jenis_id: r.jenis_id,
      nama: r.nama.trim(),
      nama_lengkap: r.nama_lengkap.trim(),
      jabatan: r.jabatan.trim(),
      unit: r.unit.trim(),
    }));

    setSaving(true);
    try {
      const res = await apiClient.addPegawaiBulk(token, records);
      if (!res.ok || !res.data) {
        setError(res.error?.message || 'Gagal menambahkan pegawai ke Master.');
        return;
      }
      if (res.data.added.length === 0 && res.data.errors.length > 0) {
        setError(res.data.errors.map((err) => `${err.id_pegawai}: ${err.message}`).join(' · '));
        return;
      }
      onSuccess(res.data);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const allChecked = rows.length > 0 && selectedRows.length === rows.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-5 w-5 text-maritime-600" />
            <div>
              <h2 className="text-base font-bold text-navy-900">
                Tambah Pegawai Baru ke Master ({selectedRows.length}/{rows.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Tinjau nama tanpa gelar dan unit kerja opsional sebelum menyimpan massal ke Sheet{' '}
                <code>pegawai</code>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Tutup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-3 overflow-y-auto p-5">
            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-overlap-200 bg-overlap-50 px-3 py-2 text-xs text-overlap-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-overlap-600" />
                <span>{error}</span>
              </div>
            )}

            {/* Quick apply unit */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={allChecked}
                  onChange={(e) => toggleAll(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-navy-900"
                />
                <span>Pilih semua ({rows.length} pegawai)</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-500">Unit untuk yg dipilih:</span>
                {units.length > 0 ? (
                  <select
                    value={bulkUnit}
                    onChange={(e) => setBulkUnit(e.target.value)}
                    className="input-field w-auto py-1 text-xs"
                  >
                    <option value="">— Kosongkan —</option>
                    {units.map((u) => (
                      <option key={u.nama_unit} value={u.nama_unit}>
                        {u.nama_unit}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={bulkUnit}
                    onChange={(e) => setBulkUnit(e.target.value)}
                    placeholder="Nama unit kerja"
                    className="input-field w-40 py-1 text-xs"
                  />
                )}
                <button
                  type="button"
                  onClick={applyUnitToAll}
                  className="btn-secondary py-1 text-xs"
                >
                  Terapkan ke Semua
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="w-9 px-3 py-2.5 text-center">✓</th>
                    <th className="px-3 py-2.5">NIP / NIK</th>
                    <th className="px-3 py-2.5">Nama Tanpa Gelar</th>
                    <th className="px-3 py-2.5">Nama Lengkap (Bergelar)</th>
                    <th className="px-3 py-2.5">Unit Kerja</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r, idx) => (
                    <tr key={r.id_pegawai} className={r.selected ? 'bg-white' : 'bg-slate-50/70 opacity-60'}>
                      <td className="px-3 py-2 text-center align-top">
                        <input
                          type="checkbox"
                          checked={r.selected}
                          onChange={(e) => updateRow(idx, { selected: e.target.checked })}
                          className="mt-1.5 h-4 w-4 rounded border-slate-300 text-navy-900"
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 align-top font-mono text-[11px] tabular-nums">
                        <span className="mr-1 rounded bg-navy-50 px-1 py-0.5 font-sans text-[10px] font-semibold text-navy-800">
                          {r.jenis_id}
                        </span>
                        {r.id_pegawai}
                        <p className="mt-1 font-sans text-[10px] text-slate-400">
                          {r.sourceFiles.length} file PDF
                        </p>
                      </td>
                      <td className="min-w-[160px] px-3 py-2 align-top">
                        <input
                          type="text"
                          value={r.nama}
                          disabled={!r.selected}
                          onChange={(e) => updateRow(idx, { nama: e.target.value })}
                          className="input-field py-1 text-xs"
                          required={r.selected}
                        />
                      </td>
                      <td className="min-w-[200px] px-3 py-2 align-top">
                        <input
                          type="text"
                          value={r.nama_lengkap}
                          disabled={!r.selected}
                          onChange={(e) => updateRow(idx, { nama_lengkap: e.target.value })}
                          className="input-field py-1 text-xs"
                          required={r.selected}
                        />
                      </td>
                      <td className="min-w-[150px] px-3 py-2 align-top">
                        {units.length > 0 ? (
                          <select
                            value={r.unit}
                            disabled={!r.selected}
                            onChange={(e) => updateRow(idx, { unit: e.target.value })}
                            className="input-field py-1 text-xs"
                          >
                            <option value="">— Opsional —</option>
                            {units.map((u) => (
                              <option key={u.nama_unit} value={u.nama_unit}>
                                {u.nama_unit}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={r.unit}
                            disabled={!r.selected}
                            onChange={(e) => updateRow(idx, { unit: e.target.value })}
                            placeholder="Opsional"
                            className="input-field py-1 text-xs"
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5">
            <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || selectedRows.length === 0}
              className="btn-primary"
            >
              {saving ? 'Menyimpan...' : `Simpan ${selectedRows.length} Pegawai ke Master`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
