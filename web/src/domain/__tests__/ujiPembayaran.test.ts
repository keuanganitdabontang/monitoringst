import { describe, expect, it } from 'vitest';
import type {
  HariLibur,
  Ketidakhadiran,
  Pegawai,
  Penugasan,
  SuratTugas,
  UjiPembayaranRecord,
} from '../../types/models';
import { evaluateSuratPembayaran, toUjiPembayaranDetail } from '../ujiPembayaran';

const peg1: Pegawai = {
  id_pegawai: '198506152010012011',
  jenis_id: 'NIP',
  nama: 'Rina',
  nama_lengkap: 'Rina Wijaya, S.E.',
  jabatan: 'Auditor',
  perangkat_daerah: 'Inspektorat Daerah',
  unit_kerja: 'Inspektorat Pembantu I',
  aktif: true,
};

const pegawaiById = new Map<string, Pegawai>([[peg1.id_pegawai, peg1]]);

function makeSurat(partial: Partial<SuratTugas> & { id: string; nomor_surat: string }): SuratTugas {
  return {
    tahun: 2026,
    tanggal_terbit: '2026-07-01',
    perihal: 'Pengawasan Contoh',
    tanggal_mulai: '2026-07-13', // Senin
    tanggal_selesai: '2026-07-17', // Jumat (5 hari kerja)
    satuan_hari: 'kerja',
    jumlah_hari: 5,
    revisi_ke: 0,
    sumber_input: 'manual',
    is_deleted: false,
    updated_at: '2026-07-01T08:00:00Z',
    ...partial,
  };
}

function makePenugasan(id: string, surat_id: string, jumlah_hari: number): Penugasan {
  return {
    id,
    surat_id,
    id_pegawai: peg1.id_pegawai,
    nama_snapshot: peg1.nama_lengkap,
    peran: 'Ketua Tim',
    jumlah_hari,
    urutan: 1,
  };
}

describe('ujiPembayaran domain engine', () => {
  it('computes clean net days with no deductions', () => {
    const s1 = makeSurat({ id: 's1', nomor_surat: '700/001-2026/ITDA.01' });
    const p1 = makePenugasan('p1', 's1', 5);
    const res = evaluateSuratPembayaran({
      surat: s1,
      penugasanSurat: [p1],
      allSurats: [s1],
      allPenugasan: [p1],
      pegawaiById,
      ketidakhadiran: [],
      hariLibur: [],
      ujiPembayaranList: [],
    });

    expect(res.status).toBe('belum_diuji');
    expect(res.totals.hari_bruto).toBe(5);
    expect(res.totals.hari_netto).toBe(5);
    expect(res.personil[0].tanggal_dibayar).toEqual([
      '2026-07-13',
      '2026-07-14',
      '2026-07-15',
      '2026-07-16',
      '2026-07-17',
    ]);
  });

  it('auto-deducts hari_libur ONLY on satuan_hari=kerja, not on kalender', () => {
    const libur: HariLibur[] = [
      { tanggal: '2026-07-15', nama: 'Libur Uji', jenis: 'libur_nasional' },
    ];
    const sKerja = makeSurat({
      id: 's-kerja',
      nomor_surat: '700/002-2026/ITDA.01',
      satuan_hari: 'kerja',
      jumlah_hari: 5,
    });
    const pKerja = makePenugasan('p-k', 's-kerja', 5);
    const resKerja = evaluateSuratPembayaran({
      surat: sKerja,
      penugasanSurat: [pKerja],
      allSurats: [sKerja],
      allPenugasan: [pKerja],
      pegawaiById,
      ketidakhadiran: [],
      hariLibur: libur,
      ujiPembayaranList: [],
    });
    expect(resKerja.totals.potong_libur).toBe(1);
    expect(resKerja.totals.hari_netto).toBe(4);

    const sKal = makeSurat({
      id: 's-kal',
      nomor_surat: '700/003-2026/ITDA.01',
      satuan_hari: 'kalender',
      jumlah_hari: 5,
    });
    const pKal = makePenugasan('p-kal', 's-kal', 5);
    const resKal = evaluateSuratPembayaran({
      surat: sKal,
      penugasanSurat: [pKal],
      allSurats: [sKal],
      allPenugasan: [pKal],
      pegawaiById,
      ketidakhadiran: [],
      hariLibur: libur,
      ujiPembayaranList: [],
    });
    expect(resKal.totals.potong_libur).toBe(0);
    expect(resKal.totals.hari_netto).toBe(5);
  });

  it('deducts cuti and dinas luar kota accurately', () => {
    const s1 = makeSurat({ id: 's1', nomor_surat: '700/004-2026/ITDA.01' });
    const p1 = makePenugasan('p1', 's1', 5);
    const abs: Ketidakhadiran[] = [
      {
        id: 'k1',
        id_pegawai: peg1.id_pegawai,
        kategori: 'cuti',
        jenis: 'Cuti Tahunan',
        tanggal_mulai: '2026-07-14',
        tanggal_selesai: '2026-07-15',
        nomor_referensi: '850/01/2026',
        keterangan: '',
      },
      {
        id: 'k2',
        id_pegawai: peg1.id_pegawai,
        kategori: 'dinas_luar',
        jenis: 'Dinas Luar Kota',
        tanggal_mulai: '2026-07-17',
        tanggal_selesai: '2026-07-17',
        nomor_referensi: '094/01/2026',
        keterangan: 'Samarinda',
      },
    ];
    const res = evaluateSuratPembayaran({
      surat: s1,
      penugasanSurat: [p1],
      allSurats: [s1],
      allPenugasan: [p1],
      pegawaiById,
      ketidakhadiran: abs,
      hariLibur: [],
      ujiPembayaranList: [],
    });

    expect(res.totals.potong_cuti).toBe(2);
    expect(res.totals.potong_dinas_luar).toBe(1);
    expect(res.totals.hari_netto).toBe(2);
    expect(res.personil[0].tanggal_dibayar).toEqual(['2026-07-13', '2026-07-16']);
  });

  it('deduplicates multi-factor deductions on the same date using priority libur > cuti > dinas_luar > overlap_paid', () => {
    const s1 = makeSurat({ id: 's1', nomor_surat: '700/010-2026/ITDA.01' });
    const sPaid = makeSurat({
      id: 's-paid',
      nomor_surat: '700/009-2026/ITDA.01',
      tanggal_mulai: '2026-07-13',
      tanggal_selesai: '2026-07-16',
      jumlah_hari: 4,
    });
    const p1 = makePenugasan('p1', 's1', 5);
    const pPaid = makePenugasan('p-paid', 's-paid', 4);
    const libur: HariLibur[] = [
      { tanggal: '2026-07-13', nama: 'Libur', jenis: 'libur_nasional' },
    ];
    const abs: Ketidakhadiran[] = [
      {
        id: 'k1',
        id_pegawai: peg1.id_pegawai,
        kategori: 'cuti',
        jenis: 'Cuti Sakit',
        tanggal_mulai: '2026-07-13', // kalah dari libur
        tanggal_selesai: '2026-07-14', // menang atas dinas_luar & overlap_paid
        nomor_referensi: '',
        keterangan: '',
      },
      {
        id: 'k2',
        id_pegawai: peg1.id_pegawai,
        kategori: 'dinas_luar',
        jenis: 'Dinas Luar Kota',
        tanggal_mulai: '2026-07-14', // kalah dari cuti
        tanggal_selesai: '2026-07-15', // menang atas overlap_paid
        nomor_referensi: '',
        keterangan: '',
      },
    ];
    const ujiPaid: UjiPembayaranRecord = {
      surat_id: 's-paid',
      nomor_surat: sPaid.nomor_surat,
      status: 'dibayar',
      tanggal_bayar: '2026-07-20',
      catatan: '',
      updated_at: '2026-07-20T08:00:00Z',
      detail: {
        personil: [
          {
            id_pegawai: peg1.id_pegawai,
            nama_snapshot: peg1.nama_lengkap,
            peran: 'Ketua Tim',
            hari_bruto: 4,
            hari_kalender: 4,
            potong_libur: 0,
            potong_tumpang_tindih: 0,
            potong_cuti: 0,
            potong_dinas_luar: 0,
            potong_manual: 0,
            hari_netto: 4,
            terkena_cap: false,
            tanggal_dibayar: ['2026-07-13', '2026-07-14', '2026-07-15', '2026-07-16'],
            overrides: {},
          },
        ],
      },
    };

    const res = evaluateSuratPembayaran({
      surat: s1,
      penugasanSurat: [p1],
      allSurats: [s1, sPaid],
      allPenugasan: [p1, pPaid],
      pegawaiById,
      ketidakhadiran: abs,
      hariLibur: libur,
      ujiPembayaranList: [ujiPaid],
    });

    // 13=libur, 14=cuti, 15=dinas_luar, 16=overlap_paid, 17=paid
    expect(res.totals.potong_libur).toBe(1);
    expect(res.totals.potong_cuti).toBe(1);
    expect(res.totals.potong_dinas_luar).toBe(1);
    expect(res.totals.potong_tumpang_tindih).toBe(1);
    expect(res.totals.hari_netto).toBe(1);
    expect(res.personil[0].tanggal_dibayar).toEqual(['2026-07-17']);
  });

  it('auto-deducts ONLY counterpart paid dates (tanggal_dibayar) and flags unpaid overlap without auto-deducting', () => {
    const s1 = makeSurat({ id: 's1', nomor_surat: '700/020-2026/ITDA.01' });
    const sPaid = makeSurat({
      id: 's-paid',
      nomor_surat: '700/019-2026/ITDA.01',
      tanggal_mulai: '2026-07-13',
      tanggal_selesai: '2026-07-15',
      jumlah_hari: 3,
    });
    const sUnpaid = makeSurat({
      id: 's-unpaid',
      nomor_surat: '700/021-2026/ITDA.01',
      tanggal_mulai: '2026-07-16',
      tanggal_selesai: '2026-07-17',
      jumlah_hari: 2,
    });
    const p1 = makePenugasan('p1', 's1', 5);
    const pPaid = makePenugasan('p2', 's-paid', 3);
    const pUnpaid = makePenugasan('p3', 's-unpaid', 2);

    // s-paid hanya membayar 2026-07-13 dan 2026-07-14 (2026-07-15 dipotong di s-paid)
    const ujiPaid: UjiPembayaranRecord = {
      surat_id: 's-paid',
      nomor_surat: sPaid.nomor_surat,
      status: 'dibayar',
      tanggal_bayar: '2026-07-25',
      catatan: '',
      updated_at: '2026-07-25T08:00:00Z',
      detail: {
        personil: [
          {
            id_pegawai: peg1.id_pegawai,
            nama_snapshot: peg1.nama_lengkap,
            peran: 'Ketua Tim',
            hari_bruto: 3,
            hari_kalender: 3,
            potong_libur: 0,
            potong_tumpang_tindih: 0,
            potong_cuti: 1,
            potong_dinas_luar: 0,
            potong_manual: 0,
            hari_netto: 2,
            terkena_cap: false,
            tanggal_dibayar: ['2026-07-13', '2026-07-14'],
            overrides: {},
          },
        ],
      },
    };
    const ujiDraft: UjiPembayaranRecord = {
      surat_id: 's-unpaid',
      nomor_surat: sUnpaid.nomor_surat,
      status: 'draft',
      tanggal_bayar: '',
      catatan: '',
      updated_at: '2026-07-25T09:00:00Z',
      detail: { personil: [] },
    };

    const res = evaluateSuratPembayaran({
      surat: s1,
      penugasanSurat: [p1],
      allSurats: [s1, sPaid, sUnpaid],
      allPenugasan: [p1, pPaid, pUnpaid],
      pegawaiById,
      ketidakhadiran: [],
      hariLibur: [],
      ujiPembayaranList: [ujiPaid, ujiDraft],
    });

    // Hanya 13 & 14 terpotong otomatis; 15 bebas karena tidak dibayar di s-paid; 16 & 17 flagged unresolved
    expect(res.totals.potong_tumpang_tindih).toBe(2);
    expect(res.totals.unresolved_overlaps).toBe(2);
    expect(res.totals.hari_netto).toBe(3);
    expect(res.personil[0].tanggal_dibayar).toEqual(['2026-07-15', '2026-07-16', '2026-07-17']);
  });

  it('supports Admin pay/deduct overrides and caps hari_netto at hari_bruto', () => {
    const s1 = makeSurat({
      id: 's1',
      nomor_surat: '700/030-2026/ITDA.01',
      tanggal_mulai: '2026-07-13',
      tanggal_selesai: '2026-07-17', // 5 hari aktif
      jumlah_hari: 3, // tertulis hanya 3 hari bruto
    });
    const p1 = makePenugasan('p1', 's1', 3);
    const libur: HariLibur[] = [
      { tanggal: '2026-07-13', nama: 'Libur', jenis: 'libur_nasional' },
    ];

    // Tanpa override: 5 aktif - 1 libur = 4 efektif, dibatasi cap 3
    const capped = evaluateSuratPembayaran({
      surat: s1,
      penugasanSurat: [p1],
      allSurats: [s1],
      allPenugasan: [p1],
      pegawaiById,
      ketidakhadiran: [],
      hariLibur: libur,
      ujiPembayaranList: [],
    });
    expect(capped.personil[0].hari_efektif_kalender).toBe(4);
    expect(capped.personil[0].hari_netto).toBe(3);
    expect(capped.personil[0].terkena_cap).toBe(true);
    expect(capped.personil[0].tanggal_dibayar).toHaveLength(3);

    // Override: bayar 2026-07-13 walau libur, potong manual 2026-07-16 & 2026-07-17
    const overridden = evaluateSuratPembayaran({
      surat: s1,
      penugasanSurat: [p1],
      allSurats: [s1],
      allPenugasan: [p1],
      pegawaiById,
      ketidakhadiran: [],
      hariLibur: libur,
      ujiPembayaranList: [],
      overridesByPegawai: {
        [peg1.id_pegawai]: {
          '2026-07-13': 'pay',
          '2026-07-16': 'deduct',
          '2026-07-17': 'deduct',
        },
      },
      catatanByPegawai: { [peg1.id_pegawai]: 'Disesuaikan' },
    });
    expect(overridden.totals.potong_libur).toBe(0);
    expect(overridden.totals.potong_manual).toBe(2);
    expect(overridden.personil[0].hari_netto).toBe(3);
    expect(overridden.personil[0].terkena_cap).toBe(false);
    expect(overridden.personil[0].tanggal_dibayar).toEqual([
      '2026-07-13',
      '2026-07-14',
      '2026-07-15',
    ]);

    const detail = toUjiPembayaranDetail(overridden);
    expect(detail.personil[0].catatan_personil).toBe('Disesuaikan');
    expect(detail.personil[0].tanggal_dibayar).toHaveLength(3);
  });
});
