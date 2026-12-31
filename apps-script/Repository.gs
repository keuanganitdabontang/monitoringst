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

function ensureSheet_(name) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    var headers = HEADERS[name];
    if (headers && headers.length > 0) {
      sheet
        .getRange(1, 1, 1, headers.length)
        .setValues([headers])
        .setFontWeight('bold')
        .setBackground('#0F2942')
        .setFontColor('#FFFFFF');
    }
    sheet.setFrozenRows(1);

    if (name === SHEET_NAMES.KETIDAKHADIRAN) {
      sheet.getRange(2, HEADERS.ketidakhadiran.indexOf('id_pegawai') + 1, 5000, 1).setNumberFormat('@');
      sheet.getRange(2, HEADERS.ketidakhadiran.indexOf('tanggal_mulai') + 1, 5000, 1).setNumberFormat('dd/mm/yyyy');
      sheet.getRange(2, HEADERS.ketidakhadiran.indexOf('tanggal_selesai') + 1, 5000, 1).setNumberFormat('dd/mm/yyyy');
    } else if (name === SHEET_NAMES.HARI_LIBUR) {
      sheet.getRange(2, HEADERS.hari_libur.indexOf('tanggal') + 1, 1000, 1).setNumberFormat('dd/mm/yyyy');
    } else if (name === SHEET_NAMES.UJI_PEMBAYARAN) {
      sheet.getRange(2, HEADERS.uji_pembayaran.indexOf('tanggal_bayar') + 1, 5000, 1).setNumberFormat('dd/mm/yyyy');
    }
  }
  return sheet;
}

function getEffectiveHeaders_(sheet, sheetName, autoAppendMissing) {
  var lastCol = sheet.getLastColumn();
  var headers = [];
  if (lastCol >= 1) {
    headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h || '').trim();
    });
  }
  var hasAny = headers.some(function (h) {
    return h !== '';
  });
  var expected = HEADERS[sheetName] || [];
  if (!hasAny && expected.length > 0) {
    sheet
      .getRange(1, 1, 1, expected.length)
      .setValues([expected])
      .setFontWeight('bold')
      .setBackground('#0F2942')
      .setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
    return expected.slice();
  }

  if (autoAppendMissing && expected.length > 0) {
    var missing = [];
    if (sheetName === SHEET_NAMES.PEGAWAI) {
      if (headers.indexOf('perangkat_daerah') < 0 && headers.indexOf('unit') < 0) {
        missing.push('perangkat_daerah');
      }
      if (headers.indexOf('unit_kerja') < 0) {
        missing.push('unit_kerja');
      }
    } else if (sheetName === SHEET_NAMES.REF_UNIT) {
      if (headers.indexOf('perangkat_daerah') < 0) {
        missing.push('perangkat_daerah');
      }
      if (headers.indexOf('unit_kerja') < 0 && headers.indexOf('nama_unit') < 0) {
        missing.push('unit_kerja');
      }
    } else if (sheetName === SHEET_NAMES.SURAT) {
      if (headers.indexOf('unit_kerja') < 0) {
        missing.push('unit_kerja');
      }
    }

    if (missing.length > 0) {
      var startCol = headers.length + 1;
      sheet
        .getRange(1, startCol, 1, missing.length)
        .setValues([missing])
        .setFontWeight('bold')
        .setBackground('#0F2942')
        .setFontColor('#FFFFFF');
      headers = headers.concat(missing);
    }
  }

  return headers;
}

function resolveWriteValue_(sheetName, headerName, obj) {
  if (sheetName === SHEET_NAMES.PEGAWAI && headerName === 'unit') {
    var pdVal = obj.perangkat_daerah !== undefined ? obj.perangkat_daerah : obj.unit;
    return pdVal === undefined || pdVal === null ? '' : pdVal;
  }
  if (sheetName === SHEET_NAMES.REF_UNIT && headerName === 'nama_unit') {
    var ukVal = obj.unit_kerja !== undefined ? obj.unit_kerja : obj.nama_unit;
    return ukVal === undefined || ukVal === null ? '' : ukVal;
  }
  var val = obj[headerName];
  return val === undefined || val === null ? '' : val;
}

function readSheetObjects_(sheetName, autoCreate) {
  var sheet = autoCreate ? ensureSheet_(sheetName) : getSheet_(sheetName);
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

    // Normalisasi alias kolom lama agar kode selalu konsisten
    if (sheetName === SHEET_NAMES.PEGAWAI) {
      if ((obj.perangkat_daerah === '' || obj.perangkat_daerah === undefined) && obj.unit !== undefined && obj.unit !== '') {
        obj.perangkat_daerah = obj.unit;
      }
      if (obj.perangkat_daerah === undefined) obj.perangkat_daerah = '';
      if (obj.unit_kerja === undefined) obj.unit_kerja = '';
    } else if (sheetName === SHEET_NAMES.REF_UNIT) {
      if ((obj.unit_kerja === '' || obj.unit_kerja === undefined) && obj.nama_unit !== undefined && obj.nama_unit !== '') {
        obj.unit_kerja = obj.nama_unit;
      }
      if (obj.perangkat_daerah === undefined) obj.perangkat_daerah = '';
      if (obj.unit_kerja === undefined) obj.unit_kerja = '';
    } else if (sheetName === SHEET_NAMES.SURAT) {
      if (obj.unit_kerja === undefined) obj.unit_kerja = '';
    }

    result.push(obj);
  }
  return result;
}

function appendObjectRow_(sheetName, obj, textColumns, dateColumns) {
  var sheet = ensureSheet_(sheetName);
  var headers = getEffectiveHeaders_(sheet, sheetName, true);
  var targetRow = sheet.getLastRow() + 1;
  var dateColSet = {};
  if (dateColumns && dateColumns.length > 0) {
    dateColumns.forEach(function (colName) {
      dateColSet[colName] = true;
    });
  }

  var rowValues = headers.map(function (h) {
    var val = resolveWriteValue_(sheetName, h, obj);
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
  var sheet = ensureSheet_(sheetName);
  var headers = getEffectiveHeaders_(sheet, sheetName, true);
  var dateColSet = {};
  if (dateColumns && dateColumns.length > 0) {
    dateColumns.forEach(function (colName) {
      dateColSet[colName] = true;
    });
  }

  var rowValues = headers.map(function (h) {
    var val = resolveWriteValue_(sheetName, h, obj);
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

function deleteObjectRow_(sheetName, rowNumber) {
  var sheet = ensureSheet_(sheetName);
  if (rowNumber >= 2 && rowNumber <= sheet.getLastRow()) {
    sheet.deleteRow(rowNumber);
  }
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
