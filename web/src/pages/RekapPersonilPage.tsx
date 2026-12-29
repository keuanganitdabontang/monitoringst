import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpDown, Download, FileSpreadsheet, Search } from 'lucide-react';
import { OverlapBadge } from '../components/OverlapBadge';
import { useDashboard } from '../context/DashboardContext';
import { computeRekapPersonil, type PeriodeFilter, type RekapPersonilRow } from '../domain/rekap';
import { todayJakartaIso } from '../domain/tanggal';
import { exportRekapExcel, exportRekapPdf } from '../utils/exportData';

const columnHelper = createColumnHelper<RekapPersonilRow>();

export function RekapPersonilPage() {
  const { data, isLoading, activeUnits, overlapIndex } = useDashboard();

  const currentYear = Number(todayJakartaIso().slice(0, 4));
  const [selectedTahun, setSelectedTahun] = useState<string>(String(currentYear));
  const [customMulai, setCustomMulai] = useState(`${currentYear}-01-01`);
  const [customSelesai, setCustomSelesai] = useState(`${currentYear}-12-31`);
  const [unitFilter, setUnitFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [onlyAssigned, setOnlyAssigned] = useState(true);
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'jumlah_hari_tugas', desc: true },
  ]);

  const tahunOptions = useMemo(() => {
    const set = new Set<number>([currentYear, ...(data?.tahun_tersedia ?? [])]);
    return Array.from(set).sort((a, b) => b - a);
  }, [currentYear, data?.tahun_tersedia]);

  const periode: PeriodeFilter | undefined = useMemo(() => {
    if (selectedTahun === 'ALL') return undefined;
    if (selectedTahun === 'CUSTOM') {
      return customMulai && customSelesai ? { mulai: customMulai, selesai: customSelesai } : undefined;
    }
    return { mulai: `${selectedTahun}-01-01`, selesai: `${selectedTahun}-12-31` };
  }, [selectedTahun, customMulai, customSelesai]);

  const rows = useMemo(() => {
    if (!data) return [];
    return computeRekapPersonil(data.surat, data.penugasan, data.pegawai, overlapIndex, {
      periode,
      unit: unitFilter,
      search,
      onlyWithAssignment: onlyAssigned,
    });
  }, [data, overlapIndex, periode, unitFilter, search, onlyAssigned]);

  const columns = useMemo(
    () => [
      columnHelper.accessor('id_pegawai', {
        header: 'NIP / NIK',
        cell: (info) => {
          const r = info.row.original;
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  r.jenis_id === 'NIK'
                    ? 'bg-teal-50 text-teal-800'
                    : 'bg-navy-50 text-navy-800'
                }`}
              >
                {r.jenis_id}
              </span>
              <span className="font-mono text-xs text-slate-700 tabular-nums">{r.id_pegawai}</span>
            </div>
          );
        },
      }),
      columnHelper.accessor('nama_lengkap', {
        header: 'Nama Personil',
        cell: (info) => {
          const r = info.row.original;
          return (
            <div>
              <Link
                to={`/personil/${encodeURIComponent(r.id_pegawai)}`}
                className="text-xs font-semibold text-navy-900 hover:text-maritime-600 hover:underline"
              >
                {r.nama_lengkap}
              </Link>
              {!r.aktif && (
                <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                  Nonaktif
                </span>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor('unit', {
        header: 'Unit Kerja',
        cell: (info) => (
          <span className="text-xs text-slate-600">{info.getValue() || '-'}</span>
        ),
      }),
      columnHelper.accessor('jumlah_surat', {
        header: 'Jml Surat',
        cell: (info) => (
          <span className="text-xs font-semibold text-slate-900 tabular-nums">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor('jumlah_hari_tugas', {
        header: 'Hari Tugas (Unik)',
        cell: (info) => (
          <span className="rounded bg-maritime-50 px-2 py-0.5 text-xs font-semibold text-maritime-700 tabular-nums">
            {info.getValue()} hr
          </span>
        ),
      }),
      columnHelper.accessor('jumlah_tumpang_tindih', {
        header: 'Tumpang Tindih',
        cell: (info) => {
          const r = info.row.original;
          return r.jumlah_tumpang_tindih > 0 ? (
            <OverlapBadge cases={r.overlaps} label={`${r.jumlah_tumpang_tindih} kasus`} />
          ) : (
            <span className="text-xs text-slate-400">—</span>
          );
        },
      }),
      columnHelper.accessor('peran_terbanyak', {
        header: 'Peran Terbanyak',
        cell: (info) => <span className="text-xs text-slate-700">{info.getValue()}</span>,
      }),
    ],
    []
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">Rekap per Personil</h1>
          <p className="mt-1 text-sm text-slate-500">
            Jumlah hari tugas dihitung dari gabungan hari aktif unik (hari tumpang tindih tidak dihitung ganda)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportRekapExcel(rows)}
            disabled={rows.length === 0}
            className="btn-secondary py-1.5 text-xs"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Ekspor Excel
          </button>
          <button
            type="button"
            onClick={() => exportRekapPdf(rows)}
            disabled={rows.length === 0}
            className="btn-secondary py-1.5 text-xs"
          >
            <Download className="h-3.5 w-3.5 text-overlap-600" />
            Ekspor PDF
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card space-y-3 p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className={`relative ${activeUnits.length > 0 ? 'md:col-span-4' : 'md:col-span-6'}`}>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, NIP/NIK, jabatan..."
              className="input-field pl-9 text-xs"
            />
          </div>

          {/* Filter unit disembunyikan otomatis bila ref_unit kosong (PRD Risiko R10) */}
          {activeUnits.length > 0 && (
            <div className="md:col-span-3">
              <select
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                className="input-field text-xs"
                aria-label="Filter unit kerja"
              >
                <option value="ALL">Semua Unit Kerja</option>
                {activeUnits.map((u) => (
                  <option key={u.nama_unit} value={u.nama_unit}>
                    {u.nama_unit}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="md:col-span-2">
            <select
              value={selectedTahun}
              onChange={(e) => setSelectedTahun(e.target.value)}
              className="input-field text-xs"
              aria-label="Filter periode rekap"
            >
              {tahunOptions.map((y) => (
                <option key={y} value={String(y)}>
                  Tahun {y}
                </option>
              ))}
              <option value="ALL">Semua Tahun</option>
              <option value="CUSTOM">Rentang Kustom</option>
            </select>
          </div>

          {selectedTahun === 'CUSTOM' && (
            <div className="flex items-center gap-1.5 md:col-span-3">
              <input
                type="date"
                value={customMulai}
                onChange={(e) => setCustomMulai(e.target.value)}
                className="input-field text-xs tabular-nums"
              />
              <span className="text-xs text-slate-400">–</span>
              <input
                type="date"
                value={customSelesai}
                onChange={(e) => setCustomSelesai(e.target.value)}
                className="input-field text-xs tabular-nums"
              />
            </div>
          )}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={onlyAssigned}
            onChange={(e) => setOnlyAssigned(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-navy-900"
          />
          <span>Sembunyikan pegawai tanpa penugasan pada periode ini</span>
        </label>
      </div>

      {/* Tabel */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th key={header.id} className="whitespace-nowrap px-4 py-3">
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">
                    Menghitung rekap personil...
                  </td>
                </tr>
              ) : table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">
                    Tidak ada data personil untuk filter ini.
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    className={
                      row.original.jumlah_tumpang_tindih > 0
                        ? 'bg-overlap-50/35 hover:bg-overlap-50/60'
                        : 'hover:bg-slate-50'
                    }
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-3">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
