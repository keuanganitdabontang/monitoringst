import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck2,
  FileText,
  RefreshCw,
  Users,
} from 'lucide-react';
import { useDashboard } from '../context/DashboardContext';
import { computeBerandaStats, type PeriodeFilter } from '../domain/rekap';
import { formatRentangTanggal, formatTanggalPanjang, todayJakartaIso } from '../domain/tanggal';
import { DateInput } from '../components/DateInput';
import { OverlapBadge } from '../components/OverlapBadge';

export function BerandaPage() {
  const { data, isLoading, isError, error, refetch, overlapIndex } = useDashboard();
  const navigate = useNavigate();

  const todayIso = todayJakartaIso();
  const currentYear = Number(todayIso.slice(0, 4));
  const [selectedTahun, setSelectedTahun] = useState<string>(String(currentYear));
  const [customMulai, setCustomMulai] = useState(`${currentYear}-01-01`);
  const [customSelesai, setCustomSelesai] = useState(`${currentYear}-12-31`);

  const periode: PeriodeFilter | undefined = useMemo(() => {
    if (selectedTahun === 'ALL') return undefined;
    if (selectedTahun === 'CUSTOM') {
      return customMulai && customSelesai ? { mulai: customMulai, selesai: customSelesai } : undefined;
    }
    return { mulai: `${selectedTahun}-01-01`, selesai: `${selectedTahun}-12-31` };
  }, [selectedTahun, customMulai, customSelesai]);

  const tahunOptions = useMemo(() => {
    const set = new Set<number>([currentYear, ...(data?.tahun_tersedia ?? [])]);
    return Array.from(set).sort((a, b) => b - a);
  }, [currentYear, data?.tahun_tersedia]);

  const stats = useMemo(() => {
    if (!data) return null;
    return computeBerandaStats(
      data.surat,
      data.penugasan,
      data.pegawai,
      overlapIndex,
      todayIso,
      periode
    );
  }, [data, overlapIndex, todayIso, periode]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-xl bg-slate-200/80" />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !stats) {
    return (
      <div className="card p-6 text-center">
        <p className="text-sm font-semibold text-overlap-700">
          {error?.message || 'Gagal memuat data dashboard.'}
        </p>
        <button type="button" onClick={() => refetch()} className="btn-secondary mt-4">
          <RefreshCw className="h-4 w-4" />
          Coba Lagi
        </button>
      </div>
    );
  }

  const labelPeriode =
    selectedTahun === 'ALL'
      ? 'Semua Tahun'
      : selectedTahun === 'CUSTOM'
      ? formatRentangTanggal(customMulai, customSelesai)
      : `Tahun ${selectedTahun}`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">
            Monitoring Surat Tugas
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ringkasan penugasan aktif &amp; deteksi tumpang tindih · Inspektorat Daerah Kota Bontang
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            id="beranda-periode-select"
            value={selectedTahun}
            onChange={(e) => setSelectedTahun(e.target.value)}
            className="input-field w-auto min-w-[140px] py-1.5 text-xs font-medium"
            aria-label="Pilih periode"
          >
            {tahunOptions.map((y) => (
              <option key={y} value={String(y)}>
                Tahun {y}
              </option>
            ))}
            <option value="ALL">Semua Tahun</option>
            <option value="CUSTOM">Rentang Kustom</option>
          </select>

          {selectedTahun === 'CUSTOM' && (
            <div className="flex items-center gap-1.5 text-xs">
              <DateInput
                value={customMulai}
                onChange={setCustomMulai}
                className="input-field w-36 py-1.5 text-xs tabular-nums"
              />
              <span className="text-slate-400">s.d.</span>
              <DateInput
                value={customSelesai}
                onChange={setCustomSelesai}
                className="input-field w-36 py-1.5 text-xs tabular-nums"
              />
            </div>
          )}
        </div>
      </div>

      {/* 4 Kartu KPI (PRD F9) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          to="/surat"
          className="card group p-5 transition-all hover:border-slate-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Total Surat Tugas
            </span>
            <FileText className="h-4 w-4 text-navy-700" />
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-navy-900 tabular-nums">
            {stats.total_surat}
          </p>
          <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-500 group-hover:text-maritime-600">
            <span>Periode {labelPeriode}</span>
            <ArrowRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
          </p>
        </Link>

        <Link
          to="/rekap"
          className="card group p-5 transition-all hover:border-slate-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Personil Ditugaskan
            </span>
            <Users className="h-4 w-4 text-maritime-600" />
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-navy-900 tabular-nums">
            {stats.personil_unik}
          </p>
          <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-500 group-hover:text-maritime-600">
            <span>Personil unik aktif pada periode</span>
            <ArrowRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
          </p>
        </Link>

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Bertugas Hari Ini
            </span>
            <CalendarCheck2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-emerald-700 tabular-nums">
            {stats.sedang_bertugas_hari_ini}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">{formatTanggalPanjang(todayIso)}</p>
        </div>

        <button
          type="button"
          id="kpi-overlap-card"
          onClick={() => navigate('/surat?overlap=1')}
          className={`card group p-5 text-left transition-all hover:shadow-md ${
            stats.jumlah_tumpang_tindih > 0
              ? 'border-overlap-200 bg-overlap-50/70 hover:border-overlap-600/40'
              : 'hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-xs font-semibold uppercase tracking-wide ${
                stats.jumlah_tumpang_tindih > 0 ? 'text-overlap-700' : 'text-slate-500'
              }`}
            >
              Kasus Tumpang Tindih
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${
                stats.jumlah_tumpang_tindih > 0 ? 'text-overlap-600' : 'text-slate-400'
              }`}
            />
          </div>
          <p
            className={`mt-3 text-3xl font-bold tracking-tight tabular-nums ${
              stats.jumlah_tumpang_tindih > 0 ? 'text-overlap-700' : 'text-slate-700'
            }`}
          >
            {stats.jumlah_tumpang_tindih}
          </p>
          <p
            className={`mt-1.5 flex items-center gap-1 text-xs font-medium ${
              stats.jumlah_tumpang_tindih > 0 ? 'text-overlap-700' : 'text-slate-500'
            }`}
          >
            <span>Lihat daftar surat bentrok</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </p>
        </button>
      </div>

      {/* Dua panel utama */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Kasus Tumpang Tindih */}
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-navy-900">
                Kasus Tumpang Tindih ({stats.jumlah_tumpang_tindih})
              </h2>
              <p className="text-xs text-slate-500">
                Irisan hari aktif pada dua surat berbeda untuk personil yang sama
              </p>
            </div>
            <Link
              to="/surat?overlap=1"
              className="text-xs font-semibold text-maritime-600 hover:underline"
            >
              Filter Surat
            </Link>
          </div>

          {stats.kasus_tumpang_tindih.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              Tidak ada tumpang tindih penugasan pada periode {labelPeriode}.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.kasus_tumpang_tindih.slice(0, 8).map((c) => (
                <li key={c.id} className="px-5 py-3.5 hover:bg-overlap-50/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      to={`/personil/${encodeURIComponent(c.id_pegawai)}`}
                      className="text-sm font-semibold text-navy-900 hover:text-maritime-600 hover:underline"
                    >
                      {c.nama_pegawai}
                    </Link>
                    <OverlapBadge cases={[c]} label={`${c.jumlah_hari_irisan} hari irisan`} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-slate-600">
                    <Link
                      to={`/surat/${encodeURIComponent(c.surat_a_id)}`}
                      className="font-medium text-overlap-700 hover:underline"
                    >
                      {c.nomor_a}
                    </Link>
                    <span className="text-slate-400">↔</span>
                    <Link
                      to={`/surat/${encodeURIComponent(c.surat_b_id)}`}
                      className="font-medium text-overlap-700 hover:underline"
                    >
                      {c.nomor_b}
                    </Link>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    Irisan: {formatRentangTanggal(c.irisan_mulai, c.irisan_selesai)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Personil Sedang Bertugas Hari Ini */}
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-navy-900">
                Sedang Bertugas Hari Ini ({stats.sedang_bertugas_hari_ini})
              </h2>
              <p className="text-xs text-slate-500">
                Berdasarkan hari aktif pada {formatTanggalPanjang(todayIso)}
              </p>
            </div>
            <Link to="/timeline" className="text-xs font-semibold text-maritime-600 hover:underline">
              Buka Timeline
            </Link>
          </div>

          {stats.personil_hari_ini.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              Tidak ada personil yang tercatat aktif bertugas hari ini.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.personil_hari_ini.map((p) => {
                const pegOv = overlapIndex.byPegawaiId.get(p.id_pegawai) ?? [];
                return (
                  <li key={p.id_pegawai} className="px-5 py-3.5 hover:bg-slate-50/70">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          to={`/personil/${encodeURIComponent(p.id_pegawai)}`}
                          className="block truncate text-sm font-semibold text-navy-900 hover:text-maritime-600 hover:underline"
                        >
                          {p.nama_lengkap}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {p.unit_kerja || p.perangkat_daerah || '-'}
                        </p>
                      </div>
                      {pegOv.length > 0 && <OverlapBadge cases={pegOv} compact />}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {p.surat_list.map((s) => (
                        <Link
                          key={s.id}
                          to={`/surat/${encodeURIComponent(s.id)}`}
                          className="inline-flex items-center gap-1 rounded bg-navy-50 px-2 py-0.5 font-mono text-[11px] font-medium text-navy-800 hover:bg-navy-100"
                        >
                          <span>{s.nomor_surat}</span>
                          <span className="font-sans text-[10px] text-slate-500">· {s.peran}</span>
                        </Link>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
