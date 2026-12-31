import { useMemo } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Info } from 'lucide-react';
import { SuratForm, type SuratFormInitialValue } from '../components/SuratForm';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../context/DashboardContext';

export function AdminEditPage() {
  const { id } = useParams<{ id: string }>();
  const { isAdmin } = useAuth();
  const { suratById, penugasanBySuratId } = useDashboard();
  const navigate = useNavigate();

  const surat = id ? suratById.get(id) : undefined;
  const penugasan = id ? penugasanBySuratId.get(id) ?? [] : [];

  const initialValue: SuratFormInitialValue | null = useMemo(() => {
    if (!surat) return null;
    return {
      id: surat.id,
      nomor_surat: surat.nomor_surat,
      tahun: surat.tahun,
      tanggal_terbit: surat.tanggal_terbit,
      perihal: surat.perihal,
      tanggal_mulai: surat.tanggal_mulai,
      tanggal_selesai: surat.tanggal_selesai,
      satuan_hari: surat.satuan_hari,
      jumlah_hari: surat.jumlah_hari,
      sumber_input: surat.sumber_input,
      unit_kerja: surat.unit_kerja ?? '',
      personil: penugasan.map((p) => ({
        id_pegawai: p.id_pegawai,
        nama_snapshot: p.nama_snapshot,
        peran: p.peran,
        jumlah_hari: p.jumlah_hari,
        urutan: p.urutan,
      })),
    };
  }, [surat, penugasan]);

  if (!isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  if (!surat || !initialValue) {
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link
            to={`/surat/${encodeURIComponent(surat.id)}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-navy-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Detail Surat
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-navy-900">
            Koreksi Surat Tugas
          </h1>
          <p className="mt-0.5 font-mono text-xs text-slate-500">{surat.nomor_surat}</p>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        <span>
          Edit langsung hanya mengoreksi data yang salah ketik dan <strong>tidak</strong> menambah
          nomor revisi (tetap Revisi ke-{surat.revisi_ke}). Jika terdapat surat revisi baru dengan
          PDF baru, gunakan menu <strong>Revisi</strong>.
        </span>
      </div>

      <SuratForm
        key={`edit-${surat.id}-${surat.updated_at}`}
        mode="edit"
        initialValue={initialValue}
        submitLabel="Simpan Koreksi"
        onSaved={(res) => navigate(`/surat/${encodeURIComponent(res.id)}`)}
      />
    </div>
  );
}
