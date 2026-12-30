import { describe, expect, it } from 'vitest';
import file4 from '../__fixtures__/file4.json';
import file4_1 from '../__fixtures__/file4_1.json';
import file6 from '../__fixtures__/file6.json';
import file7 from '../__fixtures__/file7.json';
import file8 from '../__fixtures__/file8.json';
import file9 from '../__fixtures__/file9.json';
import { parseSuratItems } from '../parseSuratItems';
import type { PdfTextItem } from '../types';

describe('parseSuratItems — All 6 Lampiran B fixtures', () => {
  it('parses file 4 (700/051-2026/ITDA.01, 12 hari kerja, 13 personil)', () => {
    const res = parseSuratItems(file4 as PdfTextItem[]);
    expect(res.rawTextEmpty).toBe(false);
    expect(res.nomor_surat).toBe('700/051-2026/ITDA.01');
    expect(res.tahun).toBe(2026);
    expect(res.tanggal_terbit).toBe('2026-03-16');
    expect(res.tanggal_mulai).toBe('2026-03-16');
    expect(res.tanggal_selesai).toBe('2026-03-31');
    expect(res.satuan_hari).toBe('kerja');
    expect(res.jumlah_hari).toBe(12);
    expect(res.personil).toHaveLength(13);
    expect(res.personil[0].id_pegawai).toBe('196810291990032005');
    expect(res.personil[0].peran).toBe('Penanggung Jawab');
    expect(res.personil[4].id_pegawai).toBe('200004182022011003');
    // Penandatangan (NIP.) tidak terduplikasi menjadi baris ke-14
    expect(res.personil.filter((p) => p.id_pegawai === '196810291990032005')).toHaveLength(1);
    expect(res.peringatan.filter((w) => w.level === 'warning' || w.level === 'error')).toHaveLength(0);
  });

  it('parses file 4.1 (revisi, SCRAMBLED stream order & broken labels, 16 hari kalender, 13 personil)', () => {
    const res = parseSuratItems(file4_1 as PdfTextItem[]);
    expect(res.nomor_surat).toBe('700/051-2026/ITDA.01');
    expect(res.tahun).toBe(2026);
    expect(res.tanggal_terbit).toBe('2026-03-16');
    expect(res.tanggal_mulai).toBe('2026-03-16');
    expect(res.tanggal_selesai).toBe('2026-03-31');
    expect(res.satuan_hari).toBe('kalender');
    expect(res.jumlah_hari).toBe(16);
    expect(res.personil).toHaveLength(13);
    expect(res.perihal).toContain('Reviu Laporan Keuangan Pemerintah Daerah (LKPD)');
    // Label acak di kolom kiri tidak boleh masuk perihal
    expect(res.perihal).not.toMatch(/k\s*U\s*n/i);
    expect(res.personil[0].peran).toBe('Penanggung Jawab');
    expect(res.personil[0].jumlah_hari).toBe(16);
    expect(res.personil[3].peran).toBe('Ketua Tim');
    expect(res.personil[12].id_pegawai).toBe('199809012022012014');
    expect(res.personil.filter((p) => p.id_pegawai === '196810291990032005')).toHaveLength(1);
    expect(res.peringatan.filter((w) => w.level === 'warning' || w.level === 'error')).toHaveLength(0);
  });

  it('parses file 6 (700/077-2026/ITDA.01, 12 hari kerja, 9 personil)', () => {
    const res = parseSuratItems(file6 as PdfTextItem[]);
    expect(res.nomor_surat).toBe('700/077-2026/ITDA.01');
    expect(res.tanggal_mulai).toBe('2026-05-11');
    expect(res.tanggal_selesai).toBe('2026-05-26');
    expect(res.satuan_hari).toBe('kerja');
    expect(res.jumlah_hari).toBe(12);
    expect(res.personil).toHaveLength(9);
    expect(res.peringatan.filter((w) => w.level === 'warning' || w.level === 'error')).toHaveLength(0);
  });

  it('parses file 7 matching Lampiran A exactly (multi-line numbered perihal, 7 personil)', () => {
    const res = parseSuratItems(file7 as PdfTextItem[]);
    expect(res.nomor_surat).toBe('700/106-2026/ITDA.01');
    expect(res.tahun).toBe(2026);
    expect(res.tanggal_terbit).toBe('2026-07-09');
    expect(res.perihal).toBe(
      'Monitoring dan Evaluasi Penerapan Manajemen Risiko Tahun 2026 pada:\n' +
        '1. Sekretariat DPRD\n' +
        '2. Badan Kepegawaian dan Pengembangan Sumber Daya Manusia\n' +
        '3. Dinas Perpustakaan dan Kearsipan\n' +
        '4. Dinas Ketahanan Pangan, Perikanan, dan Pertanian\n' +
        '5. Dinas Pemadam Kebakaran dan Penyelamatan'
    );
    expect(res.tanggal_mulai).toBe('2026-07-13');
    expect(res.tanggal_selesai).toBe('2026-07-24');
    expect(res.satuan_hari).toBe('kerja');
    expect(res.jumlah_hari).toBe(10);
    expect(res.personil).toHaveLength(7);
    expect(res.personil[0]).toMatchObject({
      urutan: 1,
      id_pegawai: '196810291990032005',
      jenis_id: 'NIP',
      nama_snapshot: 'Enik Ruswati , S.E., M.M., Ak., CA, CRA, CGCAE, CFrA, CGRE',
      peran: 'Penanggung Jawab',
      jumlah_hari: 10,
    });
    expect(res.personil[1]).toMatchObject({
      urutan: 2,
      id_pegawai: '197312231993011001',
      jenis_id: 'NIP',
      nama_snapshot: 'Drs. Eka Dedy Anshariddin, M.Si.',
      peran: 'Wakil Penanggung Jawab',
      jumlah_hari: 10,
    });
    expect(res.personil[6]).toMatchObject({
      urutan: 7,
      id_pegawai: '200004182022011003',
      jenis_id: 'NIP',
      nama_snapshot: 'Fery Hakim Burhanuddin, A.Md.Ak.',
      peran: 'Anggota',
      jumlah_hari: 10,
    });
    expect(res.peringatan).toHaveLength(0);
  });

  it('parses file 8 (spaces in nomor normalized, terbit > mulai emits info warning)', () => {
    const res = parseSuratItems(file8 as PdfTextItem[]);
    expect(res.nomor_surat).toBe('700/135-2026/ITDA.01');
    expect(res.tanggal_terbit).toBe('2026-08-31');
    expect(res.tanggal_mulai).toBe('2026-08-26');
    expect(res.tanggal_selesai).toBe('2026-09-29');
    expect(res.satuan_hari).toBe('kerja');
    expect(res.jumlah_hari).toBe(25);
    expect(res.personil).toHaveLength(6);
    expect(res.peringatan.some((w) => w.code === 'TERBIT_AFTER_MULAI' && w.level === 'info')).toBe(true);
    expect(res.peringatan.filter((w) => w.level === 'warning' || w.level === 'error')).toHaveLength(0);
  });

  it('parses file 9 (19 personil, 8 hari kerja)', () => {
    const res = parseSuratItems(file9 as PdfTextItem[]);
    expect(res.nomor_surat).toBe('700/160-2026/ITDA.01');
    expect(res.tanggal_mulai).toBe('2026-10-05');
    expect(res.tanggal_selesai).toBe('2026-10-14');
    expect(res.satuan_hari).toBe('kerja');
    expect(res.jumlah_hari).toBe(8);
    expect(res.personil).toHaveLength(19);
    expect(res.peringatan.filter((w) => w.level === 'warning' || w.level === 'error')).toHaveLength(0);
  });
});

describe('parseSuratItems — edge cases', () => {
  it('handles scanned/empty PDF gracefully', () => {
    const res = parseSuratItems([]);
    expect(res.rawTextEmpty).toBe(true);
    expect(res.peringatan[0].code).toBe('EMPTY_PDF_TEXT');
  });

  it('flags personil without NIP for manual NIK entry and detects jumlah_hari mismatch', () => {
    const items: PdfTextItem[] = [
      { str: 'No Surat:700/999-2026/ITDA.01 Tahun:2026', x: 180, y: 720, width: 220 },
      { str: 'No', x: 52, y: 680, width: 14 },
      { str: 'Nama', x: 86, y: 680, width: 30 },
      { str: 'Jabatan', x: 365, y: 680, width: 36 },
      { str: 'Jumlah hari', x: 486, y: 680, width: 52 },
      { str: '1.', x: 52, y: 655, width: 8 },
      { str: 'Tenaga Ahli Eksternal', x: 86, y: 655, width: 120 },
      { str: 'Anggota', x: 365, y: 655, width: 40 },
      { str: '7 hari', x: 486, y: 655, width: 28 },
      { str: 'Untuk Melaksanakan:', x: 52, y: 615, width: 95 },
      { str: 'Uji tanpa NIP', x: 165, y: 615, width: 80 },
      { str: 'Waktu:', x: 52, y: 585, width: 35 },
      { str: '7 hari kerja pada tanggal 13 Juli 2026 - 24 Juli 2026', x: 165, y: 585, width: 240 },
      { str: 'Pada Tanggal : 10 Juli 2026', x: 340, y: 540, width: 140 },
      { str: 'INSPEKTUR', x: 340, y: 515, width: 60 },
      { str: 'Pejabat Penandatangan', x: 340, y: 470, width: 120 },
      { str: 'NIP.197001011995031009', x: 340, y: 456, width: 130 },
    ];
    const res = parseSuratItems(items);
    expect(res.personil).toHaveLength(1);
    expect(res.personil[0].needsManualNik).toBe(true);
    expect(res.personil[0].id_pegawai).toBe('');
    expect(res.peringatan.some((w) => w.code === 'MISSING_NIP_MANUAL_NIK')).toBe(true);
    expect(res.peringatan.some((w) => w.code === 'JUMLAH_HARI_MISMATCH')).toBe(true);
  });
});

describe('parseSuratItems — real FPDF/Adobe layouts, multi-page, flexible Waktu & OCR', () => {
  it('handles centered Nama header (x=159.19) with data at x=59.53, wrapped 3-line Perihal, spaces in nomor, and touching long name', () => {
    const items: PdfTextItem[] = [
      { str: 'SURAT TUGAS', x: 236.25, y: 677.81, width: 120 },
      { str: 'No Surat:700/170 - 2026/ITDA.01', x: 31.19, y: 644.48, width: 155 },
      { str: 'Tahun:2026', x: 476.71, y: 644.48, width: 55 },
      { str: 'No', x: 37.19, y: 599.73, width: 12 },
      { str: 'Nama', x: 159.19, y: 599.73, width: 24 },
      { str: 'Jabatan', x: 286.3, y: 599.73, width: 32 },
      { str: 'Jumlah hari', x: 473.61, y: 599.73, width: 48 },
      // Row 1: long name ending right at x=286.25 next to Jabatan at x=286.30
      { str: '1.', x: 39.19, y: 584.39, width: 8 },
      { str: 'Nama Panjang Sekali, S.E., M.M., Ak., CA, CRA, CGCAE, CFrA, CGRE', x: 59.53, y: 584.39, width: 226.72 },
      { str: 'NIP, 197001011990032001', x: 59.53, y: 575.63, width: 92 },
      { str: 'Penanggung Jawab', x: 286.3, y: 584.39, width: 72 },
      { str: '22 hari', x: 483.84, y: 584.39, width: 26 },
      // Rows 2..7
      ...Array.from({ length: 6 }, (_, i) => {
        const y = 564.55 - i * 19.84;
        const role =
          i === 0 ? 'Wakil Penanggung Jawab' : i === 1 ? 'Pengendali Teknis' : i === 2 ? 'Ketua Tim' : 'Anggota';
        return [
          { str: `${i + 2}.`, x: 39.19, y, width: 8 },
          { str: `Pegawai Contoh ${i + 2}, S.E.`, x: 59.53, y, width: 95 },
          { str: `NIP, 1980010${i}200501100${i + 2}`, x: 59.53, y: y - 8.76, width: 92 },
          { str: role, x: 286.3, y, width: 65 },
          { str: '22 hari', x: 483.84, y, width: 26 },
        ];
      }).flat(),
      { str: 'Untuk Melaksanakan:', x: 31.19, y: 439.57, width: 76 },
      { str: 'Pendampingan Pemeriksaan Kinerja Terinci atas Upaya RSUD dalam Mewujudkan Tata Kelola Rumah', x: 144.57, y: 442.4, width: 380 },
      { str: 'Sakit yang Efektif Untuk Mendukung Optimalisasi Pelayanan Kesehatan Tahun 2025 dan Semester I 2026 pada', x: 144.57, y: 433.9, width: 390 },
      { str: 'RSUD Contoh dan Instansi Terkait Lainnya di Kota Bontang', x: 144.57, y: 425.4, width: 240 },
      { str: 'Waktu                      :', x: 31.19, y: 401.3, width: 100 },
      { str: '22 hari kerja pada tanggal 21 Oktober 2026-19 November 2026', x: 144.57, y: 401.3, width: 230 },
      { str: 'Dikeluarkan Di : Bontang', x: 314.65, y: 365.87, width: 95 },
      { str: 'Pada Tanggal : 21 Oktober 2026', x: 314.65, y: 351.7, width: 120 },
      { str: 'INSPEKTUR', x: 314.65, y: 337.52, width: 52 },
      { str: 'Nama Panjang Sekali, S.E., M.M., Ak., CA, CRA, CGCAE, CFrA, CGRE', x: 314.65, y: 245.4, width: 233 },
      { str: 'NIP.197001011990032001', x: 314.65, y: 231.52, width: 92 },
    ];
    const res = parseSuratItems(items);
    expect(res.nomor_surat).toBe('700/170-2026/ITDA.01');
    expect(res.tanggal_terbit).toBe('2026-10-21');
    expect(res.tanggal_mulai).toBe('2026-10-21');
    expect(res.tanggal_selesai).toBe('2026-11-19');
    expect(res.satuan_hari).toBe('kerja');
    expect(res.jumlah_hari).toBe(22);
    expect(res.perihal).toBe(
      'Pendampingan Pemeriksaan Kinerja Terinci atas Upaya RSUD dalam Mewujudkan Tata Kelola Rumah Sakit yang Efektif Untuk Mendukung Optimalisasi Pelayanan Kesehatan Tahun 2025 dan Semester I 2026 pada RSUD Contoh dan Instansi Terkait Lainnya di Kota Bontang'
    );
    expect(res.personil).toHaveLength(7);
    expect(res.personil[0].peran).toBe('Penanggung Jawab');
    expect(res.personil[0].id_pegawai).toBe('197001011990032001');
    expect(res.peringatan).toHaveLength(0);
  });

  it('handles dense 19-personil layout with merged TJ items and ultra-tight Perihal/Waktu spacing', () => {
    const buildDense = (merged: boolean): PdfTextItem[] => {
      const rows: PdfTextItem[] = [];
      for (let i = 0; i < 19; i += 1) {
        const y = 584.39 - i * 19.84;
        const urutan = i + 1;
        const nama = `Personil Uji ${urutan}, A.Md.Ak.`;
        const nip = `199001${String(urutan).padStart(2, '0')}20220110${String(urutan).padStart(2, '0')}`;
        const role =
          i === 0 ? 'Penanggung Jawab' : i === 1 ? 'Wakil Penanggung Jawab' : i === 2 ? 'Pengendali Teknis' : i === 3 ? 'Ketua Tim' : 'Anggota';
        if (merged) {
          rows.push({ str: `${urutan}. ${nama}`, x: 39.19, y, width: 120 });
        } else {
          rows.push({ str: `${urutan}.`, x: 39.19, y, width: 10 });
          rows.push({ str: nama, x: 59.53, y, width: 100 });
        }
        rows.push({ str: `NIP, ${nip}`, x: 59.53, y: y - 8.75, width: 92 });
        rows.push({ str: role, x: 286.3, y, width: 65 });
        rows.push({ str: '8 hari', x: 486.06, y, width: 24 });
      }
      const waktuItems: PdfTextItem[] = merged
        ? [{ str: 'Waktu                      : 8 hari kerja pada tanggal 5 Oktober 2026-14 Oktober 2026', x: 31.19, y: 197.21, width: 340 }]
        : [
            { str: 'Waktu                      :', x: 31.19, y: 197.21, width: 112 },
            { str: '8 hari kerja pada tanggal 5 Oktober 2026-14 Oktober 2026', x: 182.75, y: 197.21, width: 224 },
          ];
      return [
        { str: 'No Surat:700/160-2026/ITDA.01', x: 31.19, y: 644.48, width: 145 },
        { str: 'Tahun:2026', x: 476.71, y: 644.48, width: 55 },
        { str: 'No', x: 37.19, y: 599.73, width: 12 },
        { str: 'Nama', x: 159.19, y: 599.73, width: 24 },
        { str: 'Jabatan', x: 286.3, y: 599.73, width: 32 },
        { str: 'Jumlah hari', x: 473.61, y: 599.73, width: 48 },
        ...rows,
        { str: 'Untuk Melaksanakan:', x: 31.19, y: 201.46, width: 76 },
        { str: 'Reviu Rencana Kegiatan dan Anggaran (RKA) Tahun Anggaran 2027', x: 144.57, y: 204.29, width: 260 },
        ...waktuItems,
        { str: 'Dikeluarkan Di : Bontang', x: 314.65, y: 161.77, width: 95 },
        { str: 'Pada Tanggal : 30 September 2026', x: 314.65, y: 147.6, width: 125 },
        { str: 'INSPEKTUR', x: 314.65, y: 133.43, width: 50 },
        { str: 'NIP.199001012022011001', x: 314.65, y: 43.75, width: 92 },
      ];
    };

    for (const merged of [false, true]) {
      const res = parseSuratItems(buildDense(merged));
      expect(res.nomor_surat).toBe('700/160-2026/ITDA.01');
      expect(res.tanggal_terbit).toBe('2026-09-30');
      expect(res.tanggal_mulai).toBe('2026-10-05');
      expect(res.tanggal_selesai).toBe('2026-10-14');
      expect(res.jumlah_hari).toBe(8);
      expect(res.perihal).toBe('Reviu Rencana Kegiatan dan Anggaran (RKA) Tahun Anggaran 2027');
      expect(res.personil).toHaveLength(19);
      expect(res.peringatan).toHaveLength(0);
    }
  });

  it('supports flexible Waktu date formats (1-day, same-month, same-year s.d., omitted satuan s/d)', () => {
    const makeDoc = (waktuStr: string): PdfTextItem[] => [
      { str: 'No Surat:700/200-2026/ITDA.01 Tahun:2026', x: 32, y: 650, width: 210 },
      { str: 'No', x: 37, y: 600, width: 12 },
      { str: 'Nama', x: 159, y: 600, width: 24 },
      { str: 'Jabatan', x: 286, y: 600, width: 32 },
      { str: 'Jumlah hari', x: 474, y: 600, width: 48 },
      { str: '1.', x: 39, y: 584, width: 8 },
      { str: 'Contoh Satu, S.E.', x: 60, y: 584, width: 80 },
      { str: 'NIP, 198501012010011001', x: 60, y: 575, width: 92 },
      { str: 'Ketua Tim', x: 286, y: 584, width: 45 },
      { str: '1 hari', x: 484, y: 584, width: 24 },
      { str: 'Untuk Melaksanakan:', x: 31, y: 530, width: 76 },
      { str: 'Evaluasi Uji', x: 145, y: 530, width: 60 },
      { str: 'Waktu :', x: 31, y: 505, width: 40 },
      { str: waktuStr, x: 145, y: 505, width: 200 },
      { str: 'Pada Tanggal : 1 Maret 2026', x: 315, y: 460, width: 120 },
    ];

    const r1 = parseSuratItems(makeDoc('1 hari kerja pada tanggal 15 Maret 2026'));
    expect(r1.tanggal_mulai).toBe('2026-03-15');
    expect(r1.tanggal_selesai).toBe('2026-03-15');
    expect(r1.jumlah_hari).toBe(1);
    expect(r1.satuan_hari).toBe('kerja');

    const r2 = parseSuratItems(makeDoc('5 hari kerja pada tanggal 16 - 20 Maret 2026'));
    expect(r2.tanggal_mulai).toBe('2026-03-16');
    expect(r2.tanggal_selesai).toBe('2026-03-20');
    expect(r2.jumlah_hari).toBe(5);

    const r3 = parseSuratItems(makeDoc('10 hari kerja pada tanggal 25 Maret s.d. 7 April 2026'));
    expect(r3.tanggal_mulai).toBe('2026-03-25');
    expect(r3.tanggal_selesai).toBe('2026-04-07');
    expect(r3.jumlah_hari).toBe(10);

    const r4 = parseSuratItems(makeDoc('3 hari pada tanggal 2 s/d 4 Juni 2026'));
    expect(r4.tanggal_mulai).toBe('2026-06-02');
    expect(r4.tanggal_selesai).toBe('2026-06-04');
    expect(r4.jumlah_hari).toBe(3);
    expect(r4.satuan_hari).toBe('kerja');
  });

  it('parses multi-page documents without leaking page-1 footers or page-2 repeated headers', () => {
    const items: PdfTextItem[] = [
      // Page 1
      { str: 'No Surat:700/250-2026/ITDA.01', x: 31, y: 650, width: 145, page: 1 },
      { str: 'Tahun:2026', x: 477, y: 650, width: 55, page: 1 },
      { str: 'No', x: 37, y: 600, width: 12, page: 1 },
      { str: 'Nama', x: 159, y: 600, width: 24, page: 1 },
      { str: 'Jabatan', x: 286, y: 600, width: 32, page: 1 },
      { str: 'Jumlah hari', x: 474, y: 600, width: 48, page: 1 },
      { str: '1.', x: 39, y: 580, width: 8, page: 1 },
      { str: 'Pegawai Halaman Satu, S.E.', x: 60, y: 580, width: 120, page: 1 },
      { str: 'NIP, 197501012000011001', x: 60, y: 571, width: 92, page: 1 },
      { str: 'Ketua Tim', x: 286, y: 580, width: 45, page: 1 },
      { str: '5 hari', x: 484, y: 580, width: 24, page: 1 },
      { str: 'Pemeriksa Inspektorat DILARANG menerima gratifikasi', x: 140, y: 540, width: 260, page: 1 },
      // Page 2 with repeated table header
      { str: 'No', x: 37, y: 740, width: 12, page: 2 },
      { str: 'Nama', x: 159, y: 740, width: 24, page: 2 },
      { str: 'Jabatan', x: 286, y: 740, width: 32, page: 2 },
      { str: 'Jumlah hari', x: 474, y: 740, width: 48, page: 2 },
      { str: '2.', x: 39, y: 718, width: 8, page: 2 },
      { str: 'Pegawai Halaman Dua, S.Ak.', x: 60, y: 718, width: 120, page: 2 },
      { str: 'NIP, 199502022020012002', x: 60, y: 709, width: 92, page: 2 },
      { str: 'Anggota', x: 286, y: 718, width: 35, page: 2 },
      { str: '5 hari', x: 484, y: 718, width: 24, page: 2 },
      { str: 'Untuk Melaksanakan:', x: 31, y: 670, width: 76, page: 2 },
      { str: 'Pemeriksaan Multi Halaman', x: 145, y: 670, width: 130, page: 2 },
      { str: 'Waktu :', x: 31, y: 645, width: 40, page: 2 },
      { str: '5 hari kerja pada tanggal 16 Maret 2026 - 20 Maret 2026', x: 145, y: 645, width: 220, page: 2 },
      { str: 'Pada Tanggal : 12 Maret 2026', x: 315, y: 600, width: 120, page: 2 },
      { str: 'INSPEKTUR', x: 315, y: 580, width: 50, page: 2 },
      { str: 'NIP.196810291990032005', x: 315, y: 520, width: 92, page: 2 },
    ];
    const res = parseSuratItems(items);
    expect(res.personil).toHaveLength(2);
    expect(res.personil[0].nama_snapshot).toBe('Pegawai Halaman Satu, S.E.');
    expect(res.personil[1].nama_snapshot).toBe('Pegawai Halaman Dua, S.Ak.');
    expect(res.perihal).toBe('Pemeriksaan Multi Halaman');
    expect(res.tanggal_terbit).toBe('2026-03-12');
    expect(res.peringatan).toHaveLength(0);
  });

  it('recovers jittered Y, NIP punctuation variations, missing row dots, and fused role in OCR mode', () => {
    const items: PdfTextItem[] = [
      { str: 'No Surat:700/300-2026/ITDA.01 Tahun:2026', x: 31, y: 650, width: 200 },
      { str: 'No', x: 37, y: 600, width: 12 },
      { str: 'Nama', x: 159, y: 602, width: 24 },
      { str: 'Jabatan', x: 286, y: 598, width: 32 },
      { str: 'Jumlah hari', x: 474, y: 601, width: 48 },
      // Row 1: missing dot after "1", jittered Y (±4.5pt), fused role suffix, NIP with colon & OCR 'O'
      { str: '1', x: 39, y: 584, width: 6 },
      { str: 'Nama Panjang, S.E., M.M., CGREPenanggung Jawab', x: 60, y: 580, width: 295 },
      { str: '8 hari', x: 484, y: 584.5, width: 24 },
      { str: 'NIP: 197OO1011990032001', x: 60, y: 571, width: 95 },
      // Row 2: NIP with dot inside table
      { str: '2', x: 39, y: 550, width: 6 },
      { str: 'Anggota Uji, S.Ak.', x: 60, y: 554, width: 80 },
      { str: 'Anggota', x: 286, y: 550.5, width: 35 },
      { str: '8 hari', x: 484, y: 552, width: 24 },
      { str: 'NIP. 199505052022011002', x: 60, y: 541, width: 95 },
      { str: 'Untuk Melaksanakan:', x: 31, y: 500, width: 76 },
      { str: 'Uji Ekstraksi OCR', x: 145, y: 502, width: 90 },
      { str: 'Waktu :', x: 31, y: 475, width: 40 },
      { str: '8 hari kerja pada tanggal 5 Oktober 2026 - 14 Oktober 2026', x: 145, y: 473, width: 230 },
      { str: 'Pada Tanggal : 30 September 2026', x: 315, y: 430, width: 120 },
    ];
    const res = parseSuratItems(items, { yTolerance: 5.5, isOcr: true });
    expect(res.personil).toHaveLength(2);
    expect(res.personil[0].id_pegawai).toBe('197001011990032001');
    expect(res.personil[0].nama_snapshot).toBe('Nama Panjang, S.E., M.M., CGRE');
    expect(res.personil[0].peran).toBe('Penanggung Jawab');
    expect(res.personil[1].id_pegawai).toBe('199505052022011002');
    expect(res.personil[1].peran).toBe('Anggota');
    expect(res.perihal).toBe('Uji Ekstraksi OCR');
    expect(res.tanggal_mulai).toBe('2026-10-05');
    expect(res.tanggal_selesai).toBe('2026-10-14');
    expect(res.peringatan).toHaveLength(0);
  });
});

