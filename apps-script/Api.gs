/**
 * Api.gs — Endpoint Google Apps Script Web App (PRD §7.2 & §7.3).
 *
 * GET:
 *   ?action=getDashboardData[&tahun=2026|all][&fresh=1]   (Publik)
 *   Catatan: file PDF surat tugas hanya dibaca di browser (pdf.js) dan tidak disimpan ke Google Drive.
 *
 * POST (Content-Type: text/plain berisi JSON agar tanpa CORS preflight):
 *   login, getSuratAdmin, syncMasterPegawai, saveSurat, updateSurat, deleteSurat, addPegawai, addPegawaiBulk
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
        String(pg.unit || ''),
        pg.aktif === '' ? true : toBool_(pg.aktif),
      ];
    }),
    ref_unit: allRefUnit
      .map(function (u) {
        return [
          String(u.kode_unit || ''),
          String(u.nama_unit || ''),
          Number(u.urutan || 0),
          u.aktif === '' ? true : toBool_(u.aktif),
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
    unit: String(body.unit || '').trim(),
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
      unit: String(raw.unit || '').trim(),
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
