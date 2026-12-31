/**
 * Validasi.gs — F14 Custom menu "Monitoring ST -> Validasi Data" untuk data historis impor manual.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Monitoring ST')
    .addItem('Validasi Data', 'validasiData')
    .addSeparator()
    .addItem('Setup Awal Sheet', 'setup')
    .addToUi();
}

function validasiData() {
  var ss = getSpreadsheet_();
  var nowIso = nowJakartaIso_();
  var nowDisplay = Utilities.formatDate(new Date(), CONSTANTS.TIMEZONE, 'dd/MM/yyyy HH:mm:ss');
  var issues = [];

  var addIssue = function (level, sheetName, rowNum, colName, code, msg, val) {
    issues.push([nowDisplay, level, sheetName, rowNum, colName, code, msg, String(val || '')]);
  };

  var highlight = function (sheet, rowNum, colIdx, color) {
    if (colIdx >= 0 && rowNum >= 2) {
      sheet.getRange(rowNum, colIdx + 1).setBackground(color);
    }
  };

  var COLOR_ERR = '#FEE2E2';
  var COLOR_WARN = '#FEF3C7';

  // 1. Bersihkan sorotan lama & baca seluruh sheet
  var shSurat = getSheet_(SHEET_NAMES.SURAT);
  var shPenugasan = getSheet_(SHEET_NAMES.PENUGASAN);
  var shPegawai = getSheet_(SHEET_NAMES.PEGAWAI);

  [shSurat, shPenugasan, shPegawai].forEach(function (sh) {
    var lr = sh.getLastRow();
    var lc = sh.getLastColumn();
    if (lr >= 2 && lc >= 1) {
      sh.getRange(2, 1, lr - 1, lc).setBackground(null);
    }
  });

  // 2. Validasi ref_unit
  var validPerangkatDaerah = {};
  var validUnits = {};
  var unitRows = readSheetObjects_(SHEET_NAMES.REF_UNIT);
  unitRows.forEach(function (u) {
    var pd = String(u.perangkat_daerah || '').trim();
    var uk = String(u.unit_kerja || u.nama_unit || '').trim();
    if (pd) validPerangkatDaerah[pd] = true;
    if (uk) validUnits[uk] = true;
  });

  // 3. Validasi pegawai (gunakan posisi header aktual agar aman untuk sheet lama)
  var hPeg = getEffectiveHeaders_(shPegawai, SHEET_NAMES.PEGAWAI, false);
  var pegColPd = hPeg.indexOf('perangkat_daerah') >= 0 ? hPeg.indexOf('perangkat_daerah') : hPeg.indexOf('unit');
  var pegColUk = hPeg.indexOf('unit_kerja');
  var pegawaiIds = {};
  var pegRows = readSheetObjects_(SHEET_NAMES.PEGAWAI);
  pegRows.forEach(function (p) {
    var rowNum = p._rowNumber;
    var id = String(p.id_pegawai || '').trim();
    if (!validateIdPegawai_(id)) {
      addIssue('ERROR', SHEET_NAMES.PEGAWAI, rowNum, 'id_pegawai', 'INVALID_ID', 'id_pegawai bukan 16 atau 18 digit angka.', id);
      highlight(shPegawai, rowNum, hPeg.indexOf('id_pegawai'), COLOR_ERR);
    } else if (pegawaiIds[id]) {
      addIssue('ERROR', SHEET_NAMES.PEGAWAI, rowNum, 'id_pegawai', 'DUPLICATE_ID', 'id_pegawai duplikat di master pegawai.', id);
      highlight(shPegawai, rowNum, hPeg.indexOf('id_pegawai'), COLOR_ERR);
    } else {
      pegawaiIds[id] = true;
    }

    var pd = String(p.perangkat_daerah || p.unit || '').trim();
    if (pd && Object.keys(validPerangkatDaerah).length > 0 && !validPerangkatDaerah[pd]) {
      addIssue('WARNING', SHEET_NAMES.PEGAWAI, rowNum, 'perangkat_daerah', 'UNKNOWN_PERANGKAT_DAERAH', 'perangkat_daerah tidak ditemukan di ref_unit.', pd);
      highlight(shPegawai, rowNum, pegColPd, COLOR_WARN);
    }

    var uk = String(p.unit_kerja || '').trim();
    if (uk && Object.keys(validUnits).length > 0 && !validUnits[uk]) {
      addIssue('WARNING', SHEET_NAMES.PEGAWAI, rowNum, 'unit_kerja', 'UNKNOWN_UNIT', 'unit_kerja tidak ditemukan di ref_unit.', uk);
      highlight(shPegawai, rowNum, pegColUk, COLOR_WARN);
    }
  });

  // 4. Validasi & auto-fill surat_tugas
  var hSurat = getEffectiveHeaders_(shSurat, SHEET_NAMES.SURAT, false);
  var activeSuratIds = {};
  var seenNomor = {};
  var suratRows = readSheetObjects_(SHEET_NAMES.SURAT);

  suratRows.forEach(function (s) {
    var rowNum = s._rowNumber;
    var dirty = false;

    if (!String(s.id || '').trim()) {
      s.id = Utilities.getUuid();
      dirty = true;
    }
    if (!String(s.created_at || '').trim()) {
      s.created_at = nowIso;
      dirty = true;
    }
    if (s.revisi_ke === '' || s.revisi_ke === null || s.revisi_ke === undefined) {
      s.revisi_ke = 0;
      dirty = true;
    }
    if (!String(s.sumber_input || '').trim()) {
      s.sumber_input = 'impor';
      dirty = true;
    }

    var nomorOrig = String(s.nomor_surat || '');
    var nomorNorm = normalizeNomorSurat_(nomorOrig);
    if (nomorOrig !== nomorNorm) {
      s.nomor_surat = nomorNorm;
      dirty = true;
    }

    var tglTerbit = formatDateIso_(s.tanggal_terbit);
    var tglMulai = formatDateIso_(s.tanggal_mulai);
    var tglSelesai = formatDateIso_(s.tanggal_selesai);

    if (isValidIsoDate_(tglTerbit) && Object.prototype.toString.call(s.tanggal_terbit) !== '[object Date]') {
      s.tanggal_terbit = tglTerbit;
      dirty = true;
    }
    if (isValidIsoDate_(tglMulai) && Object.prototype.toString.call(s.tanggal_mulai) !== '[object Date]') {
      s.tanggal_mulai = tglMulai;
      dirty = true;
    }
    if (isValidIsoDate_(tglSelesai) && Object.prototype.toString.call(s.tanggal_selesai) !== '[object Date]') {
      s.tanggal_selesai = tglSelesai;
      dirty = true;
    }

    if (dirty) {
      updateObjectRow_(SHEET_NAMES.SURAT, rowNum, s, null, ['tanggal_terbit', 'tanggal_mulai', 'tanggal_selesai']);
    }

    var isDel = toBool_(s.is_deleted);
    if (!isDel) {
      activeSuratIds[String(s.id)] = true;
      if (nomorNorm) {
        if (seenNomor[nomorNorm]) {
          addIssue('ERROR', SHEET_NAMES.SURAT, rowNum, 'nomor_surat', 'DUPLICATE_NOMOR', 'Nomor surat aktif duplikat (baris ' + seenNomor[nomorNorm] + ').', nomorNorm);
          highlight(shSurat, rowNum, hSurat.indexOf('nomor_surat'), COLOR_ERR);
        } else {
          seenNomor[nomorNorm] = rowNum;
        }
      }
    }

    var satuan = String(s.satuan_hari || '').trim().toLowerCase();
    var jmlHari = Number(s.jumlah_hari || 0);

    if (!isValidIsoDate_(tglTerbit)) {
      addIssue('ERROR', SHEET_NAMES.SURAT, rowNum, 'tanggal_terbit', 'INVALID_DATE', 'Tanggal terbit tidak valid (gunakan dd/mm/yyyy).', s.tanggal_terbit);
      highlight(shSurat, rowNum, hSurat.indexOf('tanggal_terbit'), COLOR_ERR);
    }
    if (!isValidIsoDate_(tglMulai)) {
      addIssue('ERROR', SHEET_NAMES.SURAT, rowNum, 'tanggal_mulai', 'INVALID_DATE', 'Tanggal mulai tidak valid (gunakan dd/mm/yyyy).', s.tanggal_mulai);
      highlight(shSurat, rowNum, hSurat.indexOf('tanggal_mulai'), COLOR_ERR);
    }
    if (!isValidIsoDate_(tglSelesai)) {
      addIssue('ERROR', SHEET_NAMES.SURAT, rowNum, 'tanggal_selesai', 'INVALID_DATE', 'Tanggal selesai tidak valid (gunakan dd/mm/yyyy).', s.tanggal_selesai);
      highlight(shSurat, rowNum, hSurat.indexOf('tanggal_selesai'), COLOR_ERR);
    }
    if (isValidIsoDate_(tglMulai) && isValidIsoDate_(tglSelesai) && tglSelesai < tglMulai) {
      addIssue('ERROR', SHEET_NAMES.SURAT, rowNum, 'tanggal_selesai', 'DATE_ORDER', 'tanggal_selesai lebih awal dari tanggal_mulai.', formatDateDmy_(tglMulai) + ' > ' + formatDateDmy_(tglSelesai));
      highlight(shSurat, rowNum, hSurat.indexOf('tanggal_selesai'), COLOR_ERR);
    }
    if (satuan !== 'kerja' && satuan !== 'kalender') {
      addIssue('ERROR', SHEET_NAMES.SURAT, rowNum, 'satuan_hari', 'INVALID_SATUAN', 'satuan_hari harus kerja atau kalender.', s.satuan_hari);
      highlight(shSurat, rowNum, hSurat.indexOf('satuan_hari'), COLOR_ERR);
    } else if (isValidIsoDate_(tglMulai) && isValidIsoDate_(tglSelesai) && tglSelesai >= tglMulai) {
      var expected = hitungHariAktif_(tglMulai, tglSelesai, satuan);
      if (jmlHari !== expected) {
        addIssue('WARNING', SHEET_NAMES.SURAT, rowNum, 'jumlah_hari', 'DAY_MISMATCH', 'jumlah_hari (' + jmlHari + ') berbeda dengan hitungan hari aktif (' + expected + ').', jmlHari);
        highlight(shSurat, rowNum, hSurat.indexOf('jumlah_hari'), COLOR_WARN);
      }
    }

    var suratUk = String(s.unit_kerja || '').trim();
    if (suratUk && Object.keys(validUnits).length > 0 && !validUnits[suratUk]) {
      addIssue('WARNING', SHEET_NAMES.SURAT, rowNum, 'unit_kerja', 'UNKNOWN_UNIT', 'unit_kerja pada surat_tugas tidak ditemukan di ref_unit.', suratUk);
      highlight(shSurat, rowNum, hSurat.indexOf('unit_kerja'), COLOR_WARN);
    }
  });

  // 5. Validasi penugasan
  var hPg = HEADERS.penugasan;
  var allSuratIds = {};
  suratRows.forEach(function (s) {
    allSuratIds[String(s.id)] = true;
  });

  var pgRows = readSheetObjects_(SHEET_NAMES.PENUGASAN);
  pgRows.forEach(function (pg) {
    var rowNum = pg._rowNumber;
    if (!String(pg.id || '').trim()) {
      pg.id = Utilities.getUuid();
      updateObjectRow_(SHEET_NAMES.PENUGASAN, rowNum, pg, ['id_pegawai']);
    }
    var sId = String(pg.surat_id || '').trim();
    if (!sId || !allSuratIds[sId]) {
      addIssue('ERROR', SHEET_NAMES.PENUGASAN, rowNum, 'surat_id', 'ORPHAN_SURAT_ID', 'surat_id tidak ditemukan di sheet surat_tugas.', sId);
      highlight(shPenugasan, rowNum, hPg.indexOf('surat_id'), COLOR_ERR);
    }

    var idPeg = String(pg.id_pegawai || '').trim();
    if (!validateIdPegawai_(idPeg)) {
      addIssue('ERROR', SHEET_NAMES.PENUGASAN, rowNum, 'id_pegawai', 'INVALID_ID', 'id_pegawai bukan 16 atau 18 digit angka.', idPeg);
      highlight(shPenugasan, rowNum, hPg.indexOf('id_pegawai'), COLOR_ERR);
    } else if (!pegawaiIds[idPeg]) {
      addIssue('WARNING', SHEET_NAMES.PENUGASAN, rowNum, 'id_pegawai', 'UNKNOWN_PEGAWAI', 'id_pegawai belum terdaftar di master pegawai.', idPeg);
      highlight(shPenugasan, rowNum, hPg.indexOf('id_pegawai'), COLOR_WARN);
    }
  });

  // 6. Tulis hasil ke sheet _validasi
  var shVal = ss.getSheetByName(SHEET_NAMES.VALIDASI);
  if (!shVal) {
    shVal = ss.insertSheet(SHEET_NAMES.VALIDASI);
  }
  shVal.clear();
  var valHeaders = HEADERS._validasi;
  shVal.getRange(1, 1, 1, valHeaders.length).setValues([valHeaders]).setFontWeight('bold').setBackground('#0F2942').setFontColor('#FFFFFF');
  shVal.setFrozenRows(1);
  if (issues.length > 0) {
    shVal.getRange(2, 1, issues.length, valHeaders.length).setValues(issues);
  }

  invalidateDashboardCache_();

  var errCount = issues.filter(function (r) {
    return r[1] === 'ERROR';
  }).length;
  var warnCount = issues.filter(function (r) {
    return r[1] === 'WARNING';
  }).length;

  try {
    SpreadsheetApp.getUi().alert(
      'Validasi Data Selesai',
      'Ditemukan ' + errCount + ' ERROR dan ' + warnCount + ' WARNING.\nLihat rincian pada sheet "_validasi".',
      SpreadsheetApp.getUi().ButtonSet.OK
    );
  } catch (e) {
    // Abaikan jika dipanggil di luar konteks UI Spreadsheet
  }

  return { errors: errCount, warnings: warnCount, total: issues.length };
}
