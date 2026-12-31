import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useDashboard } from '../context/DashboardContext';
import {
  formatTanggalPendek,
  getMonthDaysIso,
  isWeekendIso,
  isoToUtcDay,
  NAMA_BULAN_PANJANG,
  NAMA_HARI_PENDEK,
  todayJakartaIso,
  utcDayOfWeek,
} from '../domain/tanggal';
import type { SuratTugas } from '../types/models';

interface DayCellInfo {
  surats: SuratTugas[];
  activeSurats: SuratTugas[];
  isWeekend: boolean;
  isOverlap: boolean;
  isKerjaWeekendInactive: boolean;
}

export function TimelinePage() {
  const { data, isLoading, unitKerjaOptions, overlapIndex } = useDashboard();
  const navigate = useNavigate();

  const todayIso = todayJakartaIso();
  const [year, setYear] = useState<number>(Number(todayIso.slice(0, 4)));
  const [month, setMonth] = useState<number>(Number(todayIso.slice(5, 7))); // 1..12
  const [spanMonths, setSpanMonths] = useState<1 | 2>(1);
  const [unitFilter, setUnitFilter] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [onlyOverlap, setOnlyOverlap] = useState<boolean>(false);

  const days = useMemo(() => {
    const first = getMonthDaysIso(year, month);
    if (spanMonths === 1) return first;
    const nextY = month === 12 ? year + 1 : year;
    const nextM = month === 12 ? 1 : month + 1;
    return [...first, ...getMonthDaysIso(nextY, nextM)];
  }, [year, month, spanMonths]);

  const monthGroups = useMemo(() => {
    const groups: { key: string; label: string; count: number }[] = [];
    for (const iso of days) {
      const y = Number(iso.slice(0, 4));
      const m = Number(iso.slice(5, 7));
      const key = `${y}-${m}`;
      const last = groups[groups.length - 1];
      if (last && last.key === key) {
        last.count += 1;
      } else {
        groups.push({ key, label: `${NAMA_BULAN_PANJANG[m - 1]} ${y}`, count: 1 });
      }
    }
    return groups;
  }, [days]);

  const firstDay = days[0];
  const lastDay = days[days.length - 1];

  const rows = useMemo(() => {
    if (!data || !firstDay || !lastDay) return [];
    const activeSuratMap = new Map<string, SuratTugas>(
      data.surat.filter((s) => !s.is_deleted).map((s) => [s.id, s])
    );

    const byPegawai = new Map<string, SuratTugas[]>();
    for (const pg of data.penugasan) {
      const s = activeSuratMap.get(pg.surat_id);
      if (!s) continue;
      if (s.tanggal_selesai < firstDay || s.tanggal_mulai > lastDay) continue;
      const list = byPegawai.get(pg.id_pegawai);
      if (list) {
        if (!list.some((item) => item.id === s.id)) list.push(s);
      } else {
        byPegawai.set(pg.id_pegawai, [s]);
      }
    }

    const q = search.trim().toLowerCase();
    const pegawaiMap = new Map(data.pegawai.map((p) => [p.id_pegawai, p]));

    const result: {
      id_pegawai: string;
      nama_lengkap: string;
      unit: string;
      cells: DayCellInfo[];
      overlapDaysCount: number;
      suratCount: number;
    }[] = [];

    for (const [idPegawai, surats] of byPegawai.entries()) {
      const master = pegawaiMap.get(idPegawai);
      const nama = master?.nama_lengkap || idPegawai;
      const unit = master?.unit_kerja || '';

      if (unitFilter !== 'ALL' && unit !== unitFilter) continue;
      if (q && !nama.toLowerCase().includes(q) && !idPegawai.includes(q)) continue;

      let overlapDaysCount = 0;
      const cells: DayCellInfo[] = days.map((iso) => {
        const isWeekend = isWeekendIso(iso);
        const covering = surats.filter(
          (s) => s.tanggal_mulai <= iso && s.tanggal_selesai >= iso
        );
        const activeSurats = covering.filter(
          (s) => s.satuan_hari === 'kalender' || !isWeekend
        );
        const isOverlap = activeSurats.length >= 2;
        if (isOverlap) overlapDaysCount += 1;
        const isKerjaWeekendInactive =
          isWeekend &&
          activeSurats.length === 0 &&
          covering.some((s) => s.satuan_hari === 'kerja');

        return {
          surats: covering,
          activeSurats,
          isWeekend,
          isOverlap,
          isKerjaWeekendInactive,
        };
      });

      if (onlyOverlap && overlapDaysCount === 0) continue;

      result.push({
        id_pegawai: idPegawai,
        nama_lengkap: nama,
        unit,
        cells,
        overlapDaysCount,
        suratCount: surats.length,
      });
    }

    result.sort(
      (a, b) =>
        b.overlapDaysCount - a.overlapDaysCount ||
        b.suratCount - a.suratCount ||
        a.nama_lengkap.localeCompare(b.nama_lengkap, 'id')
    );

    return result;
  }, [data, days, firstDay, lastDay, search, unitFilter, onlyOverlap]);

  const shiftMonth = (delta: number) => {
    const total = year * 12 + (month - 1) + delta;
    setYear(Math.floor(total / 12));
    setMonth((total % 12) + 1);
  };

  const quickJumpMonths = [
    { label: 'Mar', month: 3 },
    { label: 'Mei', month: 5 },
    { label: 'Jul', month: 7 },
    { label: 'Agu', month: 8 },
    { label: 'Okt', month: 10 },
    { label: 'Des', month: 12 },
  ];

  const dayColWidth = spanMonths === 1 ? 'min-w-[28px]' : 'min-w-[22px]';

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">
            Timeline Penugasan
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Gantt penugasan per personil · akhir pekan pada surat hari kerja diarsir · irisan aktif ditandai merah
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {quickJumpMonths.map((qm) => (
            <button
              key={qm.month}
              type="button"
              onClick={() => {
                setYear(2026);
                setMonth(qm.month);
              }}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                year === 2026 && month === qm.month
                  ? 'border-navy-900 bg-navy-900 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {qm.label} 26
            </button>
          ))}
        </div>
      </div>

      {/* Controls */}
      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="rounded p-1.5 text-slate-700 hover:bg-white"
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[145px] text-center text-xs font-bold text-navy-900">
              {NAMA_BULAN_PANJANG[month - 1]} {year}
              {spanMonths === 2 && ' (+1 bln)'}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="rounded p-1.5 text-slate-700 hover:bg-white"
              aria-label="Bulan berikutnya"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <select
            value={spanMonths}
            onChange={(e) => setSpanMonths(Number(e.target.value) as 1 | 2)}
            className="input-field w-auto py-1.5 text-xs"
            aria-label="Rentang bulan"
          >
            <option value={1}>1 Bulan</option>
            <option value={2}>2 Bulan</option>
          </select>

          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau NIP/NIK..."
              className="input-field py-1.5 pl-8 text-xs"
            />
          </div>

          {unitKerjaOptions.length > 0 && (
            <select
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className="input-field w-auto py-1.5 text-xs"
              aria-label="Filter unit kerja"
            >
              <option value="ALL">Semua Unit Kerja</option>
              {unitKerjaOptions.map((uk) => (
                <option key={uk} value={uk}>
                  {uk}
                </option>
              ))}
            </select>
          )}

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={onlyOverlap}
              onChange={(e) => setOnlyOverlap(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-overlap-600"
            />
            <AlertTriangle className="h-3.5 w-3.5 text-overlap-600" />
            <span>Hanya tumpang tindih</span>
          </label>
        </div>

        {/* Legenda */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-5 rounded-sm bg-navy-800" />
            Hari Kerja (Aktif)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-5 rounded-sm bg-maritime-600" />
            Hari Kalender (Aktif)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-5 rounded-sm border border-sky-200 bg-sky-100 bg-weekend-hatch" />
            Akhir Pekan di Surat Hari Kerja (Nonaktif)
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-overlap-700">
            <span className="inline-block h-3 w-5 rounded-sm bg-overlap-600" />
            Tumpang Tindih (≥2 Surat Aktif)
          </span>
        </div>
      </div>

      {/* Matriks Timeline */}
      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-xs text-slate-500">Memuat timeline...</div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Tidak ada penugasan aktif pada periode bulan ini. Coba tombol bulan cepat (mis. Jul 26 atau Des 26).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 min-w-[210px] max-w-[240px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left"
                  >
                    Personil ({rows.length})
                  </th>
                  {monthGroups.map((mg) => (
                    <th
                      key={mg.key}
                      colSpan={mg.count}
                      className="border-b border-r border-slate-200 px-2 py-1.5 text-center text-navy-900"
                    >
                      {mg.label}
                    </th>
                  ))}
                </tr>
                <tr className="bg-slate-50 text-[10px] text-slate-500 tabular-nums">
                  {days.map((iso) => {
                    const isWeekend = isWeekendIso(iso);
                    const isToday = iso === todayIso;
                    const dow = utcDayOfWeek(isoToUtcDay(iso));
                    return (
                      <th
                        key={iso}
                        className={`${dayColWidth} border-b border-r border-slate-200 px-0.5 py-1 text-center font-medium ${
                          isToday
                            ? 'bg-emerald-100 text-emerald-900 font-bold'
                            : isWeekend
                            ? 'bg-weekend-col text-slate-400'
                            : 'text-slate-600'
                        }`}
                        title={`${NAMA_HARI_PENDEK[dow]}, ${formatTanggalPendek(iso)}`}
                      >
                        <div>{NAMA_HARI_PENDEK[dow].slice(0, 1)}</div>
                        <div>{Number(iso.slice(8, 10))}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const hasAnyPegOverlap = (overlapIndex.byPegawaiId.get(row.id_pegawai) ?? []).length > 0;
                  return (
                    <tr key={row.id_pegawai} className="hover:bg-slate-50/70">
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            to={`/personil/${encodeURIComponent(row.id_pegawai)}`}
                            className="truncate text-xs font-semibold text-navy-900 hover:text-maritime-600 hover:underline"
                            title={row.nama_lengkap}
                          >
                            {row.nama_lengkap}
                          </Link>
                          {row.overlapDaysCount > 0 ? (
                            <span className="shrink-0 rounded bg-overlap-100 px-1.5 py-0.5 text-[10px] font-bold text-overlap-700 tabular-nums">
                              {row.overlapDaysCount}h
                            </span>
                          ) : hasAnyPegOverlap ? (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-overlap-600"
                              title="Memiliki tumpang tindih di bulan lain"
                            />
                          ) : null}
                        </div>
                        <p className="truncate text-[10px] text-slate-500">{row.unit || '-'}</p>
                      </td>

                      {row.cells.map((cell, idx) => {
                        const iso = days[idx];
                        const dmy = formatTanggalPendek(iso);
                        const isToday = iso === todayIso;
                        if (cell.isOverlap) {
                          const title = `${dmy} · TUMPANG TINDIH (${cell.activeSurats.length} surat):\n${cell.activeSurats
                            .map((s) => `• ${s.nomor_surat} (${s.satuan_hari}) — ${s.perihal.replace(/\n/g, ' ')}`)
                            .join('\n')}`;
                          return (
                            <td
                              key={iso}
                              onClick={() => navigate(`/surat/${encodeURIComponent(cell.activeSurats[0].id)}`)}
                              className="cursor-pointer border-r border-slate-100 bg-overlap-600 p-0 text-center text-[9px] font-bold text-white hover:bg-overlap-700"
                              title={title}
                            >
                              {cell.activeSurats.length}
                            </td>
                          );
                        }

                        if (cell.activeSurats.length === 1) {
                          const s = cell.activeSurats[0];
                          const isKal = s.satuan_hari === 'kalender';
                          return (
                            <td
                              key={iso}
                              onClick={() => navigate(`/surat/${encodeURIComponent(s.id)}`)}
                              className={`cursor-pointer border-r border-slate-100 p-0 transition-opacity hover:opacity-80 ${
                                isKal ? 'bg-maritime-600' : 'bg-navy-800'
                              }`}
                              title={`${dmy} · ${s.nomor_surat} (${s.satuan_hari})\n${s.perihal.replace(/\n/g, ' ')}`}
                            >
                              <div className="h-7 w-full" />
                            </td>
                          );
                        }

                        if (cell.isKerjaWeekendInactive) {
                          const s = cell.surats[0];
                          return (
                            <td
                              key={iso}
                              className="border-r border-slate-200 bg-sky-100 bg-weekend-hatch p-0"
                              title={`${dmy} (Akhir Pekan) · Nonaktif pada surat hari kerja ${s.nomor_surat}`}
                            >
                              <div className="h-7 w-full" />
                            </td>
                          );
                        }

                        return (
                          <td
                            key={iso}
                            className={`border-r border-slate-100 p-0 ${
                              isToday
                                ? 'bg-emerald-50/60'
                                : cell.isWeekend
                                ? 'bg-weekend-col'
                                : ''
                            }`}
                          >
                            <div className="h-7 w-full" />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
