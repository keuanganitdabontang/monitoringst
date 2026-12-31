import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Briefcase, Building2, User } from 'lucide-react';
import { OverlapBadge } from '../components/OverlapBadge';
import { useDashboard } from '../context/DashboardContext';
import { computeDetailPersonil } from '../domain/rekap';
import { formatRentangTanggal, formatTanggalPendek } from '../domain/tanggal';

export function DetailPersonilPage() {
  const { id } = useParams<{ id: string }>();
  const { data, pegawaiById, overlapIndex } = useDashboard();

  const decodedId = id ? decodeURIComponent(id) : '';
  const master = decodedId ? pegawaiById.get(decodedId) : undefined;

  const detail = useMemo(() => {
    if (!data || !decodedId) return { riwayat: [], ringkasanTahunan: [] };
    return computeDetailPersonil(decodedId, data.surat, data.penugasan, overlapIndex);
  }, [data, decodedId, overlapIndex]);

  const allOverlaps = decodedId ? overlapIndex.byPegawaiId.get(decodedId) ?? [] : [];

  if (!master && detail.riwayat.length === 0) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm font-semibold text-slate-700">Data personil tidak ditemukan.</p>
        <Link to="/rekap" className="btn-secondary mt-4">
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Rekap Personil
        </Link>
      </div>
    );
  }

  const namaTampil = master?.nama_lengkap || detail.riwayat[0]?.penugasan.nama_snapshot || decodedId;
  const jenisId = master?.jenis_id || (decodedId.length === 16 ? 'NIK' : 'NIP');

  return (
    <div className="space-y-5">
      <Link
        to="/rekap"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-navy-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Kembali ke Rekap Personil
      </Link>

      {/* Kartu Profil */}
      <div className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-white">
              <User className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-navy-900">{namaTampil}</h1>
                {master && !master.aktif && (
                  <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                    Nonaktif
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <span
                    className={`rounded px-1.5 py-0.5 font-sans text-[10px] font-semibold ${
                      jenisId === 'NIK'
                        ? 'bg-teal-50 text-teal-800'
                        : 'bg-navy-50 text-navy-800'
                    }`}
                  >
                    {jenisId}
                  </span>
                  {decodedId}
                </span>
                {master?.jabatan && (
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="h-3.5 w-3.5 text-slate-400" />
                    {master.jabatan}
                  </span>
                )}
                {(master?.perangkat_daerah || master?.unit_kerja) && (
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                    {[master?.perangkat_daerah, master?.unit_kerja].filter(Boolean).join(' · ')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <OverlapBadge cases={allOverlaps} />
        </div>
      </div>

      {/* Ringkasan per Tahun */}
      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-sm font-bold text-navy-900">Ringkasan Penugasan per Tahun</h2>
        </div>
        {detail.ringkasanTahunan.length === 0 ? (
          <p className="px-5 py-6 text-xs text-slate-500">Belum ada penugasan tercatat.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2 lg:grid-cols-3">
            {detail.ringkasanTahunan.map((rt) => (
              <div key={rt.tahun} className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-base font-bold text-navy-900 tabular-nums">
                    Tahun {rt.tahun}
                  </span>
                  <span className="text-xs font-semibold text-maritime-700 tabular-nums">
                    {rt.jumlah_surat} surat · {rt.jumlah_hari_tugas} hr unik
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {rt.distribusi_peran.map((dp) => (
                    <span
                      key={dp.peran}
                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 tabular-nums"
                    >
                      {dp.peran}: <strong>{dp.jumlah}</strong>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Riwayat Surat Tugas (terbaru di atas; baris bentrok berlatar merah muda!) */}
      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-sm font-bold text-navy-900">
            Riwayat Surat Tugas ({detail.riwayat.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Nomor Surat</th>
                <th className="px-4 py-3">Perihal</th>
                <th className="px-4 py-3">Periode</th>
                <th className="px-4 py-3">Peran</th>
                <th className="px-4 py-3 text-right">Hari</th>
                <th className="px-4 py-3">Status Bentrok</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {detail.riwayat.map(({ surat, penugasan, overlaps }) => {
                const isConflict = overlaps.length > 0;
                return (
                  <tr
                    key={penugasan.id}
                    className={
                      isConflict ? 'bg-rose-50 hover:bg-rose-100/70' : 'hover:bg-slate-50'
                    }
                  >
                    <td className="whitespace-nowrap px-4 py-3 align-top">
                      <Link
                        to={`/surat/${encodeURIComponent(surat.id)}`}
                        className="font-mono font-semibold text-navy-900 hover:text-maritime-600 hover:underline"
                      >
                        {surat.nomor_surat}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        Terbit: {formatTanggalPendek(surat.tanggal_terbit)}
                      </p>
                    </td>
                    <td className="max-w-sm px-4 py-3 align-top">
                      <p className="line-clamp-2 text-slate-700" title={surat.perihal}>
                        {surat.perihal.replace(/\n/g, ' ')}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 align-top tabular-nums">
                      <p className="font-medium text-slate-800">
                        {formatRentangTanggal(surat.tanggal_mulai, surat.tanggal_selesai)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {surat.jumlah_hari} hr {surat.satuan_hari}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 align-top text-slate-800">
                      {penugasan.peran}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right align-top font-semibold text-slate-900 tabular-nums">
                      {penugasan.jumlah_hari} hr
                    </td>
                    <td className="px-4 py-3 align-top">
                      {isConflict ? (
                        <div className="space-y-1">
                          {overlaps.map((ov) => (
                            <div
                              key={ov.case.id}
                              className="flex flex-col rounded border border-overlap-200 bg-white/90 px-2 py-1 text-[11px]"
                            >
                              <span className="inline-flex items-center gap-1 font-semibold text-overlap-700">
                                <AlertTriangle className="h-3 w-3" />
                                Bentrok {ov.case.jumlah_hari_irisan} hr
                              </span>
                              <Link
                                to={`/surat/${encodeURIComponent(ov.lawan_id)}`}
                                className="font-mono text-overlap-700 hover:underline"
                              >
                                {ov.lawan_nomor}
                              </Link>
                              <span className="text-slate-500 tabular-nums">
                                {formatRentangTanggal(ov.case.irisan_mulai, ov.case.irisan_selesai)}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">Aman</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
