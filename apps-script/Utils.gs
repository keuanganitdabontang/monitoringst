/**
 * Utils.gs — Utilitas normalisasi, tanggal Asia/Jakarta, hari aktif, dan respons JSON.
 */

function normalizeNomorSurat_(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ');
}

function validateIdPegawai_(raw) {
  return /^(\d{16}|\d{18})$/.test(String(raw || '').trim());
}

function detectJenisId_(raw) {
  var s = String(raw || '').trim();
  if (/^\d{18}$/.test(s)) return 'NIP';
  if (/^\d{16}$/.test(s)) return 'NIK';
  return '';
}

function maskIdentitas_(id) {
  var s = String(id || '').trim();
  if (s.length < 10) return s;
  return s.slice(0, 6) + '••••••' + s.slice(-4);
}

function isValidIsoDate_(iso) {
  var s = String(iso || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var parts = s.split('-');
  var y = Number(parts[0]);
  var m = Number(parts[1]);
  var d = Number(parts[2]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  var dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function formatDateIso_(val) {
  if (!val && val !== 0) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, CONSTANTS.TIMEZONE, 'yyyy-MM-dd');
  }
  var s = String(val).trim();
  if (isValidIsoDate_(s)) return s;
  var dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    var dd = ('0' + dmy[1]).slice(-2);
    var mm = ('0' + dmy[2]).slice(-2);
    var isoDmy = dmy[3] + '-' + mm + '-' + dd;
    if (isValidIsoDate_(isoDmy)) return isoDmy;
  }
  var m = s.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (m && isValidIsoDate_(m[1])) return m[1];
  return s;
}

function isoToSheetDate_(iso) {
  var normalized = formatDateIso_(iso);
  if (!isValidIsoDate_(normalized)) return null;
  var p = normalized.split('-');
  // 05:00 UTC = 12:00 WIB (aman dari pergeseran tanggal antar zona waktu)
  return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 5, 0, 0));
}

function formatDateDmy_(val) {
  var iso = formatDateIso_(val);
  if (!isValidIsoDate_(iso)) return String(val || '');
  var p = iso.split('-');
  return p[2] + '/' + p[1] + '/' + p[0];
}

function nowJakartaIso_() {
  return Utilities.formatDate(new Date(), CONSTANTS.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function isoToUtcDay_(iso) {
  var p = iso.split('-');
  return Math.floor(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) / 86400000);
}

function hitungHariAktif_(mulai, selesai, satuan) {
  if (!isValidIsoDate_(mulai) || !isValidIsoDate_(selesai)) return 0;
  var start = isoToUtcDay_(mulai);
  var end = isoToUtcDay_(selesai);
  if (end < start) return 0;
  if (satuan === 'kalender') return end - start + 1;
  var count = 0;
  for (var d = start; d <= end; d += 1) {
    var dow = (((d + 4) % 7) + 7) % 7;
    if (dow >= 1 && dow <= 5) count += 1;
  }
  return count;
}

function toBool_(val) {
  if (val === true) return true;
  if (val === false || val === null || val === undefined) return false;
  var s = String(val).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'ya' || s === 'yes';
}

function constantTimeEquals_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  var len = Math.max(sa.length, sb.length);
  var diff = sa.length ^ sb.length;
  for (var i = 0; i < len; i += 1) {
    var ca = i < sa.length ? sa.charCodeAt(i) : 0;
    var cb = i < sb.length ? sb.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function okResponse_(data) {
  return jsonResponse_({ ok: true, data: data });
}

function errResponse_(code, message, extra) {
  var error = { code: code, message: message };
  if (extra) {
    Object.keys(extra).forEach(function (k) {
      error[k] = extra[k];
    });
  }
  return jsonResponse_({ ok: false, error: error });
}

function base64UrlEncode_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g, '');
}

function base64UrlDecodeToString_(b64u) {
  var padded = b64u;
  while (padded.length % 4 !== 0) padded += '=';
  var bytes = Utilities.base64DecodeWebSafe(padded);
  return Utilities.newBlob(bytes).getDataAsString('UTF-8');
}
