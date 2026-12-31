/**
 * Setup.gs — Jalankan SEKALI secara manual oleh pemilik setelah Script Properties diisi.
 * Membuat sheet yang belum ada, mengatur format teks '@', dan memasang validasi dropdown.
 * File PDF surat tugas hanya dibaca di browser dan tidak disimpan ke Google Drive.
 */

function colIndexToLetter_(idx1Based) {
  var res = '';
  var n = idx1Based;
  while (n > 0) {
    var rem = (n - 1) % 26;
    res = String.fromCharCode(65 + rem) + res;
    n = Math.floor((n - 1) / 26);
  }
  return res;
}

function readRow1Headers_(sheet) {
  var lc = sheet.getLastColumn();
  if (lc < 1) return [];
  return sheet.getRange(1, 1, 1, lc).getValues()[0].map(function (v) {
    return String(v || '').trim();
  });
}

function migrateHeader_(sheet, renameMap, requiredCols) {
  var headers = readRow1Headers_(sheet);
  if (headers.length === 0) return headers;

  Object.keys(renameMap).forEach(function (oldName) {
    var newName = renameMap[oldName];
    var oldIdx = headers.indexOf(oldName);
    if (oldIdx >= 0 && headers.indexOf(newName) < 0) {
      sheet
        .getRange(1, oldIdx + 1)
        .setValues([[newName]])
        .setFontWeight('bold')
        .setBackground('#0F2942')
        .setFontColor('#FFFFFF');
      headers[oldIdx] = newName;
    }
  });

  var missing = [];
  requiredCols.forEach(function (col) {
    if (headers.indexOf(col) < 0) missing.push(col);
  });
  if (missing.length > 0) {
    sheet
      .getRange(1, headers.length + 1, 1, missing.length)
      .setValues([missing])
      .setFontWeight('bold')
      .setBackground('#0F2942')
      .setFontColor('#FFFFFF');
    headers = headers.concat(missing);
  }
  return headers;
}

function setup() {
  var ss = getSpreadsheet_();

  Object.keys(HEADERS).forEach(function (sheetName) {
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
    }
    var headers = HEADERS[sheetName];
    var existingHeader = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    var hasHeader = existingHeader.some(function (v) {
      return String(v || '').trim() !== '';
    });
    if (!hasHeader) {
      sheet
        .getRange(1, 1, 1, headers.length)
        .setValues([headers])
        .setFontWeight('bold')
        .setBackground('#0F2942')
        .setFontColor('#FFFFFF');
    }
    sheet.setFrozenRows(1);
  });

  var shPeg = ss.getSheetByName(SHEET_NAMES.PEGAWAI);
  var shPg = ss.getSheetByName(SHEET_NAMES.PENUGASAN);
  var shSurat = ss.getSheetByName(SHEET_NAMES.SURAT);
  var shUnit = ss.getSheetByName(SHEET_NAMES.REF_UNIT);

  // Migrasi aman untuk sheet lama (mempertahankan posisi data yang sudah ada)
  var hPeg = migrateHeader_(shPeg, { unit: 'perangkat_daerah' }, HEADERS.pegawai);
  var hUnit = migrateHeader_(shUnit, { nama_unit: 'unit_kerja' }, HEADERS.ref_unit);
  var hSurat = migrateHeader_(shSurat, {}, HEADERS.surat_tugas);
  var hPg = readRow1Headers_(shPg);

  var setFmt = function (sheet, headers, colName, rows, fmt) {
    var idx = headers.indexOf(colName);
    if (idx >= 0) sheet.getRange(2, idx + 1, rows, 1).setNumberFormat(fmt);
  };
  var setRule = function (sheet, headers, colName, rows, rule) {
    var idx = headers.indexOf(colName);
    if (idx >= 0) sheet.getRange(2, idx + 1, rows, 1).setDataValidation(rule);
  };

  // Format teks '@' untuk kolom id_pegawai (baris 2..5000)
  setFmt(shPeg, hPeg, 'id_pegawai', 5000, '@');
  setFmt(shPg, hPg, 'id_pegawai', 5000, '@');

  // Format tanggal dd/mm/yyyy untuk kolom tanggal surat_tugas (baris 2..5000)
  setFmt(shSurat, hSurat, 'tanggal_terbit', 5000, 'dd/mm/yyyy');
  setFmt(shSurat, hSurat, 'tanggal_mulai', 5000, 'dd/mm/yyyy');
  setFmt(shSurat, hSurat, 'tanggal_selesai', 5000, 'dd/mm/yyyy');

  // Data validation dropdowns
  var buildListRule = function (values) {
    return SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(true).build();
  };

  setRule(shSurat, hSurat, 'satuan_hari', 5000, buildListRule(['kerja', 'kalender']));
  setRule(shSurat, hSurat, 'sumber_input', 5000, buildListRule(['pdf', 'manual', 'impor']));
  setRule(shSurat, hSurat, 'is_deleted', 5000, buildListRule(['TRUE', 'FALSE']));

  setRule(shPeg, hPeg, 'jenis_id', 5000, buildListRule(['NIP', 'NIK']));
  setRule(shPeg, hPeg, 'aktif', 5000, buildListRule(['TRUE', 'FALSE']));

  var pdColIdx = hUnit.indexOf('perangkat_daerah');
  if (pdColIdx >= 0) {
    var pdLetter = colIndexToLetter_(pdColIdx + 1);
    var pdRange = shUnit.getRange(pdLetter + '2:' + pdLetter + '200');
    var pdRule = SpreadsheetApp.newDataValidation().requireValueInRange(pdRange, true).setAllowInvalid(true).build();
    setRule(shPeg, hPeg, 'perangkat_daerah', 5000, pdRule);
  }

  var ukColIdx = hUnit.indexOf('unit_kerja');
  if (ukColIdx >= 0) {
    var ukLetter = colIndexToLetter_(ukColIdx + 1);
    var ukRange = shUnit.getRange(ukLetter + '2:' + ukLetter + '200');
    var ukRule = SpreadsheetApp.newDataValidation().requireValueInRange(ukRange, true).setAllowInvalid(true).build();
    setRule(shPeg, hPeg, 'unit_kerja', 5000, ukRule);
    setRule(shSurat, hSurat, 'unit_kerja', 5000, ukRule);
  }

  setRule(shUnit, hUnit, 'aktif', 200, buildListRule(['TRUE', 'FALSE']));

  var shKet = ss.getSheetByName(SHEET_NAMES.KETIDAKHADIRAN);
  var shLibur = ss.getSheetByName(SHEET_NAMES.HARI_LIBUR);
  var shUji = ss.getSheetByName(SHEET_NAMES.UJI_PEMBAYARAN);

  shKet.getRange(2, HEADERS.ketidakhadiran.indexOf('id_pegawai') + 1, 5000, 1).setNumberFormat('@');
  shKet.getRange(2, HEADERS.ketidakhadiran.indexOf('tanggal_mulai') + 1, 5000, 1).setNumberFormat('dd/mm/yyyy');
  shKet.getRange(2, HEADERS.ketidakhadiran.indexOf('tanggal_selesai') + 1, 5000, 1).setNumberFormat('dd/mm/yyyy');
  shKet.getRange(2, HEADERS.ketidakhadiran.indexOf('kategori') + 1, 5000, 1).setDataValidation(buildListRule(['cuti', 'dinas_luar']));

  shLibur.getRange(2, HEADERS.hari_libur.indexOf('tanggal') + 1, 1000, 1).setNumberFormat('dd/mm/yyyy');
  shLibur.getRange(2, HEADERS.hari_libur.indexOf('jenis') + 1, 1000, 1).setDataValidation(buildListRule(['libur_nasional', 'cuti_bersama']));

  shUji.getRange(2, HEADERS.uji_pembayaran.indexOf('tanggal_bayar') + 1, 5000, 1).setNumberFormat('dd/mm/yyyy');
  shUji.getRange(2, HEADERS.uji_pembayaran.indexOf('status') + 1, 5000, 1).setDataValidation(buildListRule(['draft', 'dibayar']));

  Logger.log('Setup selesai. Spreadsheet siap digunakan (tanpa penyimpanan Google Drive).');
}
