import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ClipboardCheck,
  Edit3,
  GitBranch,
  History,
  Trash2,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { OverlapBadge } from '../components/OverlapBadge';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';
import { hitungHariAktif } from '../domain/hariAktif';
import { resolveSuratUnitKerja } from '../domain/rekap';
import { formatDateTimeJakarta, formatRentangTanggal, formatTanggalPanjang } from '../domain/tanggal';
import type { SuratTugasAdmin } from '../types/models';

export function DetailSuratPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { isAdmin, token } = useAuth();
  const { suratById, penugasanBySuratId, pegawaiById, overlapIndex, invalidate } = useDashboard();

  const surat = id ? suratById.get(id) : undefined;
  const personil = id ? penugasanBySuratId.get(id) ?? [] : [];
  const overlaps = id ? overlapIndex.bySuratId.get(id) ?? [] : [];

  const [adminDetail, setAdminDetail] = useState<SuratTugasAdmin | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    let active = true;
    if (!isAdmin || !token || !id) {
      setAdminDetail(null);
      return;
    }
    setAdminLoading(true);
    apiClient
      .getSuratAdmin(token, id)
      .then((res) => {
        if (active && res.ok && res.data) {
          setAdminDetail(res.data);
        }
      })
      .finally(() => {
        if (active) setAdminLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, token, id, surat?.revisi_ke]);

  if (!surat) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm font-semibold text-slate-700">Surat tugas tidak ditemukan.</p>
        <Link to="/surat" className="btn-secondary mt-4">
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Daftar Surat
        </Link>
      </div>
    );
  }

  const hariAktifHitungan = hitungHariAktif(
    surat.tanggal_mulai,
    surat.tanggal_selesai,
    surat.satuan_hari
  );
  const resolvedUnit = resolveSuratUnitKerja(surat, personil, pegawaiById);

  const handleDelete = async () => {
    if (!token) return;
    setDeleting(true);
    setActionError('');
    try {
      const res = await apiClient.deleteSurat(token, surat.id);
      if (!res.ok) {
        setActionError(res.error?.message || 'Gagal menghapus surat tugas.');
        return;
      }
      await invalidate();
      navigate('/surat');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/surat"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-navy-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Daftar Surat
        </Link>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/admin/pembayaran/${encodeURIComponent(surat.id)}`}
              className="btn-primary py-1.5 text-xs"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Uji Pembayaran
            </Link>
            <Link
              to={`/admin/edit/${encodeURIComponent(surat.id)}`}
              className="btn-secondary py-1.5 text-xs"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
            </Link>
            <Link
              to={`/admin/input?revisi=${encodeURIComponent(surat.id)}`}
              className="btn-secondary py-1.5 text-xs"
            >
              <GitBranch className="h-3.5 w-3.5 text-amber-700" />
              Revisi
            </Link>
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="btn-secondary border-overlap-200 py-1.5 text-xs text-overlap-700 hover:bg-overlap-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus
            </button>
          </div>
        )}
      </div>

      {actionError && (
        <div className="rounded-lg border border-overlap-200 bg-overlap-50 px-4 py-3 text-xs text-overlap-700">
          {actionError}
        </div>
      )}

      {/* Header metadata */}
      <div className="card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-bold text-navy-900 sm:text-2xl">
                {surat.nomor_surat}
              </h1>
              {surat.revisi_ke > 0 && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                  Revisi ke-{surat.revisi_ke}
                </span>
              )}
              <OverlapBadge cases={overlaps} />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Sumber input: <span className="font-medium uppercase">{surat.sumber_input}</span> · Diperbarui{' '}
              {formatDateTimeJakarta(surat.updated_at)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Tanggal Terbit
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900 tabular-nums">
              {formatTanggalPanjang(surat.tanggal_terbit)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Periode Penugasan
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900 tabular-nums">
              {formatRentangTanggal(surat.tanggal_mulai, surat.tanggal_selesai)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Jumlah Hari &amp; Satuan
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900 tabular-nums">
              {surat.jumlah_hari} hari{' '}
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700">
                {surat.satuan_hari}
              </span>
              {hariAktifHitungan !== surat.jumlah_hari && (
                <span className="ml-1.5 text-xs text-amber-700">
                  (hitungan: {hariAktifHitungan})
                </span>
              )}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Jumlah Personil
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900 tabular-nums">
              {personil.length} orang
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Unit Kerja Penugasan
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900">
              {resolvedUnit.unit_kerja || (
                <span className="italic text-slate-400">Belum ditentukan</span>
              )}
            </p>
            <p className="mt-0.5 text-[10px] font-medium text-slate-500">
              {resolvedUnit.source === 'manual'
                ? 'Pilihan Admin'
                : resolvedUnit.source === 'wpj'
                ? 'Otomatis dari WPJ'
                : 'Belum ada WPJ / pilihan manual'}
            </p>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Perihal / Maksud Penugasan
          </p>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-800">
            {surat.perihal}
          </p>
        </div>
      </div>

      {/* Peringatan tumpang tindih */}
      {overlaps.length > 0 && (
        <div className="rounded-xl border border-overlap-200 bg-overlap-50 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-overlap-700">
            <AlertTriangle className="h-4 w-4 text-overlap-600" />
            <span>Tumpang Tindih Terdeteksi ({overlaps.length} kasus)</span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {overlaps.map((c) => {
              const lawanId = c.surat_a_id === surat.id ? c.surat_b_id : c.surat_a_id;
              const lawanNomor = c.surat_a_id === surat.id ? c.nomor_b : c.nomor_a;
              return (
                <div
                  key={c.id}
                  className="rounded-lg border border-overlap-200 bg-white px-3.5 py-2.5 text-xs"
                >
                  <Link
                    to={`/personil/${encodeURIComponent(c.id_pegawai)}`}
                    className="font-semibold text-navy-900 hover:text-maritime-600 hover:underline"
                  >
                    {c.nama_pegawai}
                  </Link>
                  <p className="mt-0.5 text-slate-600">
                    Beririsan dengan{' '}
                    <Link
                      to={`/surat/${encodeURIComponent(lawanId)}`}
                      className="font-mono font-semibold text-overlap-700 hover:underline"
                    >
                      {lawanNomor}
                    </Link>
                  </p>
                  <p className="mt-0.5 text-overlap-700 tabular-nums">
                    {c.jumlah_hari_irisan} hari aktif ({formatRentangTanggal(c.irisan_mulai, c.irisan_selesai)})
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Daftar Personil */}
      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-sm font-bold text-navy-900">
            Daftar Personil yang Ditugaskan ({personil.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="w-12 px-4 py-2.5">No</th>
                <th className="px-4 py-2.5">NIP / NIK</th>
                <th className="px-4 py-2.5">Nama</th>
                <th className="px-4 py-2.5">Unit Kerja</th>
                <th className="px-4 py-2.5">Peran dalam Tim</th>
                <th className="px-4 py-2.5 text-right">Hari</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {personil.map((pg) => {
                const master = pegawaiById.get(pg.id_pegawai);
                const rowOverlaps = overlaps.filter((o) => o.id_pegawai === pg.id_pegawai);
                return (
                  <tr
                    key={pg.id}
                    className={rowOverlaps.length > 0 ? 'bg-overlap-50/40' : 'hover:bg-slate-50'}
                  >
                    <td className="px-4 py-2.5 font-medium text-slate-500 tabular-nums">
                      {pg.urutan}.
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-700 tabular-nums">
                      {pg.id_pegawai}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/personil/${encodeURIComponent(pg.id_pegawai)}`}
                          className="font-semibold text-navy-900 hover:text-maritime-600 hover:underline"
                        >
                          {pg.nama_snapshot}
                        </Link>
                        {rowOverlaps.length > 0 && <OverlapBadge cases={rowOverlaps} compact />}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{master?.unit_kerja || '-'}</td>
                    <td className="px-4 py-2.5 text-slate-800">{pg.peran}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                      {pg.jumlah_hari} hr
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Riwayat Revisi (khusus admin sesuai F7 & keamanan tautan PDF) */}
      {isAdmin && (
        <div className="card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
            <History className="h-4 w-4 text-navy-700" />
            <h2 className="text-sm font-bold text-navy-900">Riwayat Revisi (Khusus Admin)</h2>
          </div>

          {adminLoading ? (
            <p className="px-5 py-6 text-xs text-slate-500">Memuat riwayat revisi...</p>
          ) : !adminDetail || adminDetail.riwayat_revisi.length === 0 ? (
            <p className="px-5 py-6 text-xs text-slate-500">
              Belum ada revisi sebelumnya untuk surat tugas ini.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {adminDetail.riwayat_revisi.map((rev) => {
                let summary = '';
                try {
                  const parsed = JSON.parse(rev.snapshot_json) as {
                    surat?: {
                      tanggal_mulai: string;
                      tanggal_selesai: string;
                      jumlah_hari: number;
                      satuan_hari: string;
                    };
                    penugasan?: unknown[];
                  };
                  if (parsed.surat) {
                    summary = `${formatRentangTanggal(
                      parsed.surat.tanggal_mulai,
                      parsed.surat.tanggal_selesai
                    )} · ${parsed.surat.jumlah_hari} hari ${parsed.surat.satuan_hari} · ${
                      parsed.penugasan?.length ?? 0
                    } personil`;
                  }
                } catch {
                  summary = 'Snapshot versi sebelumnya tersimpan.';
                }
                return (
                  <li
                    key={rev.id}
                    className="px-5 py-3 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-navy-900">
                        Versi Revisi ke-{rev.revisi_ke}
                      </span>
                      <span className="ml-2 text-slate-500">
                        Diganti pada {formatDateTimeJakarta(rev.diganti_pada)}
                      </span>
                      <p className="mt-0.5 text-slate-600">{summary}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Modal konfirmasi soft delete */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-navy-900">Hapus Surat Tugas?</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Surat <strong className="font-mono">{surat.nomor_surat}</strong> akan ditandai terhapus
              (soft delete). Data dapat dipulihkan dari Google Sheet bila diperlukan, dan nomor surat
              ini dapat dipakai kembali.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="btn-danger"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus Surat'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
