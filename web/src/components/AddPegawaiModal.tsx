import { useEffect, useMemo, useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { cleanDigits, detectJenisId, stripGelar, validateIdPegawai } from '../domain/normalize';
import type { JenisId, Pegawai, RefUnit } from '../types/models';

interface AddPegawaiModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (pegawai: Pegawai) => void;
  units: RefUnit[];
  initialId?: string;
  initialNamaLengkap?: string;
}

export function AddPegawaiModal({
  open,
  onClose,
  onSuccess,
  units,
  initialId = '',
  initialNamaLengkap = '',
}: AddPegawaiModalProps) {
  const { token } = useAuth();
  const [idPegawai, setIdPegawai] = useState(initialId);
  const [jenisId, setJenisId] = useState<JenisId>('NIP');
  const [nama, setNama] = useState('');
  const [namaLengkap, setNamaLengkap] = useState(initialNamaLengkap);
  const [jabatan, setJabatan] = useState('');
  const [perangkatDaerah, setPerangkatDaerah] = useState('');
  const [unitKerja, setUnitKerja] = useState('');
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

  const ukOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const targetPd = perangkatDaerah.trim();
    for (const u of units) {
      if (targetPd && u.perangkat_daerah.trim() !== targetPd) continue;
      const uk = u.unit_kerja.trim();
      if (uk && !seen.has(uk)) {
        seen.add(uk);
        out.push(uk);
      }
    }
    return out;
  }, [units, perangkatDaerah]);

  useEffect(() => {
    if (!open) return;
    const digits = cleanDigits(initialId);
    setIdPegawai(digits);
    const detected = detectJenisId(digits);
    setJenisId(detected === 'NIK' ? 'NIK' : 'NIP');
    setNamaLengkap(initialNamaLengkap);
    setNama(stripGelar(initialNamaLengkap));
    setJabatan('');
    setPerangkatDaerah(pdOptions.length === 1 ? pdOptions[0] : '');
    setUnitKerja('');
    setError('');
  }, [open, initialId, initialNamaLengkap, pdOptions]);

  if (!open) return null;

  const handleIdChange = (raw: string) => {
    const digits = cleanDigits(raw).slice(0, 18);
    setIdPegawai(digits);
    const detected = detectJenisId(digits);
    if (detected) setJenisId(detected);
  };

  const handlePdChange = (nextPd: string) => {
    setPerangkatDaerah(nextPd);
    if (!nextPd) return;
    const allowed = units
      .filter((u) => u.perangkat_daerah.trim() === nextPd.trim())
      .map((u) => u.unit_kerja.trim());
    if (unitKerja && allowed.length > 0 && !allowed.includes(unitKerja.trim())) {
      setUnitKerja('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!token) {
      setError('Sesi admin tidak aktif.');
      return;
    }
    if (!validateIdPegawai(idPegawai)) {
      setError('NIP wajib 18 digit angka atau NIK wajib 16 digit angka.');
      return;
    }
    if (!nama.trim() || !namaLengkap.trim()) {
      setError('Nama tanpa gelar dan nama lengkap wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiClient.addPegawai(token, {
        id_pegawai: idPegawai,
        jenis_id: jenisId,
        nama: nama.trim(),
        nama_lengkap: namaLengkap.trim(),
        jabatan: jabatan.trim(),
        perangkat_daerah: perangkatDaerah.trim(),
        unit_kerja: unitKerja.trim(),
      });
      if (!res.ok || !res.data) {
        setError(res.error?.message || 'Gagal menyimpan pegawai baru.');
        return;
      }
      onSuccess(res.data);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-5 w-5 text-maritime-600" />
            <h2 className="text-base font-bold text-navy-900">Tambah ke Master Pegawai</h2>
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

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-lg border border-overlap-200 bg-overlap-50 px-3 py-2 text-xs text-overlap-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                NIP (18 digit) / NIK (16 digit) <span className="text-overlap-600">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={idPegawai}
                onChange={(e) => handleIdChange(e.target.value)}
                placeholder="198506152010012011"
                className="input-field font-mono tabular-nums"
                required
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Terbaca {idPegawai.length} digit ({idPegawai.length === 18 ? 'NIP' : idPegawai.length === 16 ? 'NIK' : 'wajib 16/18'})
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Jenis ID</label>
              <select
                value={jenisId}
                onChange={(e) => setJenisId(e.target.value as JenisId)}
                className="input-field"
              >
                <option value="NIP">NIP</option>
                <option value="NIK">NIK</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nama Tanpa Gelar <span className="text-overlap-600">*</span>
            </label>
            <input
              type="text"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Contoh: Siti Rahmawati"
              className="input-field"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nama Lengkap (Dengan Gelar) <span className="text-overlap-600">*</span>
            </label>
            <input
              type="text"
              value={namaLengkap}
              onChange={(e) => setNamaLengkap(e.target.value)}
              placeholder="Contoh: Siti Rahmawati, S.Ak., M.Ak."
              className="input-field"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Jabatan Struktural/Fungsional
            </label>
            <input
              type="text"
              value={jabatan}
              onChange={(e) => setJabatan(e.target.value)}
              placeholder="Opsional (mis. Auditor Ahli Muda)"
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Perangkat Daerah
              </label>
              {pdOptions.length > 0 ? (
                <select
                  value={perangkatDaerah}
                  onChange={(e) => handlePdChange(e.target.value)}
                  className="input-field"
                >
                  <option value="">— Pilih Perangkat Daerah —</option>
                  {pdOptions.map((pd) => (
                    <option key={pd} value={pd}>
                      {pd}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={perangkatDaerah}
                  onChange={(e) => setPerangkatDaerah(e.target.value)}
                  placeholder="Opsional (ref_unit belum diisi)"
                  className="input-field"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Unit Kerja (Eselon 3)
              </label>
              {ukOptions.length > 0 ? (
                <select
                  value={unitKerja}
                  onChange={(e) => setUnitKerja(e.target.value)}
                  className="input-field"
                >
                  <option value="">— Pilih Unit Kerja (opsional) —</option>
                  {ukOptions.map((uk) => (
                    <option key={uk} value={uk}>
                      {uk}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={unitKerja}
                  onChange={(e) => setUnitKerja(e.target.value)}
                  placeholder="Bidang / Bagian / Irban (opsional)"
                  className="input-field"
                />
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button type="button" onClick={onClose} className="btn-secondary">
              Batal
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Menyimpan...' : 'Simpan Pegawai'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
