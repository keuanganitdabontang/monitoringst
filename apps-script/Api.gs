/**
 * Api.gs — Endpoint Google Apps Script Web App (PRD §7.2 & §7.3).
 *
 * GET:
 *   ?action=getDashboardData[&tahun=2026|all][&fresh=1]   (Publik)
 *   Catatan: file PDF surat tugas hanya dibaca di browser (pdf.js) dan tidak disimpan ke Google Drive.
 *
 * POST (Content-Type: text/plain berisi JSON agar tanpa CORS preflight):
 *   login, getSuratAdmin, syncMasterPegawai, getAdminPembayaranData,
 *   saveSurat, updateSurat, deleteSurat, addPegawai, addPegawaiBulk,
 *   saveKetidakhadiran, deleteKetidakhadiran, saveHariLibur, saveHariLiburBulk, deleteHariLibur, saveUjiPembayaran, deleteUjiPembayaran
 */

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var action = String(params.action || 'getDashboardData');
    if (action !== 'getDashboardData') {
      return errResponse_('UNKNOWN_ACTION', 'Action GET tidak dikenal: ' + action);
    }
    var tahunParam = params.tahun ? String(params.tahun).trim().toLowerCase() : '';
    var freshRaw = String(params.fresh || '').trim().toLowerCase();
    var forceFresh = freshRaw === '1' || freshRaw === 'true';
    return buildDashboardResponse_(tahunParam, forceFresh);
  } catch (err) {
    return errResponse_('SERVER_ERROR', err.message || String(err));
  }
}

function doPost(e) {
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(rawBody);
    var action = String(body.action || '');

    if (action === 'login') {
      return handleLogin_(body.pin);
    }

    // Semua endpoint admin wajib token HMAC valid
    if (!verifyToken_(body.token)) {
      return errResponse_('UNAUTHORIZED', 'Sesi admin tidak valid atau telah berakhir.');
    }

    if (action === 'getSuratAdmin') {
      return handleGetSuratAdmin_(body.id);
    }
    if (action === 'syncMasterPegawai') {
      return handleSyncMasterPegawai_();
    }
    if (action === 'getAdminPembayaranData') {
      return handleGetAdminPembayaranData_();
    }

    // Gunakan LockService untuk seluruh operasi tulis
    var lock = LockService.getScriptLock();
    var locked = lock.tryLock(30000);
    if (!locked) {
      return errResponse_('BUSY', 'Server sedang memproses permintaan lain. Coba lagi sebentar.');
    }

    try {
      if (action === 'saveSurat') {
        return handleSaveSurat_(body);
      }
      if (action === 'updateSurat') {
        return handleUpdateSurat_(body);
      }
      if (action === 'deleteSurat') {
        return handleDeleteSurat_(body.id);
      }
      if (action === 'addPegawai') {
        return handleAddPegawai_(body);
      }
      if (action === 'addPegawaiBulk') {
        return handleAddPegawaiBulk_(body);
      }
      if (action === 'saveKetidakhadiran') {
        return handleSaveKetidakhadiran_(body);
      }
      if (action === 'deleteKetidakhadiran') {
        return handleDeleteKetidakhadiran_(body.id);
      }
      if (action === 'saveHariLibur') {
        return handleSaveHariLibur_(body);
      }
      if (action === 'saveHariLiburBulk') {
        return handleSaveHariLiburBulk_(body);
      }
      if (action === 'deleteHariLibur') {
        return handleDeleteHariLibur_(body.tanggal);
      }
      if (action === 'saveUjiPembayaran') {
        return handleSaveUjiPembayaran_(body);
      }
      if (action === 'deleteUjiPembayaran') {
        return handleDeleteUjiPembayaran_(body.surat_id);
      }
      return errResponse_('UNKNOWN_ACTION', 'Action POST tidak dikenal: ' + action);
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return errResponse_('SERVER_ERROR', err.message || String(err));
  }
}

function buildMaskMap_(pegawaiRows, penugasanRows, enabled) {
  var map = {};
  if (!enabled) return map;
  var usedMasked = {};
  var assign = function (realId) {
    var key = String(realId || '').trim();
    if (!key || map[key]) return;
    var base = maskIdentitas_(key);
    var candidate = base;
    var suffix = 2;
    while (usedMasked[candidate]) {
      candidate = base + '-' + suffix;
      suffix += 1;
    }
    usedMasked[candidate] = true;
    map[key] = candidate;
  };
  pegawaiRows.forEach(function (p) {
    assign(p.id_pegawai);
  });
  penugasanRows.forEach(function (pg) {
    assign(pg.id_pegawai);
  });
  return map;
}

function buildDashboardResponse_(tahunParam, forceFresh) {
  var currentYear = Number(Utilities.formatDate(new Date(), CONSTANTS.TIMEZONE, 'yyyy'));
  var masked = isMaskIdentitasPublic_();
  var cacheKey = 'DASH_' + (tahunParam || 'default_' + currentYear) + '_m' + (masked ? '1' : '0');

  if (!forceFresh) {
    var cached = getCachedJson_(cacheKey);
    if (cached) {
      return ContentService.createTextOutput(cached).setMimeType(ContentService.MimeType.JSON);
    }
  }

  var allSurats = readSheetObjects_(SHEET_NAMES.SURAT).filter(function (s) {
    return !toBool_(s.is_deleted);
  });
  var allPenugasan = readSheetObjects_(SHEET_NAMES.PENUGASAN);
  var allPegawai = readSheetObjects_(SHEET_NAMES.PEGAWAI);
  var allRefUnit = readSheetObjects_(SHEET_NAMES.REF_UNIT);

  var yearsMap = {};
  allSurats.forEach(function (s) {
    var y = Number(s.tahun || formatDateIso_(s.tanggal_terbit).slice(0, 4));
    if (y > 0) yearsMap[y] = true;
  });
  var tahunTersedia = Object.keys(yearsMap)
    .map(Number)
    .sort(function (a, b) {
      return b - a;
    });

  var filteredSurats = allSurats.filter(function (s) {
    if (tahunParam === 'all') return true;
    var y = Number(s.tahun || formatDateIso_(s.tanggal_terbit).slice(0, 4));
    if (/^\d{4}$/.test(tahunParam)) return y === Number(tahunParam);
    // Default PRD §8: tahun berjalan + tahun sebelumnya
    return y === currentYear || y === currentYear - 1 || !tahunParam;
  });

  var activeIds = {};
  filteredSurats.forEach(function (s) {
    activeIds[String(s.id)] = true;
  });

  var filteredPenugasan = allPenugasan.filter(function (pg) {
    return Boolean(activeIds[String(pg.surat_id)]);
  });

  var maskMap = buildMaskMap_(allPegawai, filteredPenugasan, masked);
  var outId = function (id) {
    var s = String(id || '').trim();
    return masked && maskMap[s] ? maskMap[s] : s;
  };

  // Format ringkas array-of-arrays (PRD §8) — PDF tidak disimpan ke Google Drive.
  var payload = {
    v: 1,
    masked: masked,
    tahun_tersedia: tahunTersedia,
    surat: filteredSurats.map(function (s) {
      return [
        String(s.id),
        String(s.nomor_surat),
        Number(s.tahun || 0),
        formatDateIso_(s.tanggal_terbit),
        String(s.perihal || ''),
        formatDateIso_(s.tanggal_mulai),
        formatDateIso_(s.tanggal_selesai),
        String(s.satuan_hari || 'kerja').toLowerCase() === 'kalender' ? 'kalender' : 'kerja',
        Number(s.jumlah_hari || 0),
        Number(s.revisi_ke || 0),
        String(s.sumber_input || 'manual'),
        String(s.updated_at || ''),
        String(s.unit_kerja || '').trim(),
      ];
    }),
    penugasan: filteredPenugasan.map(function (p) {
      return [
        String(p.id),
        String(p.surat_id),
        outId(p.id_pegawai),
        String(p.nama_snapshot || ''),
        String(p.peran || 'Anggota'),
        Number(p.jumlah_hari || 0),
        Number(p.urutan || 0),
      ];
    }),
    pegawai: allPegawai.map(function (pg) {
      var realId = String(pg.id_pegawai || '').trim();
      return [
        outId(realId),
        String(pg.jenis_id || detectJenisId_(realId) || 'NIP'),
        String(pg.nama || ''),
        String(pg.nama_lengkap || ''),
        String(pg.jabatan || ''),
        String(pg.perangkat_daerah || pg.unit || ''),
        pg.aktif === '' ? true : toBool_(pg.aktif),
        String(pg.unit_kerja || ''),
      ];
    }),
    ref_unit: allRefUnit
      .map(function (u) {
        return [
          String(u.kode_unit || ''),
          String(u.unit_kerja || u.nama_unit || ''),
          Number(u.urutan || 0),
          u.aktif === '' ? true : toBool_(u.aktif),
          String(u.perangkat_daerah || ''),
        ];
      })
      .sort(function (a, b) {
        return a[2] - b[2];
      }),
  };

  var serialized = JSON.stringify({ ok: true, data: payload });
  putCachedJson_(cacheKey, serialized);
  return ContentService.createTextOutput(serialized).setMimeType(ContentService.MimeType.JSON);
}

var SURAT_DATE_COLS = ['tanggal_terbit', 'tanggal_mulai', 'tanggal_selesai'];

function validateSuratPayload_(input) {
  if (!input || typeof input !== 'object') return 'Payload data tidak valid.';
  if (!String(input.nomor_surat || '').trim()) return 'Nomor surat wajib diisi.';
  input.tanggal_terbit = formatDateIso_(input.tanggal_terbit);
  input.tanggal_mulai = formatDateIso_(input.tanggal_mulai);
  input.tanggal_selesai = formatDateIso_(input.tanggal_selesai);
  if (!isValidIsoDate_(input.tanggal_terbit)) return 'Tanggal terbit tidak valid (dd/mm/yyyy).';
  if (!String(input.perihal || '').trim()) return 'Perihal wajib diisi.';
  if (!isValidIsoDate_(input.tanggal_mulai) || !isValidIsoDate_(input.tanggal_selesai)) {
    return 'Tanggal mulai/selesai tidak valid (dd/mm/yyyy).';
  }
  if (input.tanggal_selesai < input.tanggal_mulai) {
    return 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.';
  }
  if (input.satuan_hari !== 'kerja' && input.satuan_hari !== 'kalender') {
    return 'Satuan hari wajib kerja atau kalender.';
  }
  if (!Number(input.jumlah_hari) || Number(input.jumlah_hari) <= 0) {
    return 'Jumlah hari wajib lebih dari 0.';
  }
  if (!Array.isArray(input.personil) || input.personil.length === 0) {
    return 'Minimal 1 personil wajib dimasukkan.';
  }
  var seen = {};
  for (var i = 0; i < input.personil.length; i += 1) {
    var p = input.personil[i];
    var id = String(p.id_pegawai || '').trim();
    if (!validateIdPegawai_(id)) {
      return 'NIP/NIK tidak valid pada baris personil #' + (i + 1) + ' (wajib 16/18 digit).';
    }
    if (seen[id]) {
      return 'Personil duplikat dalam satu surat: ' + id;
    }
    seen[id] = true;
  }
  return null;
}

function publicSuratFromObj_(s) {
  return {
    id: String(s.id),
    nomor_surat: String(s.nomor_surat),
    tahun: Number(s.tahun || 0),
    tanggal_terbit: formatDateIso_(s.tanggal_terbit),
    perihal: String(s.perihal || ''),
    tanggal_mulai: formatDateIso_(s.tanggal_mulai),
    tanggal_selesai: formatDateIso_(s.tanggal_selesai),
    satuan_hari: String(s.satuan_hari || 'kerja'),
    jumlah_hari: Number(s.jumlah_hari || 0),
    revisi_ke: Number(s.revisi_ke || 0),
    sumber_input: String(s.sumber_input || 'manual'),
    updated_at: String(s.updated_at || ''),
    unit_kerja: String(s.unit_kerja || '').trim(),
  };
}

function handleGetSuratAdmin_(suratId) {
  var id = String(suratId || '').trim();
  if (!id) return errResponse_('VALIDATION_ERROR', 'Parameter id wajib diisi.');
  var surats = readSheetObjects_(SHEET_NAMES.SURAT);
  var found = surats.find(function (s) {
    return String(s.id) === id && !toBool_(s.is_deleted);
  });
  if (!found) return errResponse_('NOT_FOUND', 'Surat tugas tidak ditemukan.');

  var riwayat = readSheetObjects_(SHEET_NAMES.RIWAYAT)
    .filter(function (r) {
      return String(r.surat_id) === id;
    })
    .sort(function (a, b) {
      return Number(b.revisi_ke || 0) - Number(a.revisi_ke || 0);
    })
    .map(function (r) {
      return {
        id: String(r.id),
        surat_id: String(r.surat_id),
        revisi_ke: Number(r.revisi_ke || 0),
        snapshot_json: String(r.snapshot_json || ''),
        diganti_pada: String(r.diganti_pada || ''),
      };
    });

  var out = publicSuratFromObj_(found);
  out.riwayat_revisi = riwayat;
  return okResponse_(out);
}

function handleSaveSurat_(body) {
  var input = body.data;
  var mode = body.mode === 'revisi' ? 'revisi' : 'baru';
  var errMsg = validateSuratPayload_(input);
  if (errMsg) return errResponse_('VALIDATION_ERROR', errMsg);

  var nomorNorm = normalizeNomorSurat_(input.nomor_surat);
  var tahun = Number(input.tahun || String(input.tanggal_terbit).slice(0, 4));
  var allSurats = readSheetObjects_(SHEET_NAMES.SURAT);
  var existing = allSurats.find(function (s) {
    return !toBool_(s.is_deleted) && normalizeNomorSurat_(s.nomor_surat) === nomorNorm;
  });

  if (existing && mode === 'baru') {
    var oldPenugasan = readSheetObjects_(SHEET_NAMES.PENUGASAN)
      .filter(function (pg) {
        return String(pg.surat_id) === String(existing.id);
      })
      .map(function (pg) {
        return {
          id: String(pg.id),
          surat_id: String(pg.surat_id),
          id_pegawai: String(pg.id_pegawai),
          nama_snapshot: String(pg.nama_snapshot),
          peran: String(pg.peran),
          jumlah_hari: Number(pg.jumlah_hari),
          urutan: Number(pg.urutan),
        };
      });
    return errResponse_(
      'DUPLICATE_NOMOR',
      'Nomor surat ' + nomorNorm + ' sudah terdaftar. Gunakan alur revisi untuk memperbarui.',
      { existing: { surat: publicSuratFromObj_(existing), penugasan: oldPenugasan } }
    );
  }

  var nowIso = nowJakartaIso_();

  if (existing && mode === 'revisi') {
    var oldRev = Number(existing.revisi_ke || 0);
    var nextRev = oldRev + 1;
    var oldPgRows = readSheetObjects_(SHEET_NAMES.PENUGASAN).filter(function (pg) {
      return String(pg.surat_id) === String(existing.id);
    });

    // Arsip snapshot lama ke riwayat_revisi
    appendObjectRow_(SHEET_NAMES.RIWAYAT, {
      id: Utilities.getUuid(),
      surat_id: String(existing.id),
      revisi_ke: oldRev,
      snapshot_json: JSON.stringify({
        surat: publicSuratFromObj_(existing),
        penugasan: oldPgRows.map(function (pg) {
          return {
            id_pegawai: String(pg.id_pegawai),
            nama_snapshot: String(pg.nama_snapshot),
            peran: String(pg.peran),
            jumlah_hari: Number(pg.jumlah_hari),
            urutan: Number(pg.urutan),
          };
        }),
      }),
      diganti_pada: nowIso,
    });

    updateObjectRow_(SHEET_NAMES.SURAT, existing._rowNumber, {
      id: String(existing.id),
      nomor_surat: nomorNorm,
      tahun: tahun,
      tanggal_terbit: input.tanggal_terbit,
      perihal: String(input.perihal).trim(),
      tanggal_mulai: input.tanggal_mulai,
      tanggal_selesai: input.tanggal_selesai,
      satuan_hari: input.satuan_hari,
      jumlah_hari: Number(input.jumlah_hari),
      revisi_ke: nextRev,
      sumber_input: String(input.sumber_input || 'pdf'),
      is_deleted: false,
      created_at: existing.created_at || nowIso,
      updated_at: nowIso,
      deleted_at: '',
      unit_kerja: String(input.unit_kerja || '').trim(),
    }, null, SURAT_DATE_COLS);

    replacePenugasanForSurat_(existing.id, input.personil, input.jumlah_hari);
    invalidateDashboardCache_();
    return okResponse_({ id: String(existing.id), nomor_surat: nomorNorm, revisi_ke: nextRev });
  }

  // Surat baru
  var newId = Utilities.getUuid();

  appendObjectRow_(SHEET_NAMES.SURAT, {
    id: newId,
    nomor_surat: nomorNorm,
    tahun: tahun,
    tanggal_terbit: input.tanggal_terbit,
    perihal: String(input.perihal).trim(),
    tanggal_mulai: input.tanggal_mulai,
    tanggal_selesai: input.tanggal_selesai,
    satuan_hari: input.satuan_hari,
    jumlah_hari: Number(input.jumlah_hari),
    revisi_ke: 0,
    sumber_input: String(input.sumber_input || 'manual'),
    is_deleted: false,
    created_at: nowIso,
    updated_at: nowIso,
    deleted_at: '',
    unit_kerja: String(input.unit_kerja || '').trim(),
  }, null, SURAT_DATE_COLS);

  replacePenugasanForSurat_(newId, input.personil, input.jumlah_hari);
  invalidateDashboardCache_();
  return okResponse_({ id: newId, nomor_surat: nomorNorm, revisi_ke: 0 });
}

function handleUpdateSurat_(body) {
  var id = String(body.id || '').trim();
  var input = body.data;
  if (!id) return errResponse_('VALIDATION_ERROR', 'Parameter id wajib diisi.');
  var errMsg = validateSuratPayload_(input);
  if (errMsg) return errResponse_('VALIDATION_ERROR', errMsg);

  var allSurats = readSheetObjects_(SHEET_NAMES.SURAT);
  var target = allSurats.find(function (s) {
    return String(s.id) === id && !toBool_(s.is_deleted);
  });
  if (!target) return errResponse_('NOT_FOUND', 'Surat tugas tidak ditemukan.');

  var nomorNorm = normalizeNomorSurat_(input.nomor_surat);
  var conflict = allSurats.find(function (s) {
    return !toBool_(s.is_deleted) && String(s.id) !== id && normalizeNomorSurat_(s.nomor_surat) === nomorNorm;
  });
  if (conflict) {
    return errResponse_('DUPLICATE_NOMOR', 'Nomor surat ' + nomorNorm + ' sudah dipakai surat lain.');
  }

  var nowIso = nowJakartaIso_();
  // Koreksi langsung TIDAK menambah revisi_ke (PRD F8)
  updateObjectRow_(SHEET_NAMES.SURAT, target._rowNumber, {
    id: String(target.id),
    nomor_surat: nomorNorm,
    tahun: Number(input.tahun || String(input.tanggal_terbit).slice(0, 4)),
    tanggal_terbit: input.tanggal_terbit,
    perihal: String(input.perihal).trim(),
    tanggal_mulai: input.tanggal_mulai,
    tanggal_selesai: input.tanggal_selesai,
    satuan_hari: input.satuan_hari,
    jumlah_hari: Number(input.jumlah_hari),
    revisi_ke: Number(target.revisi_ke || 0),
    sumber_input: String(target.sumber_input || 'manual'),
    is_deleted: false,
    created_at: target.created_at || nowIso,
    updated_at: nowIso,
    deleted_at: '',
    unit_kerja: String(input.unit_kerja || '').trim(),
  }, null, SURAT_DATE_COLS);

  replacePenugasanForSurat_(id, input.personil, input.jumlah_hari);
  invalidateDashboardCache_();
  return okResponse_({ id: id, nomor_surat: nomorNorm, revisi_ke: Number(target.revisi_ke || 0) });
}

function handleDeleteSurat_(suratId) {
  var id = String(suratId || '').trim();
  if (!id) return errResponse_('VALIDATION_ERROR', 'Parameter id wajib diisi.');
  var allSurats = readSheetObjects_(SHEET_NAMES.SURAT);
  var target = allSurats.find(function (s) {
    return String(s.id) === id && !toBool_(s.is_deleted);
  });
  if (!target) return errResponse_('NOT_FOUND', 'Surat tugas tidak ditemukan.');

  var nowIso = nowJakartaIso_();
  target.is_deleted = true;
  target.deleted_at = nowIso;
  target.updated_at = nowIso;
  updateObjectRow_(SHEET_NAMES.SURAT, target._rowNumber, target, null, SURAT_DATE_COLS);

  invalidateDashboardCache_();
  return okResponse_({ id: id });
}

function handleAddPegawai_(body) {
  var idPegawai = String(body.id_pegawai || '').trim();
  if (!validateIdPegawai_(idPegawai)) {
    return errResponse_('VALIDATION_ERROR', 'NIP wajib 18 digit atau NIK wajib 16 digit angka.');
  }
  var nama = String(body.nama || '').trim();
  var namaLengkap = String(body.nama_lengkap || '').trim();
  if (!nama || !namaLengkap) {
    return errResponse_('VALIDATION_ERROR', 'Nama dan nama lengkap wajib diisi.');
  }

  var existing = readSheetObjects_(SHEET_NAMES.PEGAWAI).find(function (p) {
    return String(p.id_pegawai || '').trim() === idPegawai;
  });
  if (existing) {
    return errResponse_('DUPLICATE_ID', 'Pegawai dengan NIP/NIK ' + idPegawai + ' sudah ada.');
  }

  var jenisId = String(body.jenis_id || '').trim() || detectJenisId_(idPegawai) || 'NIP';
  var nowIso = nowJakartaIso_();
  var record = {
    id_pegawai: idPegawai,
    jenis_id: jenisId,
    nama: nama,
    nama_lengkap: namaLengkap,
    jabatan: String(body.jabatan || '').trim(),
    perangkat_daerah: String(body.perangkat_daerah !== undefined ? body.perangkat_daerah : (body.unit || '')).trim(),
    unit_kerja: String(body.unit_kerja || '').trim(),
    aktif: true,
    created_at: nowIso,
    updated_at: nowIso,
  };

  appendObjectRow_(SHEET_NAMES.PEGAWAI, record, ['id_pegawai']);
  invalidateDashboardCache_();
  return okResponse_(record);
}

function detectPegawaiAnomalies_(allPegawai) {
  var anomalies = [];
  var counts = {};
  var i;
  for (i = 0; i < allPegawai.length; i += 1) {
    var rawId = String(allPegawai[i].id_pegawai || '').trim();
    if (rawId) {
      counts[rawId] = (counts[rawId] || 0) + 1;
    }
  }

  for (i = 0; i < allPegawai.length; i += 1) {
    var pg = allPegawai[i];
    var rowNum = Number(pg._rowNumber || i + 2);
    var id = String(pg.id_pegawai || '').trim();
    var nama = String(pg.nama || '').trim();
    var namaLengkap = String(pg.nama_lengkap || '').trim();
    var displayNama = namaLengkap || nama || '(Tanpa nama)';

    if (!id || !validateIdPegawai_(id)) {
      anomalies.push({
        row: rowNum,
        id_pegawai: id,
        nama: displayNama,
        jenis: 'INVALID_ID',
        message: 'Baris ' + rowNum + ': NIP/NIK tidak valid ("' + (id || 'kosong') + '", wajib 16 atau 18 digit).',
      });
    } else if (counts[id] > 1) {
      anomalies.push({
        row: rowNum,
        id_pegawai: id,
        nama: displayNama,
        jenis: 'DUPLICATE_ID',
        message: 'Baris ' + rowNum + ': NIP/NIK ' + id + ' duplikat (' + counts[id] + ' baris).',
      });
    }

    if (!nama || !namaLengkap) {
      anomalies.push({
        row: rowNum,
        id_pegawai: id,
        nama: displayNama,
        jenis: 'MISSING_NAME',
        message: 'Baris ' + rowNum + ': Kolom nama atau nama_lengkap belum diisi.',
      });
    }
  }
  return anomalies;
}

function handleSyncMasterPegawai_() {
  invalidateDashboardCache_();
  var allPegawai = readSheetObjects_(SHEET_NAMES.PEGAWAI);
  var allRefUnit = readSheetObjects_(SHEET_NAMES.REF_UNIT);
  var aktifCount = 0;
  for (var i = 0; i < allPegawai.length; i += 1) {
    var isAktif = allPegawai[i].aktif === '' ? true : toBool_(allPegawai[i].aktif);
    if (isAktif) aktifCount += 1;
  }

  return okResponse_({
    total_pegawai: allPegawai.length,
    aktif_pegawai: aktifCount,
    total_unit: allRefUnit.length,
    anomalies: detectPegawaiAnomalies_(allPegawai),
    synced_at: nowJakartaIso_(),
    server_cache_cleared: true,
  });
}

function handleAddPegawaiBulk_(body) {
  var records = body && body.records;
  if (!Array.isArray(records) || records.length === 0) {
    return errResponse_('VALIDATION_ERROR', 'Daftar pegawai (records) wajib berupa array tidak kosong.');
  }
  if (records.length > 100) {
    return errResponse_('VALIDATION_ERROR', 'Maksimal 100 pegawai per sekali simpan massal.');
  }

  var existingRows = readSheetObjects_(SHEET_NAMES.PEGAWAI);
  var existingSet = {};
  for (var i = 0; i < existingRows.length; i += 1) {
    var exId = String(existingRows[i].id_pegawai || '').trim();
    if (exId) existingSet[exId] = true;
  }

  var added = [];
  var skipped = [];
  var errors = [];
  var nowIso = nowJakartaIso_();

  for (var j = 0; j < records.length; j += 1) {
    var raw = records[j] || {};
    var idPegawai = String(raw.id_pegawai || '').trim();
    var nama = String(raw.nama || '').trim();
    var namaLengkap = String(raw.nama_lengkap || '').trim();

    if (!validateIdPegawai_(idPegawai)) {
      errors.push({
        id_pegawai: idPegawai,
        message: 'NIP wajib 18 digit atau NIK wajib 16 digit angka.',
      });
      continue;
    }
    if (!nama || !namaLengkap) {
      errors.push({
        id_pegawai: idPegawai,
        message: 'Nama dan nama lengkap wajib diisi.',
      });
      continue;
    }
    if (existingSet[idPegawai]) {
      skipped.push(idPegawai);
      continue;
    }

    var jenisId = String(raw.jenis_id || '').trim() || detectJenisId_(idPegawai) || 'NIP';
    var record = {
      id_pegawai: idPegawai,
      jenis_id: jenisId,
      nama: nama,
      nama_lengkap: namaLengkap,
      jabatan: String(raw.jabatan || '').trim(),
      perangkat_daerah: String(raw.perangkat_daerah !== undefined ? raw.perangkat_daerah : (raw.unit || '')).trim(),
      unit_kerja: String(raw.unit_kerja || '').trim(),
      aktif: true,
      created_at: nowIso,
      updated_at: nowIso,
    };

    appendObjectRow_(SHEET_NAMES.PEGAWAI, record, ['id_pegawai']);
    existingSet[idPegawai] = true;
    added.push(record);
  }

  if (added.length > 0) {
    invalidateDashboardCache_();
  }

  return okResponse_({
    added: added,
    skipped: skipped,
    errors: errors,
  });
}

function serializeKetidakhadiran_(row) {
  return {
    id: String(row.id || ''),
    id_pegawai: String(row.id_pegawai || '').trim(),
    kategori: String(row.kategori || 'cuti').trim().toLowerCase() === 'dinas_luar' ? 'dinas_luar' : 'cuti',
    jenis: String(row.jenis || '').trim(),
    tanggal_mulai: formatDateIso_(row.tanggal_mulai),
    tanggal_selesai: formatDateIso_(row.tanggal_selesai),
    nomor_referensi: String(row.nomor_referensi || '').trim(),
    keterangan: String(row.keterangan || '').trim(),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}

function serializeHariLibur_(row) {
  return {
    tanggal: formatDateIso_(row.tanggal),
    nama: String(row.nama || '').trim(),
    jenis: String(row.jenis || 'libur_nasional').trim().toLowerCase() === 'cuti_bersama' ? 'cuti_bersama' : 'libur_nasional',
    created_at: String(row.created_at || ''),
  };
}

function serializeUjiPembayaran_(row) {
  var detail = { personil: [] };
  if (row.detail_json) {
    try {
      var parsed = JSON.parse(String(row.detail_json));
      if (parsed && Array.isArray(parsed.personil)) {
        detail = parsed;
      }
    } catch (e) {
      detail = { personil: [] };
    }
  }
  return {
    surat_id: String(row.surat_id || '').trim(),
    nomor_surat: String(row.nomor_surat || '').trim(),
    status: String(row.status || 'draft').trim().toLowerCase() === 'dibayar' ? 'dibayar' : 'draft',
    tanggal_bayar: row.tanggal_bayar ? formatDateIso_(row.tanggal_bayar) : '',
    catatan: String(row.catatan || '').trim(),
    detail: detail,
    updated_at: String(row.updated_at || ''),
  };
}

function handleGetAdminPembayaranData_() {
  var ketRows = readSheetObjects_(SHEET_NAMES.KETIDAKHADIRAN, true);
  var liburRows = readSheetObjects_(SHEET_NAMES.HARI_LIBUR, true);
  var ujiRows = readSheetObjects_(SHEET_NAMES.UJI_PEMBAYARAN, true);

  return okResponse_({
    ketidakhadiran: ketRows
      .filter(function (r) { return String(r.id || '').trim() !== ''; })
      .map(serializeKetidakhadiran_),
    hari_libur: liburRows
      .filter(function (r) { return isValidIsoDate_(formatDateIso_(r.tanggal)); })
      .map(serializeHariLibur_)
      .sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : 0; }),
    uji_pembayaran: ujiRows
      .filter(function (r) { return String(r.surat_id || '').trim() !== ''; })
      .map(serializeUjiPembayaran_),
  });
}

function handleSaveKetidakhadiran_(body) {
  var data = body && body.data ? body.data : body;
  var idPegawai = String(data.id_pegawai || '').trim();
  if (!validateIdPegawai_(idPegawai)) {
    return errResponse_('VALIDATION_ERROR', 'NIP/NIK wajib 16 atau 18 digit angka.');
  }
  var kategori = String(data.kategori || '').trim().toLowerCase();
  if (kategori !== 'cuti' && kategori !== 'dinas_luar') {
    return errResponse_('VALIDATION_ERROR', 'Kategori wajib cuti atau dinas_luar.');
  }
  var jenis = String(data.jenis || '').trim();
  if (!jenis) {
    return errResponse_('VALIDATION_ERROR', 'Jenis cuti atau dinas luar wajib diisi.');
  }
  var tglMulai = formatDateIso_(data.tanggal_mulai);
  var tglSelesai = formatDateIso_(data.tanggal_selesai);
  if (!isValidIsoDate_(tglMulai) || !isValidIsoDate_(tglSelesai)) {
    return errResponse_('VALIDATION_ERROR', 'Tanggal mulai/selesai tidak valid (dd/mm/yyyy).');
  }
  if (tglSelesai < tglMulai) {
    return errResponse_('VALIDATION_ERROR', 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
  }

  var id = String(data.id || '').trim();
  var nowIso = nowJakartaIso_();
  var rows = readSheetObjects_(SHEET_NAMES.KETIDAKHADIRAN, true);
  var existing = id
    ? rows.find(function (r) { return String(r.id || '').trim() === id; })
    : null;

  var record = {
    id: existing ? String(existing.id) : (id || Utilities.getUuid()),
    id_pegawai: idPegawai,
    kategori: kategori,
    jenis: jenis,
    tanggal_mulai: tglMulai,
    tanggal_selesai: tglSelesai,
    nomor_referensi: String(data.nomor_referensi || '').trim(),
    keterangan: String(data.keterangan || '').trim(),
    created_at: existing && existing.created_at ? String(existing.created_at) : nowIso,
    updated_at: nowIso,
  };

  if (existing) {
    updateObjectRow_(
      SHEET_NAMES.KETIDAKHADIRAN,
      existing._rowNumber,
      record,
      ['id_pegawai'],
      ['tanggal_mulai', 'tanggal_selesai']
    );
  } else {
    appendObjectRow_(
      SHEET_NAMES.KETIDAKHADIRAN,
      record,
      ['id_pegawai'],
      ['tanggal_mulai', 'tanggal_selesai']
    );
  }

  return okResponse_(record);
}

function handleDeleteKetidakhadiran_(idParam) {
  var id = String(idParam || '').trim();
  if (!id) return errResponse_('VALIDATION_ERROR', 'Parameter id wajib diisi.');
  var rows = readSheetObjects_(SHEET_NAMES.KETIDAKHADIRAN, true);
  var target = rows.find(function (r) { return String(r.id || '').trim() === id; });
  if (!target) return errResponse_('NOT_FOUND', 'Data cuti/dinas luar tidak ditemukan.');
  deleteObjectRow_(SHEET_NAMES.KETIDAKHADIRAN, target._rowNumber);
  return okResponse_({ id: id });
}

function handleSaveHariLibur_(body) {
  var data = body && body.data ? body.data : body;
  var tanggal = formatDateIso_(data.tanggal);
  if (!isValidIsoDate_(tanggal)) {
    return errResponse_('VALIDATION_ERROR', 'Tanggal hari libur tidak valid (dd/mm/yyyy).');
  }
  var nama = String(data.nama || '').trim();
  if (!nama) {
    return errResponse_('VALIDATION_ERROR', 'Nama hari libur wajib diisi.');
  }
  var jenis = String(data.jenis || 'libur_nasional').trim().toLowerCase() === 'cuti_bersama'
    ? 'cuti_bersama'
    : 'libur_nasional';

  var rows = readSheetObjects_(SHEET_NAMES.HARI_LIBUR, true);
  var existing = rows.find(function (r) { return formatDateIso_(r.tanggal) === tanggal; });
  var nowIso = nowJakartaIso_();

  var record = {
    tanggal: tanggal,
    nama: nama,
    jenis: jenis,
    created_at: existing && existing.created_at ? String(existing.created_at) : nowIso,
  };

  if (existing) {
    updateObjectRow_(SHEET_NAMES.HARI_LIBUR, existing._rowNumber, record, null, ['tanggal']);
  } else {
    appendObjectRow_(SHEET_NAMES.HARI_LIBUR, record, null, ['tanggal']);
  }

  return okResponse_(record);
}

function handleSaveHariLiburBulk_(body) {
  var records = body && body.records;
  if (!Array.isArray(records) || records.length === 0) {
    return errResponse_('VALIDATION_ERROR', 'Daftar hari libur (records) wajib berupa array tidak kosong.');
  }
  if (records.length > 100) {
    return errResponse_('VALIDATION_ERROR', 'Maksimal 100 hari libur per sekali impor.');
  }

  var rows = readSheetObjects_(SHEET_NAMES.HARI_LIBUR, true);
  var existingSet = {};
  for (var i = 0; i < rows.length; i += 1) {
    var d = formatDateIso_(rows[i].tanggal);
    if (d) existingSet[d] = true;
  }

  var added = [];
  var skipped = [];
  var nowIso = nowJakartaIso_();

  for (var j = 0; j < records.length; j += 1) {
    var raw = records[j] || {};
    var tanggal = formatDateIso_(raw.tanggal);
    var nama = String(raw.nama || '').trim();
    if (!isValidIsoDate_(tanggal) || !nama) continue;
    if (existingSet[tanggal]) {
      skipped.push(tanggal);
      continue;
    }
    var jenis = String(raw.jenis || 'libur_nasional').trim().toLowerCase() === 'cuti_bersama'
      ? 'cuti_bersama'
      : 'libur_nasional';
    var rec = { tanggal: tanggal, nama: nama, jenis: jenis, created_at: nowIso };
    appendObjectRow_(SHEET_NAMES.HARI_LIBUR, rec, null, ['tanggal']);
    existingSet[tanggal] = true;
    added.push(rec);
  }

  return okResponse_({ added: added, skipped: skipped });
}

function handleDeleteHariLibur_(tanggalParam) {
  var tanggal = formatDateIso_(tanggalParam);
  if (!isValidIsoDate_(tanggal)) {
    return errResponse_('VALIDATION_ERROR', 'Parameter tanggal tidak valid.');
  }
  var rows = readSheetObjects_(SHEET_NAMES.HARI_LIBUR, true);
  var target = rows.find(function (r) { return formatDateIso_(r.tanggal) === tanggal; });
  if (!target) return errResponse_('NOT_FOUND', 'Hari libur tidak ditemukan.');
  deleteObjectRow_(SHEET_NAMES.HARI_LIBUR, target._rowNumber);
  return okResponse_({ tanggal: tanggal });
}

function handleSaveUjiPembayaran_(body) {
  var data = body && body.data ? body.data : body;
  var suratId = String(data.surat_id || '').trim();
  if (!suratId) {
    return errResponse_('VALIDATION_ERROR', 'surat_id wajib diisi.');
  }
  var nomorSurat = normalizeNomorSurat_(data.nomor_surat || '');
  var status = String(data.status || 'draft').trim().toLowerCase();
  if (status !== 'draft' && status !== 'dibayar') {
    return errResponse_('VALIDATION_ERROR', 'Status wajib draft atau dibayar.');
  }

  var tglBayarRaw = data.tanggal_bayar ? formatDateIso_(data.tanggal_bayar) : '';
  if (tglBayarRaw && !isValidIsoDate_(tglBayarRaw)) {
    return errResponse_('VALIDATION_ERROR', 'Tanggal bayar tidak valid (dd/mm/yyyy).');
  }
  if (status === 'dibayar' && !tglBayarRaw) {
    tglBayarRaw = formatDateIso_(new Date());
  }

  var detailObj = data.detail && Array.isArray(data.detail.personil)
    ? data.detail
    : { personil: [] };
  var nowIso = nowJakartaIso_();

  var record = {
    surat_id: suratId,
    nomor_surat: nomorSurat,
    status: status,
    tanggal_bayar: status === 'dibayar' ? tglBayarRaw : tglBayarRaw,
    catatan: String(data.catatan || '').trim(),
    detail_json: JSON.stringify(detailObj),
    updated_at: nowIso,
  };

  var rows = readSheetObjects_(SHEET_NAMES.UJI_PEMBAYARAN, true);
  var existing = rows.find(function (r) { return String(r.surat_id || '').trim() === suratId; });
  if (existing) {
    updateObjectRow_(SHEET_NAMES.UJI_PEMBAYARAN, existing._rowNumber, record, null, ['tanggal_bayar']);
  } else {
    appendObjectRow_(SHEET_NAMES.UJI_PEMBAYARAN, record, null, ['tanggal_bayar']);
  }

  return okResponse_({
    surat_id: record.surat_id,
    nomor_surat: record.nomor_surat,
    status: record.status,
    tanggal_bayar: record.tanggal_bayar,
    catatan: record.catatan,
    detail: detailObj,
    updated_at: record.updated_at,
  });
}

function handleDeleteUjiPembayaran_(suratIdParam) {
  var suratId = String(suratIdParam || '').trim();
  if (!suratId) {
    return errResponse_('VALIDATION_ERROR', 'Parameter surat_id wajib diisi.');
  }
  var rows = readSheetObjects_(SHEET_NAMES.UJI_PEMBAYARAN, true);
  var target = rows.find(function (r) { return String(r.surat_id || '').trim() === suratId; });
  if (target) {
    deleteObjectRow_(SHEET_NAMES.UJI_PEMBAYARAN, target._rowNumber);
  }
  return okResponse_({ surat_id: suratId, deleted: Boolean(target) });
}
