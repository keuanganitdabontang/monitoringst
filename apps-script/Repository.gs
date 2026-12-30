/**
 * Repository.gs — Lapisan baca/tulis Google Sheet dengan format teks '@' untuk id_pegawai.
 */

function getSheet_(name) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw new Error('Sheet tidak ditemukan: ' + name + '. Jalankan setup() terlebih dahulu.');
  }
  return sheet;
}

function readSheetObjects_(sheetName) {
  var sheet = getSheet_(sheetName);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];

  var expectedHeaders = HEADERS[sheetName];
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var result = [];

  for (var r = 0; r < values.length; r += 1) {
    var row = values[r];
    var isEmpty = row.every(function (v) {
      return v === '' || v === null || v === undefined;
    });
    if (isEmpty) continue;

    var obj = { _rowNumber: r + 2 };
    for (var c = 0; c < headerRow.length; c += 1) {
      var key = headerRow[c];
      if (!key) continue;
      obj[key] = row[c];
    }
    if (expectedHeaders) {
      expectedHeaders.forEach(function (hk) {
        if (obj[hk] === undefined) obj[hk] = '';
      });
    }
    result.push(obj);
  }
  return result;
}

function appendObjectRow_(sheetName, obj, textColumns, dateColumns) {
  var sheet = getSheet_(sheetName);
  var headers = HEADERS[sheetName];
  var targetRow = sheet.getLastRow() + 1;
  var dateColSet = {};
  if (dateColumns && dateColumns.length > 0) {
    dateColumns.forEach(function (colName) {
      dateColSet[colName] = true;
    });
  }

  var rowValues = headers.map(function (h) {
    var val = obj[h] === undefined || obj[h] === null ? '' : obj[h];
    if (dateColSet[h] && val !== '') {
      var sheetDt = isoToSheetDate_(val);
      if (sheetDt) return sheetDt;
    }
    return val;
  });

  if (textColumns && textColumns.length > 0) {
    textColumns.forEach(function (colName) {
      var idx = headers.indexOf(colName);
      if (idx >= 0) {
        sheet.getRange(targetRow, idx + 1).setNumberFormat('@');
      }
    });
  }
  if (dateColumns && dateColumns.length > 0) {
    dateColumns.forEach(function (colName) {
      var idx = headers.indexOf(colName);
      if (idx >= 0) {
        sheet.getRange(targetRow, idx + 1).setNumberFormat('dd/mm/yyyy');
      }
    });
  }
  sheet.getRange(targetRow, 1, 1, headers.length).setValues([rowValues]);
  return targetRow;
}

function updateObjectRow_(sheetName, rowNumber, obj, textColumns, dateColumns) {
  var sheet = getSheet_(sheetName);
  var headers = HEADERS[sheetName];
  var dateColSet = {};
  if (dateColumns && dateColumns.length > 0) {
    dateColumns.forEach(function (colName) {
      dateColSet[colName] = true;
    });
  }

  var rowValues = headers.map(function (h) {
    var val = obj[h] === undefined || obj[h] === null ? '' : obj[h];
    if (dateColSet[h] && val !== '') {
      var sheetDt = isoToSheetDate_(val);
      if (sheetDt) return sheetDt;
    }
    return val;
  });
  if (textColumns && textColumns.length > 0) {
    textColumns.forEach(function (colName) {
      var idx = headers.indexOf(colName);
      if (idx >= 0) {
        sheet.getRange(rowNumber, idx + 1).setNumberFormat('@');
      }
    });
  }
  if (dateColumns && dateColumns.length > 0) {
    dateColumns.forEach(function (colName) {
      var idx = headers.indexOf(colName);
      if (idx >= 0) {
        sheet.getRange(rowNumber, idx + 1).setNumberFormat('dd/mm/yyyy');
      }
    });
  }
  sheet.getRange(rowNumber, 1, 1, headers.length).setValues([rowValues]);
}

function replacePenugasanForSurat_(suratId, personilList, defaultJumlahHari) {
  var sheet = getSheet_(SHEET_NAMES.PENUGASAN);
  var lastRow = sheet.getLastRow();
  var headers = HEADERS.penugasan;
  var keptRows = [];

  if (lastRow >= 2) {
    var existing = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
    var suratIdIdx = headers.indexOf('surat_id');
    for (var i = 0; i < existing.length; i += 1) {
      if (String(existing[i][suratIdIdx]).trim() !== String(suratId).trim()) {
        keptRows.push(existing[i]);
      }
    }
  }

  var newRows = personilList.map(function (p, idx) {
    return [
      Utilities.getUuid(),
      String(suratId),
      String(p.id_pegawai || '').trim(),
      String(p.nama_snapshot || '').trim(),
      String(p.peran || 'Anggota').trim(),
      Number(p.jumlah_hari || defaultJumlahHari),
      Number(p.urutan || idx + 1),
    ];
  });

  var allRows = keptRows.concat(newRows);
  if (lastRow >= 2) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (allRows.length > 0) {
    var idPegCol = headers.indexOf('id_pegawai') + 1;
    // Pastikan format teks '@' agar 16/18 digit tidak menjadi notasi ilmiah!
    sheet.getRange(2, idPegCol, allRows.length, 1).setNumberFormat('@');
    sheet.getRange(2, 1, allRows.length, headers.length).setValues(allRows);
  }
}
