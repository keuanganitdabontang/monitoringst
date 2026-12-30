/**
 * Setup.gs — Jalankan SEKALI secara manual oleh pemilik setelah Script Properties diisi.
 * Membuat sheet yang belum ada, mengatur format teks '@', dan memasang validasi dropdown.
 * File PDF surat tugas hanya dibaca di browser dan tidak disimpan ke Google Drive.
 */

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

  // Format teks '@' untuk kolom id_pegawai (baris 2..5000)
  var shPeg = ss.getSheetByName(SHEET_NAMES.PEGAWAI);
  var shPg = ss.getSheetByName(SHEET_NAMES.PENUGASAN);
  var shSurat = ss.getSheetByName(SHEET_NAMES.SURAT);
  var shUnit = ss.getSheetByName(SHEET_NAMES.REF_UNIT);

  shPeg.getRange(2, HEADERS.pegawai.indexOf('id_pegawai') + 1, 5000, 1).setNumberFormat('@');
  shPg.getRange(2, HEADERS.penugasan.indexOf('id_pegawai') + 1, 5000, 1).setNumberFormat('@');

  // Format tanggal dd/mm/yyyy untuk kolom tanggal surat_tugas (baris 2..5000)
  shSurat.getRange(2, HEADERS.surat_tugas.indexOf('tanggal_terbit') + 1, 5000, 1).setNumberFormat('dd/mm/yyyy');
  shSurat.getRange(2, HEADERS.surat_tugas.indexOf('tanggal_mulai') + 1, 5000, 1).setNumberFormat('dd/mm/yyyy');
  shSurat.getRange(2, HEADERS.surat_tugas.indexOf('tanggal_selesai') + 1, 5000, 1).setNumberFormat('dd/mm/yyyy');

  // Data validation dropdowns
  var buildListRule = function (values) {
    return SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(true).build();
  };

  shSurat.getRange(2, HEADERS.surat_tugas.indexOf('satuan_hari') + 1, 5000, 1).setDataValidation(buildListRule(['kerja', 'kalender']));
  shSurat.getRange(2, HEADERS.surat_tugas.indexOf('sumber_input') + 1, 5000, 1).setDataValidation(buildListRule(['pdf', 'manual', 'impor']));
  shSurat.getRange(2, HEADERS.surat_tugas.indexOf('is_deleted') + 1, 5000, 1).setDataValidation(buildListRule(['TRUE', 'FALSE']));

  shPeg.getRange(2, HEADERS.pegawai.indexOf('jenis_id') + 1, 5000, 1).setDataValidation(buildListRule(['NIP', 'NIK']));
  shPeg.getRange(2, HEADERS.pegawai.indexOf('aktif') + 1, 5000, 1).setDataValidation(buildListRule(['TRUE', 'FALSE']));
  var unitRange = shUnit.getRange('B2:B200');
  var unitRule = SpreadsheetApp.newDataValidation().requireValueInRange(unitRange, true).setAllowInvalid(true).build();
  shPeg.getRange(2, HEADERS.pegawai.indexOf('unit') + 1, 5000, 1).setDataValidation(unitRule);

  shUnit.getRange(2, HEADERS.ref_unit.indexOf('aktif') + 1, 200, 1).setDataValidation(buildListRule(['TRUE', 'FALSE']));

  Logger.log('Setup selesai. Spreadsheet siap digunakan (tanpa penyimpanan Google Drive).');
}
