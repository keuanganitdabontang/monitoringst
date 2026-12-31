import { describe, expect, it } from 'vitest';
import type {
  HariLibur,
  Ketidakhadiran,
  Pegawai,
  Penugasan,
  SuratTugas,
  UjiPembayaranRecord,
} from '../../types/models';
import { buildGanttXlsxBytes } from '../../utils/xlsxWriter';
import {
  evaluateSuratPembayaran,
  GANTT_COLORS,
  groupDatesByMonth,
  toUjiPembayaranDetail,
} from '../ujiPembayaran';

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

  it('classifies full calendar Gantt colors for kerja ST including weekend pay override', () => {
    const sKerja = makeSurat({
      id: 's-gantt-kerja',
      nomor_surat: '700/040-2026/ITDA.01',
      tanggal_mulai: '2026-07-13', // Senin
      tanggal_selesai: '2026-07-19', // Minggu (7 kalender, 5 kerja)
      satuan_hari: 'kerja',
      jumlah_hari: 6, // beri ruang 1 hari override Sabtu agar tidak terkena cap
    });
    const p1 = makePenugasan('p-gk', 's-gantt-kerja', 6);
    const libur: HariLibur[] = [
      { tanggal: '2026-07-15', nama: 'Libur Tengah Pekan', jenis: 'libur_nasional' },
    ];
    const abs: Ketidakhadiran[] = [
      {
        id: 'k-cuti',
        id_pegawai: peg1.id_pegawai,
        kategori: 'cuti',
        jenis: 'Cuti Tahunan',
        tanggal_mulai: '2026-07-16', // Kamis -> tidak_hadir
        tanggal_selesai: '2026-07-19', // Minggu -> weekend tetap diabaikan
        nomor_referensi: '',
        keterangan: '',
      },
    ];

    const res = evaluateSuratPembayaran({
      surat: sKerja,
      penugasanSurat: [p1],
      allSurats: [sKerja],
      allPenugasan: [p1],
      pegawaiById,
      ketidakhadiran: abs,
      hariLibur: libur,
      ujiPembayaranList: [],
      overridesByPegawai: {
        [peg1.id_pegawai]: {
          '2026-07-18': 'pay', // Sabtu di-override bayar -> holiday_uh
        },
      },
    });

    expect(res.calendarDates).toHaveLength(7);
    expect(res.personil[0].hari_kalender).toBe(5);
    const byDate = new Map(res.personil[0].days.map((d) => [d.tanggal, d]));
    expect(byDate.get('2026-07-13')?.ganttColor).toBe('normal_uh');
    expect(byDate.get('2026-07-15')?.ganttColor).toBe('kosong');
    expect(byDate.get('2026-07-15')?.isRedDate).toBe(true);
    expect(byDate.get('2026-07-16')?.ganttColor).toBe('tidak_hadir');
    expect(byDate.get('2026-07-18')?.isRedDate).toBe(true);
    expect(byDate.get('2026-07-18')?.ganttColor).toBe('holiday_uh');
    expect(byDate.get('2026-07-19')?.isRedDate).toBe(true);
    expect(byDate.get('2026-07-19')?.ganttColor).toBe('kosong');
    expect(byDate.get('2026-07-19')?.factors.some((f) => f.kind === 'cuti')).toBe(false);
    expect(res.totals.hari_netto).toBe(3); // 13, 14, 18
  });

  it('classifies kalender ST colors automatically, groups cross-month dates, and builds valid Gantt XLSX bytes', () => {
    const sKal = makeSurat({
      id: 's-gantt-kal',
      nomor_surat: '700/041-2026/ITDA.01',
      tanggal_mulai: '2026-12-23', // Rabu
      tanggal_selesai: '2026-12-27', // Minggu (5 hari kalender)
      satuan_hari: 'kalender',
      jumlah_hari: 5,
    });
    const sPaid = makeSurat({
      id: 's-gantt-paid',
      nomor_surat: '700/039-2026/ITDA.01',
      tanggal_mulai: '2026-12-26', // Sabtu
      tanggal_selesai: '2026-12-26',
      satuan_hari: 'kalender',
      jumlah_hari: 1,
    });
    const pKal = makePenugasan('p-kal', 's-gantt-kal', 5);
    const pPaid = makePenugasan('p-paid', 's-gantt-paid', 1);
    const libur: HariLibur[] = [
      { tanggal: '2026-12-24', nama: 'Cuti Bersama Natal', jenis: 'cuti_bersama' },
      { tanggal: '2026-12-25', nama: 'Hari Raya Natal', jenis: 'libur_nasional' },
    ];
    const abs: Ketidakhadiran[] = [
      {
        id: 'k-dl',
        id_pegawai: peg1.id_pegawai,
        kategori: 'dinas_luar',
        jenis: 'Dinas Luar Kota',
        tanggal_mulai: '2026-12-24',
        tanggal_selesai: '2026-12-24',
        nomor_referensi: '',
        keterangan: 'Samarinda',
      },
    ];
    const ujiPaid: UjiPembayaranRecord = {
      surat_id: 's-gantt-paid',
      nomor_surat: sPaid.nomor_surat,
      status: 'dibayar',
      tanggal_bayar: '2026-12-28',
      catatan: '',
      updated_at: '2026-12-28T08:00:00Z',
      detail: {
        personil: [
          {
            id_pegawai: peg1.id_pegawai,
            nama_snapshot: peg1.nama_lengkap,
            peran: 'Ketua Tim',
            hari_bruto: 1,
            hari_kalender: 1,
            potong_libur: 0,
            potong_tumpang_tindih: 0,
            potong_cuti: 0,
            potong_dinas_luar: 0,
            potong_manual: 0,
            hari_netto: 1,
            terkena_cap: false,
            tanggal_dibayar: ['2026-12-26'],
            overrides: {},
          },
        ],
      },
    };

    const res = evaluateSuratPembayaran({
      surat: sKal,
      penugasanSurat: [pKal],
      allSurats: [sKal, sPaid],
      allPenugasan: [pKal, pPaid],
      pegawaiById,
      ketidakhadiran: abs,
      hariLibur: libur,
      ujiPembayaranList: [ujiPaid],
    });

    const byDate = new Map(res.personil[0].days.map((d) => [d.tanggal, d]));
    expect(byDate.get('2026-12-23')?.ganttColor).toBe('normal_uh');
    expect(byDate.get('2026-12-24')?.ganttColor).toBe('tidak_hadir');
    expect(byDate.get('2026-12-25')?.ganttColor).toBe('holiday_uh');
    expect(byDate.get('2026-12-26')?.ganttColor).toBe('double_penugasan');
    expect(byDate.get('2026-12-27')?.ganttColor).toBe('holiday_uh');
    expect(res.totals.hari_netto).toBe(3);

    const groups = groupDatesByMonth(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(groups).toEqual([
      { key: '2026-12', monthLabel: 'DESEMBER', count: 2 },
      { key: '2027-01', monthLabel: 'JANUARI', count: 2 },
    ]);

    const xlsxBytes = buildGanttXlsxBytes(res, { tanggalBayar: '2026-12-29', catatan: 'SPM 99' });
    expect(xlsxBytes[0]).toBe(0x50); // P
    expect(xlsxBytes[1]).toBe(0x4b); // K
    expect(xlsxBytes[2]).toBe(0x03);
    expect(xlsxBytes[3]).toBe(0x04);
    const asText = new TextDecoder().decode(xlsxBytes);
    expect(asText).toContain('xl/styles.xml');
    expect(asText).toContain(GANTT_COLORS.normal_uh.argb);
    expect(asText).toContain(GANTT_COLORS.tidak_hadir.argb);
    expect(asText).toContain(GANTT_COLORS.double_penugasan.argb);
    expect(asText).toContain(GANTT_COLORS.holiday_uh.argb);
    expect(asText).toContain('Tidak Hadir Kantor (Cuti / Dinas Luar)');
    expect(asText).toContain('Double Penugasan');
    expect(asText).toContain('DESEMBER');
  });
});
