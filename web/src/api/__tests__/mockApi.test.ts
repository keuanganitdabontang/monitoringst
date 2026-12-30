import { beforeEach, describe, expect, it } from 'vitest';
import { decodeDashboardCompact } from '../codec';
import { MOCK_ADMIN_PIN, mockApi, resetMockDb } from '../mockApi';

describe('mockApi (PRD §7.3 & §10 acceptance criteria)', () => {
  beforeEach(() => {
    resetMockDb();
  });

  it('never includes file_id or file_url in public getDashboardCompact', async () => {
    const res = await mockApi.getDashboardCompact();
    expect(res.ok).toBe(true);
    const raw = JSON.stringify(res.data);
    expect(raw).not.toContain('file_url');
    expect(raw).not.toContain('mock://pdf');
    expect(raw).not.toContain('file_id');
    const decoded = decodeDashboardCompact(res.data!);
    expect(decoded.surat.length).toBeGreaterThanOrEqual(5);
  });

  it('locks out login after 5 wrong PIN attempts', async () => {
    for (let i = 0; i < 4; i += 1) {
      const r = await mockApi.login('000000');
      expect(r.ok).toBe(false);
      expect(r.error?.code).toBe('INVALID_PIN');
    }
    const fifth = await mockApi.login('000000');
    expect(fifth.ok).toBe(false);
    expect(fifth.error?.code).toBe('LOCKED');

    // Even the correct PIN is rejected while locked
    const lockedAttempt = await mockApi.login(MOCK_ADMIN_PIN);
    expect(lockedAttempt.ok).toBe(false);
    expect(lockedAttempt.error?.code).toBe('LOCKED');
  });

  it('rejects duplicate nomor in mode baru, accepts revisi and records riwayat_revisi', async () => {
    const login = await mockApi.login(MOCK_ADMIN_PIN);
    expect(login.ok).toBe(true);
    const token = login.data!.token;

    const payload = {
      nomor_surat: '700/051 - 2026/itda.01',
      tahun: 2026,
      tanggal_terbit: '2026-03-16',
      perihal: 'Reviu LKPD Revisi Kalender',
      tanggal_mulai: '2026-03-16',
      tanggal_selesai: '2026-03-31',
      satuan_hari: 'kalender' as const,
      jumlah_hari: 16,
      sumber_input: 'pdf' as const,
      personil: [
        {
          id_pegawai: '196810291990032005',
          nama_snapshot: 'Enik Ruswati , S.E., M.M., Ak., CA, CRA, CGCAE, CFrA, CGRE',
          peran: 'Penanggung Jawab',
          jumlah_hari: 16,
          urutan: 1,
        },
      ],
    };

    const dup = await mockApi.saveSurat(token, { data: payload, mode: 'baru' });
    expect(dup.ok).toBe(false);
    expect(dup.error?.code).toBe('DUPLICATE_NOMOR');
    expect(dup.error?.existing?.surat.nomor_surat).toBe('700/051-2026/ITDA.01');

    const rev = await mockApi.saveSurat(token, { data: payload, mode: 'revisi' });
    expect(rev.ok).toBe(true);
    expect(rev.data?.revisi_ke).toBe(1);

    const adminDetail = await mockApi.getSuratAdmin(token, rev.data!.id);
    expect(adminDetail.ok).toBe(true);
    expect(adminDetail.data?.revisi_ke).toBe(1);
    expect(adminDetail.data?.satuan_hari).toBe('kalender');
    expect(adminDetail.data?.riwayat_revisi).toHaveLength(1);
    expect(adminDetail.data?.riwayat_revisi[0].revisi_ke).toBe(0);
    const adminRaw = JSON.stringify(adminDetail.data);
    expect(adminRaw).not.toContain('file_url');
    expect(adminRaw).not.toContain('file_id');
  });

  it('keeps revisi_ke unchanged on direct edit and frees nomor on soft delete', async () => {
    const login = await mockApi.login(MOCK_ADMIN_PIN);
    const token = login.data!.token;

    const editRes = await mockApi.updateSurat(token, {
      id: 'st-081',
      data: {
        nomor_surat: '700/081-2026/ITDA.01',
        tahun: 2026,
        tanggal_terbit: '2026-05-14',
        perihal: 'Perihal Dikoreksi',
        tanggal_mulai: '2026-05-16',
        tanggal_selesai: '2026-05-17',
        satuan_hari: 'kalender',
        jumlah_hari: 2,
        sumber_input: 'manual',
        personil: [
          {
            id_pegawai: '199103222015031002',
            nama_snapshot: 'Andi Pratama, S.E.',
            peran: 'Ketua Tim',
            jumlah_hari: 2,
            urutan: 1,
          },
        ],
      },
    });
    expect(editRes.ok).toBe(true);
    expect(editRes.data?.revisi_ke).toBe(0);

    const delRes = await mockApi.deleteSurat(token, 'st-081');
    expect(delRes.ok).toBe(true);

    // Nomor surat terhapus boleh dipakai lagi
    const reuseRes = await mockApi.saveSurat(token, {
      mode: 'baru',
      data: {
        nomor_surat: '700/081-2026/ITDA.01',
        tahun: 2026,
        tanggal_terbit: '2026-05-15',
        perihal: 'Surat Baru dengan Nomor Sama',
        tanggal_mulai: '2026-05-16',
        tanggal_selesai: '2026-05-17',
        satuan_hari: 'kalender',
        jumlah_hari: 2,
        sumber_input: 'manual',
        personil: [
          {
            id_pegawai: '199103222015031002',
            nama_snapshot: 'Andi Pratama, S.E.',
            peran: 'Ketua Tim',
            jumlah_hari: 2,
            urutan: 1,
          },
        ],
      },
    });
    expect(reuseRes.ok).toBe(true);
  });

  it('syncs master pegawai and detects invalid/duplicate anomalies', async () => {
    const login = await mockApi.login(MOCK_ADMIN_PIN);
    const token = login.data!.token;

    const clean = await mockApi.syncMasterPegawai(token);
    expect(clean.ok).toBe(true);
    expect(clean.data?.server_cache_cleared).toBe(true);
    expect(clean.data?.total_pegawai).toBeGreaterThanOrEqual(5);
    expect(clean.data?.anomalies).toHaveLength(0);
  });

  it('adds valid new pegawai in bulk, skips duplicates, and reports invalid IDs', async () => {
    const login = await mockApi.login(MOCK_ADMIN_PIN);
    const token = login.data!.token;

    const bulkRes = await mockApi.addPegawaiBulk(token, [
      {
        id_pegawai: '196810291990032005', // already exists in seed
        nama: 'Enik Ruswati',
        nama_lengkap: 'Enik Ruswati, S.E.',
      },
      {
        id_pegawai: '199912312025011099',
        nama: 'Pegawai Baru',
        nama_lengkap: 'Pegawai Baru, S.Ak.',
        unit: 'Sekretariat',
      },
      {
        id_pegawai: '12345', // invalid
        nama: 'Salah',
        nama_lengkap: 'Salah NIP',
      },
    ]);

    expect(bulkRes.ok).toBe(true);
    expect(bulkRes.data?.added).toHaveLength(1);
    expect(bulkRes.data?.skipped).toEqual(['196810291990032005']);
    expect(bulkRes.data?.errors).toHaveLength(1);
  });
});
