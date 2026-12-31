import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, UserPlus, X } from 'lucide-react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { UnregisteredPegawaiCandidate } from '../domain/bulkQueue';
import type { AddPegawaiInput, BulkAddPegawaiResult, RefUnit } from '../types/models';

interface EditableCandidate extends UnregisteredPegawaiCandidate {
  selected: boolean;
  jabatan: string;
  perangkat_daerah: string;
  unit_kerja: string;
}

interface BulkAddPegawaiModalProps {
  open: boolean;
  onClose: () => void;
  candidates: UnregisteredPegawaiCandidate[];
  units: RefUnit[];
  onSuccess: (result: BulkAddPegawaiResult) => void;
}

function getUnitKerjaOptions(units: RefUnit[], pd: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const targetPd = pd.trim();
  for (const u of units) {
    if (targetPd && u.perangkat_daerah.trim() !== targetPd) continue;
    const uk = u.unit_kerja.trim();
    if (uk && !seen.has(uk)) {
      seen.add(uk);
      out.push(uk);
    }
  }
  return out;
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
  const [bulkPd, setBulkPd] = useState('');
  const [bulkUnit, setBulkUnit] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const pdOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const u of units) {
      const pd = u.perangkat_daerah.trim();
      if (pd && !seen.has(pd)) {
        seen.add(pd);
        out.push(pd);
      }
    }
    return out;
  }, [units]);

  const bulkUkOptions = useMemo(() => getUnitKerjaOptions(units, bulkPd), [units, bulkPd]);

  useEffect(() => {
    if (!open) return;
    const defaultPd = pdOptions.length === 1 ? pdOptions[0] : '';
    setRows(
      candidates.map((c) => ({
        ...c,
        selected: true,
        jabatan: '',
        perangkat_daerah: defaultPd,
        unit_kerja: '',
      }))
    );
    setBulkPd(defaultPd);
    setBulkUnit('');
    setError('');
  }, [open, candidates, pdOptions]);

  if (!open) return null;

  const selectedRows = rows.filter((r) => r.selected);

  const updateRow = (idx: number, patch: Partial<EditableCandidate>) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, ...patch };
        if (patch.perangkat_daerah !== undefined && patch.perangkat_daerah.trim()) {
          const allowed = getUnitKerjaOptions(units, patch.perangkat_daerah);
          if (next.unit_kerja && allowed.length > 0 && !allowed.includes(next.unit_kerja.trim())) {
            next.unit_kerja = '';
          }
        }
        return next;
      })
    );
  };

  const toggleAll = (checked: boolean) => {
    setRows((prev) => prev.map((r) => ({ ...r, selected: checked })));
  };

  const applyOrgToAll = () => {
    setRows((prev) =>
      prev.map((r) =>
        r.selected ? { ...r, perangkat_daerah: bulkPd, unit_kerja: bulkUnit } : r
      )
    );
  };

  const handleBulkPdChange = (nextPd: string) => {
    setBulkPd(nextPd);
    if (!nextPd) return;
    const allowed = getUnitKerjaOptions(units, nextPd);
    if (bulkUnit && allowed.length > 0 && !allowed.includes(bulkUnit.trim())) {
      setBulkUnit('');
    }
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
      perangkat_daerah: r.perangkat_daerah.trim(),
      unit_kerja: r.unit_kerja.trim(),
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
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-5 w-5 text-maritime-600" />
            <div>
              <h2 className="text-base font-bold text-navy-900">
                Tambah Pegawai Baru ke Master ({selectedRows.length}/{rows.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Tinjau nama tanpa gelar, Perangkat Daerah, dan Unit Kerja (Eselon 3) sebelum menyimpan
                massal ke Sheet <code>pegawai</code>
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

            {/* Quick apply Perangkat Daerah & Unit Kerja */}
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
                {pdOptions.length > 0 ? (
                  <select
                    value={bulkPd}
                    onChange={(e) => handleBulkPdChange(e.target.value)}
                    className="input-field w-auto py-1 text-xs"
                    aria-label="Perangkat Daerah massal"
                  >
                    <option value="">— PD: Kosong —</option>
                    {pdOptions.map((pd) => (
                      <option key={pd} value={pd}>
                        {pd}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={bulkPd}
                    onChange={(e) => setBulkPd(e.target.value)}
                    placeholder="Perangkat Daerah"
                    className="input-field w-40 py-1 text-xs"
                  />
                )}
                {bulkUkOptions.length > 0 ? (
                  <select
                    value={bulkUnit}
                    onChange={(e) => setBulkUnit(e.target.value)}
                    className="input-field w-auto py-1 text-xs"
                    aria-label="Unit Kerja massal"
                  >
                    <option value="">— Unit: Kosong —</option>
                    {bulkUkOptions.map((uk) => (
                      <option key={uk} value={uk}>
                        {uk}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={bulkUnit}
                    onChange={(e) => setBulkUnit(e.target.value)}
                    placeholder="Unit Kerja (Eselon 3)"
                    className="input-field w-40 py-1 text-xs"
                  />
                )}
                <button
                  type="button"
                  onClick={applyOrgToAll}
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
                    <th className="px-3 py-2.5">Perangkat Daerah</th>
                    <th className="px-3 py-2.5">Unit Kerja</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r, idx) => {
                    const rowUkOptions = getUnitKerjaOptions(units, r.perangkat_daerah);
                    return (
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
                        <td className="min-w-[140px] px-3 py-2 align-top">
                          <input
                            type="text"
                            value={r.nama}
                            disabled={!r.selected}
                            onChange={(e) => updateRow(idx, { nama: e.target.value })}
                            className="input-field py-1 text-xs"
                            required={r.selected}
                          />
                        </td>
                        <td className="min-w-[180px] px-3 py-2 align-top">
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
                          {pdOptions.length > 0 ? (
                            <select
                              value={r.perangkat_daerah}
                              disabled={!r.selected}
                              onChange={(e) =>
                                updateRow(idx, { perangkat_daerah: e.target.value })
                              }
                              className="input-field py-1 text-xs"
                            >
                              <option value="">— Opsional —</option>
                              {pdOptions.map((pd) => (
                                <option key={pd} value={pd}>
                                  {pd}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={r.perangkat_daerah}
                              disabled={!r.selected}
                              onChange={(e) =>
                                updateRow(idx, { perangkat_daerah: e.target.value })
                              }
                              placeholder="Opsional"
                              className="input-field py-1 text-xs"
                            />
                          )}
                        </td>
                        <td className="min-w-[150px] px-3 py-2 align-top">
                          {rowUkOptions.length > 0 ? (
                            <select
                              value={r.unit_kerja}
                              disabled={!r.selected}
                              onChange={(e) => updateRow(idx, { unit_kerja: e.target.value })}
                              className="input-field py-1 text-xs"
                            >
                              <option value="">— Opsional —</option>
                              {rowUkOptions.map((uk) => (
                                <option key={uk} value={uk}>
                                  {uk}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={r.unit_kerja}
                              disabled={!r.selected}
                              onChange={(e) => updateRow(idx, { unit_kerja: e.target.value })}
                              placeholder="Opsional"
                              className="input-field py-1 text-xs"
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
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
