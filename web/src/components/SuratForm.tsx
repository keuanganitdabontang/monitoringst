import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Plus,
  Save,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';
import { cekKonsistensiJumlahHari, hitungHariAktif } from '../domain/hariAktif';
import {
  detectJenisId,
  normalizeNomorSurat,
  PERAN_BAKU,
  validateIdPegawai,
} from '../domain/normalize';
import { detectDraftOverlaps } from '../domain/overlap';
import { detectWpjUnitKerja } from '../domain/rekap';
import type { ParseWarning } from '../parser/types';
import type {
  OverlapCase,
  Pegawai,
  Penugasan,
  SatuanHari,
  SumberInput,
  SuratInputPayload,
  SuratInputPersonil,
  SuratTugas,
} from '../types/models';
import { AddPegawaiModal } from './AddPegawaiModal';
import { DateInput } from './DateInput';
import { OverlapWarningModal } from './OverlapWarningModal';
import { PegawaiCombobox } from './PegawaiCombobox';
import { RevisionDiffModal } from './RevisionDiffModal';

export interface SuratFormInitialValue {
  id?: string;
  nomor_surat: string;
  tahun: number;
  tanggal_terbit: string;
  perihal: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  satuan_hari: SatuanHari;
  jumlah_hari: number | '';
  sumber_input: SumberInput;
  unit_kerja?: string;
  personil: SuratInputPersonil[];
}

interface SuratFormProps {
  mode: 'input' | 'edit';
  initialValue: SuratFormInitialValue;
  parseWarnings?: ParseWarning[];
  onSaved: (result: { id: string; nomor_surat: string; revisi_ke: number }) => void;
  submitLabel?: string;
}

export function SuratForm({
  mode,
  initialValue,
  parseWarnings = [],
  onSaved,
  submitLabel,
}: SuratFormProps) {
  const { token } = useAuth();
  const { data, pegawaiById, activeUnits, unitKerjaOptions, invalidate } = useDashboard();

  const [nomorSurat, setNomorSurat] = useState(initialValue.nomor_surat);
  const [tanggalTerbit, setTanggalTerbit] = useState(initialValue.tanggal_terbit);
  const [perihal, setPerihal] = useState(initialValue.perihal);
  const [tanggalMulai, setTanggalMulai] = useState(initialValue.tanggal_mulai);
  const [tanggalSelesai, setTanggalSelesai] = useState(initialValue.tanggal_selesai);
  const [satuanHari, setSatuanHari] = useState<SatuanHari>(initialValue.satuan_hari || 'kerja');
  const [jumlahHari, setJumlahHari] = useState<string>(
    initialValue.jumlah_hari === '' || initialValue.jumlah_hari === 0
      ? ''
      : String(initialValue.jumlah_hari)
  );
  const [unitKerja, setUnitKerja] = useState<string>(initialValue.unit_kerja ?? '');
  const [personil, setPersonil] = useState<SuratInputPersonil[]>(
    initialValue.personil.length > 0
      ? initialValue.personil.map((p, idx) => ({ ...p, urutan: p.urutan || idx + 1 }))
      : [{ id_pegawai: '', jenis_id: '', nama_snapshot: '', peran: 'Anggota', jumlah_hari: 0, urutan: 1 }]
  );

  const [localError, setLocalError] = useState('');
  const [saving, setSaving] = useState(false);

  // Modal tambah ke master pegawai (F5)
  const [addPegModalIdx, setAddPegModalIdx] = useState<number | null>(null);

  // Modal revisi (F7)
  const [revisiTarget, setRevisiTarget] = useState<{
    surat: SuratTugas;
    penugasan: Penugasan[];
  } | null>(null);
  const [pendingMode, setPendingMode] = useState<'baru' | 'revisi'>('baru');

  // Modal peringatan tumpang tindih (F6)
  const [overlapCases, setOverlapCases] = useState<OverlapCase[]>([]);
  const [showOverlapModal, setShowOverlapModal] = useState(false);

  const activeDayCheck = useMemo(() => {
    const written = Number(jumlahHari);
    if (!tanggalMulai || !tanggalSelesai || tanggalSelesai < tanggalMulai) return null;
    const hitungan = hitungHariAktif(tanggalMulai, tanggalSelesai, satuanHari);
    if (!Number.isFinite(written) || written <= 0) {
      return { sesuai: true, hitungan, selisih: 0, hasWritten: false };
    }
    return {
      ...cekKonsistensiJumlahHari(tanggalMulai, tanggalSelesai, satuanHari, written),
      hasWritten: true,
    };
  }, [tanggalMulai, tanggalSelesai, satuanHari, jumlahHari]);

  const warningFields = useMemo(() => {
    const set = new Set<string>();
    for (const w of parseWarnings) {
      if (w.field && (w.level === 'warning' || w.level === 'error')) set.add(w.field);
    }
    return set;
  }, [parseWarnings]);

  const detectedWpjUnit = useMemo(
    () => detectWpjUnitKerja(personil, pegawaiById),
    [personil, pegawaiById]
  );

  const pegawaiList = data?.pegawai ?? [];

  const handlePersonilChange = (index: number, patch: Partial<SuratInputPersonil>) => {
    setPersonil((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  };

  const handleAddRow = () => {
    const defaultDays = Number(jumlahHari) > 0 ? Number(jumlahHari) : activeDayCheck?.hitungan ?? 0;
    setPersonil((prev) => [
      ...prev,
      {
        id_pegawai: '',
        jenis_id: '',
        nama_snapshot: '',
        peran: 'Anggota',
        jumlah_hari: defaultDays,
        urutan: prev.length + 1,
      },
    ]);
  };

  const handleRemoveRow = (index: number) => {
    setPersonil((prev) =>
      prev
        .filter((_, idx) => idx !== index)
        .map((row, idx) => ({ ...row, urutan: idx + 1 }))
    );
  };

  const handleSelectPegawai = (index: number, peg: Pegawai) => {
    handlePersonilChange(index, {
      id_pegawai: peg.id_pegawai,
      jenis_id: peg.jenis_id,
      nama_snapshot: peg.nama_lengkap,
    });
  };

  const buildPayload = (): SuratInputPayload => {
    const normNomor = normalizeNomorSurat(nomorSurat);
    const derivedTahun = Number(tanggalTerbit.slice(0, 4)) || initialValue.tahun || new Date().getFullYear();
    const numericHari = Number(jumlahHari) || activeDayCheck?.hitungan || 0;
    return {
      id: initialValue.id,
      nomor_surat: normNomor,
      tahun: derivedTahun,
      tanggal_terbit: tanggalTerbit,
      perihal: perihal.trim(),
      tanggal_mulai: tanggalMulai,
      tanggal_selesai: tanggalSelesai,
      satuan_hari: satuanHari,
      jumlah_hari: numericHari,
      sumber_input: initialValue.sumber_input,
      unit_kerja: unitKerja.trim(),
      personil: personil.map((p, idx) => ({
        id_pegawai: p.id_pegawai.trim(),
        jenis_id: detectJenisId(p.id_pegawai) || p.jenis_id || '',
        nama_snapshot: p.nama_snapshot.trim(),
        peran: p.peran.trim() || 'Anggota',
        jumlah_hari: Number(p.jumlah_hari) > 0 ? Number(p.jumlah_hari) : numericHari,
        urutan: idx + 1,
      })),
    };
  };

  const validateBeforeSubmit = (payload: SuratInputPayload): string | null => {
    if (!payload.nomor_surat) return 'Nomor surat wajib diisi.';
    if (!payload.tanggal_terbit) return 'Tanggal terbit wajib diisi.';
    if (!payload.perihal) return 'Perihal penugasan wajib diisi.';
    if (!payload.tanggal_mulai || !payload.tanggal_selesai) {
      return 'Tanggal mulai dan tanggal selesai wajib diisi.';
    }
    if (payload.tanggal_selesai < payload.tanggal_mulai) {
      return 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.';
    }
    if (payload.jumlah_hari <= 0) return 'Jumlah hari harus lebih dari 0.';
    if (payload.personil.length === 0) return 'Minimal harus ada 1 personil.';

    const seen = new Set<string>();
    for (let i = 0; i < payload.personil.length; i += 1) {
      const p = payload.personil[i];
      if (!validateIdPegawai(p.id_pegawai)) {
        return `Baris personil #${i + 1} (${p.nama_snapshot || 'Tanpa nama'}): NIP wajib 18 digit atau NIK wajib 16 digit.`;
      }
      if (!p.nama_snapshot) {
        return `Baris personil #${i + 1}: Nama personil wajib diisi.`;
      }
      if (seen.has(p.id_pegawai)) {
        return `Personil dengan NIP/NIK ${p.id_pegawai} muncul lebih dari satu kali dalam surat ini.`;
      }
      seen.add(p.id_pegawai);
    }
    return null;
  };

  const executeSave = async (payload: SuratInputPayload, saveMode: 'baru' | 'revisi') => {
    if (!token) {
      setLocalError('Sesi admin tidak aktif. Silakan login ulang.');
      return;
    }
    setSaving(true);
    setLocalError('');
    try {
      const res =
        mode === 'edit' && initialValue.id
          ? await apiClient.updateSurat(token, { id: initialValue.id, data: payload })
          : await apiClient.saveSurat(token, {
              data: payload,
              mode: saveMode,
            });

      if (!res.ok || !res.data) {
        if (res.error?.code === 'DUPLICATE_NOMOR' && res.error.existing) {
          setRevisiTarget(res.error.existing);
          return;
        }
        setLocalError(res.error?.message || 'Gagal menyimpan surat tugas.');
        return;
      }

      setShowOverlapModal(false);
      setRevisiTarget(null);
      await invalidate();
      onSaved(res.data);
    } finally {
      setSaving(false);
    }
  };

  const checkOverlapOrSave = async (payload: SuratInputPayload, saveMode: 'baru' | 'revisi', excludeId?: string) => {
    const overlaps = detectDraftOverlaps(
      payload,
      data?.surat ?? [],
      data?.penugasan ?? [],
      data?.pegawai ?? [],
      excludeId
    );
    if (overlaps.length > 0) {
      setPendingMode(saveMode);
      setOverlapCases(overlaps);
      setShowOverlapModal(true);
      return;
    }
    await executeSave(payload, saveMode);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    const payload = buildPayload();
    const err = validateBeforeSubmit(payload);
    if (err) {
      setLocalError(err);
      return;
    }

    if (mode === 'edit' && initialValue.id) {
      await checkOverlapOrSave(payload, 'baru', initialValue.id);
      return;
    }

    // Mode input: cek apakah nomor surat sudah ada (PRD F7 -> alur revisi)
    const existingSurat = (data?.surat ?? []).find(
      (s) => !s.is_deleted && s.nomor_surat === payload.nomor_surat
    );
    if (existingSurat) {
      const existingPenugasan = (data?.penugasan ?? []).filter(
        (pg) => pg.surat_id === existingSurat.id
      );
      setRevisiTarget({ surat: existingSurat, penugasan: existingPenugasan });
      return;
    }

    await checkOverlapOrSave(payload, 'baru');
  };

  const handleConfirmRevision = async () => {
    if (!revisiTarget) return;
    const payload = buildPayload();
    const oldId = revisiTarget.surat.id;
    setRevisiTarget(null);
    // Saat revisi, surat tidak dibandingkan dengan versi lamanya sendiri (PRD F6)
    await checkOverlapOrSave(payload, 'revisi', oldId);
  };

  const handleAddPegawaiSuccess = async (newPeg: Pegawai) => {
    await invalidate();
    if (addPegModalIdx !== null) {
      handlePersonilChange(addPegModalIdx, {
        id_pegawai: newPeg.id_pegawai,
        jenis_id: newPeg.jenis_id,
        nama_snapshot: newPeg.nama_lengkap,
      });
    }
  };

  const terbitSetelahMulai = tanggalTerbit && tanggalMulai && tanggalTerbit > tanggalMulai;
  const draftPayloadForModal = buildPayload();
  const addModalRow = addPegModalIdx !== null ? personil[addPegModalIdx] : null;

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Ringkasan peringatan ekstraksi PDF */}
        {parseWarnings.length > 0 && (
          <div className="space-y-2">
            {parseWarnings.map((w, idx) => (
              <div
                key={`${w.code}-${idx}`}
                className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${
                  w.level === 'error'
                    ? 'border-overlap-200 bg-overlap-50 text-overlap-700'
                    : w.level === 'info'
                    ? 'border-sky-200 bg-sky-50 text-sky-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {w.level === 'info' ? (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                ) : (
                  <AlertTriangle
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      w.level === 'error' ? 'text-overlap-600' : 'text-amber-600'
                    }`}
                  />
                )}
                <span>{w.message}</span>
              </div>
            ))}
          </div>
        )}

        {localError && (
          <div className="flex items-start gap-2.5 rounded-lg border border-overlap-200 bg-overlap-50 px-3.5 py-2.5 text-xs font-medium text-overlap-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-overlap-600" />
            <span>{localError}</span>
          </div>
        )}

        {/* Informasi Surat */}
        <div className="card space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-navy-900">Informasi Surat Tugas</h3>
            {nomorSurat && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                Normalisasi: {normalizeNomorSurat(nomorSurat)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nomor Surat Tugas <span className="text-overlap-600">*</span>
              </label>
              <input
                type="text"
                id="input-nomor-surat"
                value={nomorSurat}
                onChange={(e) => setNomorSurat(e.target.value)}
                placeholder="Contoh: 700/135-2026/ITDA.01"
                className={`input-field font-mono ${
                  !nomorSurat || warningFields.has('nomor_surat') ? 'input-highlight-warning' : ''
                }`}
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tanggal Terbit <span className="text-overlap-600">*</span>
              </label>
              <DateInput
                id="input-tanggal-terbit"
                value={tanggalTerbit}
                onChange={setTanggalTerbit}
                className={`input-field tabular-nums ${
                  !tanggalTerbit || warningFields.has('tanggal_terbit')
                    ? 'input-highlight-warning'
                    : ''
                }`}
                required
              />
              {terbitSetelahMulai && (
                <p className="mt-1 flex items-center gap-1 text-[11px] text-sky-700">
                  <Info className="h-3 w-3" />
                  Tanggal terbit setelah tanggal mulai (tetap diperbolehkan).
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Perihal / Maksud Penugasan <span className="text-overlap-600">*</span>
            </label>
            <textarea
              id="input-perihal"
              rows={4}
              value={perihal}
              onChange={(e) => setPerihal(e.target.value)}
              placeholder="Tuliskan maksud penugasan (baris baru dipertahankan)"
              className={`input-field resize-y ${
                !perihal || warningFields.has('perihal') ? 'input-highlight-warning' : ''
              }`}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tanggal Mulai <span className="text-overlap-600">*</span>
              </label>
              <DateInput
                id="input-tanggal-mulai"
                value={tanggalMulai}
                onChange={setTanggalMulai}
                className={`input-field tabular-nums ${
                  !tanggalMulai ? 'input-highlight-warning' : ''
                }`}
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tanggal Selesai <span className="text-overlap-600">*</span>
              </label>
              <DateInput
                id="input-tanggal-selesai"
                value={tanggalSelesai}
                onChange={setTanggalSelesai}
                className={`input-field tabular-nums ${
                  !tanggalSelesai ? 'input-highlight-warning' : ''
                }`}
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Satuan Hari <span className="text-overlap-600">*</span>
              </label>
              <select
                id="input-satuan-hari"
                value={satuanHari}
                onChange={(e) => setSatuanHari(e.target.value as SatuanHari)}
                className="input-field"
              >
                <option value="kerja">Hari Kerja (Sen–Jum)</option>
                <option value="kalender">Hari Kalender (Semua Hari)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Jumlah Hari <span className="text-overlap-600">*</span>
              </label>
              <input
                type="number"
                id="input-jumlah-hari"
                min={1}
                value={jumlahHari}
                onChange={(e) => setJumlahHari(e.target.value)}
                placeholder={activeDayCheck ? String(activeDayCheck.hitungan) : '0'}
                className={`input-field tabular-nums ${
                  !jumlahHari || (activeDayCheck?.hasWritten && !activeDayCheck.sesuai)
                    ? 'input-highlight-warning'
                    : ''
                }`}
                required
              />
              {activeDayCheck && (
                <p
                  className={`mt-1 text-[11px] tabular-nums ${
                    activeDayCheck.hasWritten && !activeDayCheck.sesuai
                      ? 'font-medium text-amber-700'
                      : 'text-slate-500'
                  }`}
                >
                  Hitungan hari aktif: {activeDayCheck.hitungan} hari {satuanHari}
                  {activeDayCheck.hasWritten && !activeDayCheck.sesuai && ' (berbeda!)'}
                </p>
              )}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <label
              htmlFor="input-unit-kerja"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Unit Kerja Penugasan (Eselon 3) <span className="font-normal text-slate-400">(opsional)</span>
            </label>
            <select
              id="input-unit-kerja"
              value={unitKerja}
              onChange={(e) => setUnitKerja(e.target.value)}
              className="input-field sm:max-w-md"
            >
              <option value="">
                {detectedWpjUnit
                  ? `— Otomatis dari Wakil Penanggung Jawab (${detectedWpjUnit}) —`
                  : '— Otomatis dari Wakil Penanggung Jawab (belum terdeteksi) —'}
              </option>
              {unitKerjaOptions.map((uk) => (
                <option key={uk} value={uk}>
                  {uk}
                </option>
              ))}
              {unitKerja && !unitKerjaOptions.includes(unitKerja) && (
                <option value={unitKerja}>{unitKerja}</option>
              )}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              Kosongkan agar otomatis mengikuti Unit Kerja Wakil Penanggung Jawab. Pilih manual bila
              jabatan Irban sedang kosong atau dijabat Plt. dari unit lain.
            </p>
          </div>
        </div>

        {/* Daftar Personil */}
        <div className="card space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                Daftar Personil ({personil.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Hijau = cocok master · Oranye = belum ada di master · Kuning = isi NIK/NIP manual
              </p>
            </div>
            <button type="button" onClick={handleAddRow} className="btn-secondary py-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" />
              Tambah Personil
            </button>
          </div>

          <div className="space-y-2.5">
            <datalist id="peran-baku-list">
              {PERAN_BAKU.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>

            {personil.map((row, idx) => {
              const idClean = row.id_pegawai.trim();
              const validId = validateIdPegawai(idClean);
              const matchedMaster = validId ? pegawaiById.get(idClean) : undefined;
              const isMissingNip = !idClean || !validId;

              return (
                <div
                  key={idx}
                  className={`rounded-lg border p-3 ${
                    isMissingNip
                      ? 'border-amber-300 bg-amber-50/40'
                      : matchedMaster
                      ? 'border-emerald-200 bg-emerald-50/25'
                      : 'border-orange-200 bg-orange-50/30'
                  }`}
                >
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12 md:items-start">
                    <div className="md:col-span-4">
                      <label className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                        <span>#{idx + 1} NIP / NIK</span>
                        {isMissingNip ? (
                          <span className="text-amber-700">Isi NIK/NIP manual</span>
                        ) : matchedMaster ? (
                          <span className="inline-flex items-center gap-0.5 text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> Cocok master
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setAddPegModalIdx(idx)}
                            className="inline-flex items-center gap-0.5 font-semibold text-orange-700 hover:underline"
                          >
                            <UserPlus className="h-3 w-3" /> Tambah ke master
                          </button>
                        )}
                      </label>
                      <PegawaiCombobox
                        value={row.id_pegawai}
                        pegawais={pegawaiList}
                        onChangeId={(id) =>
                          handlePersonilChange(idx, {
                            id_pegawai: id,
                            jenis_id: detectJenisId(id),
                          })
                        }
                        onSelectPegawai={(peg) => handleSelectPegawai(idx, peg)}
                        highlightWarning={isMissingNip}
                      />
                    </div>

                    <div className="md:col-span-4">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Nama Lengkap (Sesuai Surat)
                      </label>
                      <input
                        type="text"
                        value={row.nama_snapshot}
                        onChange={(e) =>
                          handlePersonilChange(idx, { nama_snapshot: e.target.value })
                        }
                        placeholder="Nama lengkap beserta gelar"
                        className="input-field text-xs"
                        required
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Peran Tim
                      </label>
                      <input
                        type="text"
                        list="peran-baku-list"
                        value={row.peran}
                        onChange={(e) => handlePersonilChange(idx, { peran: e.target.value })}
                        placeholder="Anggota"
                        className="input-field text-xs"
                      />
                    </div>

                    <div className="flex items-end gap-1.5 md:col-span-2">
                      <div className="flex-1">
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Hari
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={row.jumlah_hari || jumlahHari || ''}
                          onChange={(e) =>
                            handlePersonilChange(idx, { jumlah_hari: Number(e.target.value) })
                          }
                          className="input-field text-xs tabular-nums"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        disabled={personil.length <= 1}
                        className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:border-overlap-200 hover:bg-overlap-50 hover:text-overlap-600 disabled:opacity-40"
                        title="Hapus baris personil"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Tombol Simpan */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-slate-500">
            {initialValue.sumber_input === 'pdf'
              ? 'File PDF hanya dibaca di browser untuk ekstraksi data dan tidak disimpan ke Google Drive.'
              : mode === 'edit'
              ? 'Koreksi langsung tidak menambah nomor revisi.'
              : 'Data hasil input disimpan ke Google Sheet.'}
          </p>
          <button type="submit" id="btn-save-surat" disabled={saving} className="btn-primary px-6">
            <Save className="h-4 w-4" />
            <span>{saving ? 'Menyimpan...' : submitLabel || 'Simpan Surat Tugas'}</span>
          </button>
        </div>
      </form>

      {/* Modal Tambah Pegawai ke Master (F5) */}
      <AddPegawaiModal
        open={addPegModalIdx !== null}
        onClose={() => setAddPegModalIdx(null)}
        onSuccess={handleAddPegawaiSuccess}
        units={activeUnits}
        initialId={addModalRow?.id_pegawai ?? ''}
        initialNamaLengkap={addModalRow?.nama_snapshot ?? ''}
      />

      {/* Modal Konfirmasi Revisi (F7) */}
      {revisiTarget && (
        <RevisionDiffModal
          open={Boolean(revisiTarget)}
          oldSurat={revisiTarget.surat}
          oldPenugasan={revisiTarget.penugasan}
          newDraft={draftPayloadForModal}
          submitting={saving}
          onCancel={() => setRevisiTarget(null)}
          onConfirm={handleConfirmRevision}
        />
      )}

      {/* Modal Peringatan Tumpang Tindih (F6) */}
      <OverlapWarningModal
        open={showOverlapModal}
        cases={overlapCases}
        submitting={saving}
        onCancel={() => setShowOverlapModal(false)}
        onConfirm={() => executeSave(draftPayloadForModal, pendingMode)}
      />
    </>
  );
}
