import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Search, UserPlus } from 'lucide-react';
import { AddPegawaiModal } from '../components/AddPegawaiModal';
import {
  SyncMasterPegawaiBanner,
  SyncMasterPegawaiButton,
} from '../components/SyncMasterPegawaiButton';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';

export function AdminPegawaiPage() {
  const { isAdmin } = useAuth();
  const { data, activeUnits, perangkatDaerahOptions, unitKerjaOptions, invalidate } = useDashboard();

  const [search, setSearch] = useState('');
  const [pdFilter, setPdFilter] = useState('ALL');
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [showInactive, setShowInactive] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const unitKerjaFilterOptions = useMemo(() => {
    if (pdFilter === 'ALL') return unitKerjaOptions;
    const set = new Set<string>();
    const out: string[] = [];
    for (const u of activeUnits) {
      if (u.perangkat_daerah.trim() === pdFilter) {
        const uk = u.unit_kerja.trim();
        if (uk && !set.has(uk)) {
          set.add(uk);
          out.push(uk);
        }
      }
    }
    const extras: string[] = [];
    for (const p of data?.pegawai ?? []) {
      if (p.perangkat_daerah.trim() === pdFilter) {
        const uk = p.unit_kerja.trim();
        if (uk && !set.has(uk)) {
          set.add(uk);
          extras.push(uk);
        }
      }
    }
    return [...out, ...extras.sort((a, b) => a.localeCompare(b, 'id'))];
  }, [pdFilter, unitKerjaOptions, activeUnits, data?.pegawai]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.pegawai ?? [])
      .filter((p) => {
        if (!showInactive && !p.aktif) return false;
        if (pdFilter !== 'ALL' && p.perangkat_daerah !== pdFilter) return false;
        if (unitFilter !== 'ALL' && p.unit_kerja !== unitFilter) return false;
        if (q) {
          const hit =
            p.id_pegawai.includes(q) ||
            p.nama.toLowerCase().includes(q) ||
            p.nama_lengkap.toLowerCase().includes(q) ||
            p.jabatan.toLowerCase().includes(q) ||
            p.perangkat_daerah.toLowerCase().includes(q) ||
            p.unit_kerja.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => Number(b.aktif) - Number(a.aktif) || a.nama.localeCompare(b.nama, 'id'));
  }, [data?.pegawai, search, pdFilter, unitFilter, showInactive]);

  if (!isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">Master Pegawai</h1>
          <p className="mt-1 text-sm text-slate-500">
            Menampilkan {list.length} pegawai · NIP (18 digit) &amp; NIK (16 digit, input manual)
          </p>
        </div>

        <div className="flex flex-wrap items-start gap-2.5">
          <SyncMasterPegawaiButton variant="full" />
          <button
            type="button"
            id="btn-open-add-pegawai"
            onClick={() => setModalOpen(true)}
            className="btn-primary py-2 text-xs"
          >
            <UserPlus className="h-4 w-4" />
            Tambah Pegawai
          </button>
        </div>
      </div>

      <SyncMasterPegawaiBanner />

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NIP/NIK, nama, jabatan, PD, atau unit kerja..."
            className="input-field pl-9 text-xs"
          />
        </div>

        {perangkatDaerahOptions.length > 0 && (
          <select
            value={pdFilter}
            onChange={(e) => {
              setPdFilter(e.target.value);
              setUnitFilter('ALL');
            }}
            className="input-field w-auto text-xs"
            aria-label="Filter perangkat daerah"
          >
            <option value="ALL">Semua Perangkat Daerah</option>
            {perangkatDaerahOptions.map((pd) => (
              <option key={pd} value={pd}>
                {pd}
              </option>
            ))}
          </select>
        )}

        {unitKerjaFilterOptions.length > 0 && (
          <select
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="input-field w-auto text-xs"
            aria-label="Filter unit kerja"
          >
            <option value="ALL">Semua Unit Kerja</option>
            {unitKerjaFilterOptions.map((uk) => (
              <option key={uk} value={uk}>
                {uk}
              </option>
            ))}
          </select>
        )}

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-navy-900"
          />
          <span>Tampilkan nonaktif</span>
        </label>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">NIP / NIK</th>
                <th className="px-4 py-3">Nama Tanpa Gelar</th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Jabatan</th>
                <th className="px-4 py-3">Perangkat Daerah</th>
                <th className="px-4 py-3">Unit Kerja</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada data pegawai sesuai filter.
                  </td>
                </tr>
              ) : (
                list.map((p) => (
                  <tr key={p.id_pegawai} className={p.aktif ? 'hover:bg-slate-50' : 'bg-slate-50/70 text-slate-400'}>
                    <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">
                      <span
                        className={`mr-1.5 rounded px-1.5 py-0.5 font-sans text-[10px] font-semibold ${
                          p.jenis_id === 'NIK'
                            ? 'bg-teal-50 text-teal-800'
                            : 'bg-navy-50 text-navy-800'
                        }`}
                      >
                        {p.jenis_id}
                      </span>
                      {p.id_pegawai}
                    </td>
                    <td className="px-4 py-3 font-medium">{p.nama}</td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/personil/${encodeURIComponent(p.id_pegawai)}`}
                        className="font-semibold text-navy-900 hover:text-maritime-600 hover:underline"
                      >
                        {p.nama_lengkap}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{p.jabatan || '-'}</td>
                    <td className="px-4 py-3">{p.perangkat_daerah || '-'}</td>
                    <td className="px-4 py-3">{p.unit_kerja || '-'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          p.aktif
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {p.aktif ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AddPegawaiModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={() => {
          invalidate();
        }}
        units={activeUnits}
      />
    </div>
  );
}
