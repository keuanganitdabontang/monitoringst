import { useEffect, useState } from 'react';
import { CalendarOff, X } from 'lucide-react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { JENIS_CUTI_OPTIONS } from '../domain/liburPresets';
import { validateIdPegawai } from '../domain/normalize';
import { todayJakartaIso } from '../domain/tanggal';
import type { KategoriKetidakhadiran, Ketidakhadiran, Pegawai } from '../types/models';
import { DateInput } from './DateInput';
import { PegawaiCombobox } from './PegawaiCombobox';

interface KetidakhadiranModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (record: Ketidakhadiran) => void;
  pegawaiList: Pegawai[];
  editing?: Ketidakhadiran | null;
  defaultPegawaiId?: string;
  defaultMulai?: string;
  defaultSelesai?: string;
  defaultKategori?: KategoriKetidakhadiran;
}

export function KetidakhadiranModal({
  open,
  onClose,
  onSuccess,
  pegawaiList,
  editing = null,
  defaultPegawaiId = '',
  defaultMulai = '',
  defaultSelesai = '',
  defaultKategori = 'cuti',
}: KetidakhadiranModalProps) {
  const { token } = useAuth();
  const [idPegawai, setIdPegawai] = useState('');
  const [kategori, setKategori] = useState<KategoriKetidakhadiran>('cuti');
  const [jenis, setJenis] = useState<string>(JENIS_CUTI_OPTIONS[0]);
  const [tanggalMulai, setTanggalMulai] = useState('');
  const [tanggalSelesai, setTanggalSelesai] = useState('');
  const [nomorReferensi, setNomorReferensi] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const today = todayJakartaIso();
    if (editing) {
      setIdPegawai(editing.id_pegawai);
      setKategori(editing.kategori);
      setJenis(editing.jenis);
      setTanggalMulai(editing.tanggal_mulai);
      setTanggalSelesai(editing.tanggal_selesai);
      setNomorReferensi(editing.nomor_referensi || '');
      setKeterangan(editing.keterangan || '');
    } else {
      setIdPegawai(defaultPegawaiId);
      setKategori(defaultKategori);
      setJenis(defaultKategori === 'dinas_luar' ? 'Dinas Luar Kota' : JENIS_CUTI_OPTIONS[0]);
      setTanggalMulai(defaultMulai || today);
      setTanggalSelesai(defaultSelesai || defaultMulai || today);
      setNomorReferensi('');
      setKeterangan('');
    }
    setError('');
  }, [open, editing, defaultPegawaiId, defaultMulai, defaultSelesai, defaultKategori]);

  if (!open) return null;

  const handleKategoriChange = (nextKat: KategoriKetidakhadiran) => {
    setKategori(nextKat);
    if (nextKat === 'dinas_luar') {
      setJenis('Dinas Luar Kota');
    } else if (!JENIS_CUTI_OPTIONS.includes(jenis as (typeof JENIS_CUTI_OPTIONS)[number])) {
      setJenis(JENIS_CUTI_OPTIONS[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!token) {
      setError('Sesi admin tidak aktif. Silakan login ulang.');
      return;
    }
    if (!validateIdPegawai(idPegawai.trim())) {
      setError('Pilih pegawai atau isi NIP (18 digit) / NIK (16 digit) yang valid.');
      return;
    }
    if (!jenis.trim()) {
      setError('Jenis cuti/dinas luar wajib diisi.');
      return;
    }
    if (!tanggalMulai || !tanggalSelesai) {
      setError('Tanggal mulai dan tanggal selesai wajib diisi.');
      return;
    }
    if (tanggalSelesai < tanggalMulai) {
      setError('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiClient.saveKetidakhadiran(token, {
        id: editing?.id,
        id_pegawai: idPegawai.trim(),
        kategori,
        jenis: jenis.trim(),
        tanggal_mulai: tanggalMulai,
        tanggal_selesai: tanggalSelesai,
        nomor_referensi: nomorReferensi.trim(),
        keterangan: keterangan.trim(),
      });
      if (!res.ok || !res.data) {
        setError(res.error?.message || 'Gagal menyimpan data.');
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
            <CalendarOff className="h-5 w-5 text-maritime-600" />
            <h2 className="text-base font-bold text-navy-900">
              {editing ? 'Edit Cuti / Dinas Luar' : 'Tambah Cuti / Dinas Luar Kota'}
            </h2>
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

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Pegawai (NIP / NIK) <span className="text-overlap-600">*</span>
            </label>
            <PegawaiCombobox
              value={idPegawai}
              pegawais={pegawaiList}
              onChangeId={setIdPegawai}
              onSelectPegawai={(p) => setIdPegawai(p.id_pegawai)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Kategori <span className="text-overlap-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => handleKategoriChange('cuti')}
                  className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                    kategori === 'cuti'
                      ? 'bg-navy-900 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  Cuti
                </button>
                <button
                  type="button"
                  onClick={() => handleKategoriChange('dinas_luar')}
                  className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                    kategori === 'dinas_luar'
                      ? 'bg-navy-900 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  Dinas Luar
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Jenis <span className="text-overlap-600">*</span>
              </label>
              {kategori === 'cuti' ? (
                <select
                  value={jenis}
                  onChange={(e) => setJenis(e.target.value)}
                  className="input-field text-xs"
                >
                  {JENIS_CUTI_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={jenis}
                  onChange={(e) => setJenis(e.target.value)}
                  placeholder="Dinas Luar Kota"
                  className="input-field text-xs"
                  required
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tanggal Mulai <span className="text-overlap-600">*</span>
              </label>
              <DateInput
                value={tanggalMulai}
                onChange={setTanggalMulai}
                className="input-field text-xs tabular-nums"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tanggal Selesai <span className="text-overlap-600">*</span>
              </label>
              <DateInput
                value={tanggalSelesai}
                onChange={setTanggalSelesai}
                className="input-field text-xs tabular-nums"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {kategori === 'dinas_luar' ? 'Nomor SPPD / ST (Opsional)' : 'Nomor Surat Cuti (Opsional)'}
            </label>
            <input
              type="text"
              value={nomorReferensi}
              onChange={(e) => setNomorReferensi(e.target.value)}
              placeholder={kategori === 'dinas_luar' ? 'Contoh: 094/118/ITDA/2026' : 'Contoh: 850/042/BKPSDM/2026'}
              className="input-field font-mono text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {kategori === 'dinas_luar' ? 'Tujuan Kota / Keterangan (Opsional)' : 'Keterangan (Opsional)'}
            </label>
            <input
              type="text"
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder={kategori === 'dinas_luar' ? 'Contoh: Koordinasi BPKP Samarinda' : 'Contoh: Keperluan keluarga'}
              className="input-field text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">
              Batal
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Data'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
