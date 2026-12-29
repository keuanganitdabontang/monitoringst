/**
 * Auth.gs — Autentikasi PIN bersama + lockout global (5x salah -> 15 menit) + token HMAC-SHA256 (8 jam).
 */

function loadLockout_() {
  var cache = CacheService.getScriptCache();
  var raw = cache.get(CONSTANTS.LOCKOUT_KEY);
  if (!raw) return { attempts: 0, lockedUntil: 0 };
  try {
    return JSON.parse(raw);
  } catch (e) {
    return { attempts: 0, lockedUntil: 0 };
  }
}

function saveLockout_(state, ttlSec) {
  var cache = CacheService.getScriptCache();
  cache.put(CONSTANTS.LOCKOUT_KEY, JSON.stringify(state), ttlSec || CONSTANTS.LOCKOUT_DURATION_SEC);
}

function clearLockout_() {
  CacheService.getScriptCache().remove(CONSTANTS.LOCKOUT_KEY);
}

function signToken_(payloadObj) {
  var secret = getProp_('TOKEN_SECRET', true);
  var payloadStr = JSON.stringify(payloadObj);
  var payloadB64 = base64UrlEncode_(Utilities.newBlob(payloadStr).getBytes());
  var sigBytes = Utilities.computeHmacSha256Signature(payloadB64, secret);
  var sigB64 = base64UrlEncode_(sigBytes);
  return payloadB64 + '.' + sigB64;
}

function verifyToken_(token) {
  if (!token || typeof token !== 'string') return false;
  var parts = token.split('.');
  if (parts.length !== 2) return false;
  var secret;
  try {
    secret = getProp_('TOKEN_SECRET', true);
  } catch (e) {
    return false;
  }
  var payloadB64 = parts[0];
  var providedSig = parts[1];
  var expectedSig = base64UrlEncode_(Utilities.computeHmacSha256Signature(payloadB64, secret));
  if (!constantTimeEquals_(providedSig, expectedSig)) return false;

  try {
    var payload = JSON.parse(base64UrlDecodeToString_(payloadB64));
    if (!payload || typeof payload.exp !== 'number') return false;
    return Date.now() < payload.exp;
  } catch (e) {
    return false;
  }
}

function handleLogin_(pinInput) {
  var adminPin = getProp_('ADMIN_PIN', true);
  var now = Date.now();
  var lock = loadLockout_();

  if (lock.lockedUntil && lock.lockedUntil > now) {
    var minsLeft = Math.ceil((lock.lockedUntil - now) / 60000);
    return errResponse_(
      'LOCKED',
      'Terlalu banyak percobaan salah. Silakan coba lagi dalam ' + minsLeft + ' menit.'
    );
  }

  var provided = String(pinInput || '').trim();
  if (!constantTimeEquals_(provided, adminPin)) {
    var attempts = (lock.lockedUntil > 0 ? 0 : Number(lock.attempts || 0)) + 1;
    if (attempts >= CONSTANTS.LOCKOUT_MAX_ATTEMPTS) {
      saveLockout_(
        { attempts: attempts, lockedUntil: now + CONSTANTS.LOCKOUT_DURATION_SEC * 1000 },
        CONSTANTS.LOCKOUT_DURATION_SEC
      );
      return errResponse_(
        'LOCKED',
        'PIN salah 5 kali berturut-turut. Akses login dikunci selama 15 menit.'
      );
    }
    saveLockout_({ attempts: attempts, lockedUntil: 0 }, CONSTANTS.LOCKOUT_DURATION_SEC);
    return errResponse_(
      'INVALID_PIN',
      'PIN salah. Sisa percobaan: ' + (CONSTANTS.LOCKOUT_MAX_ATTEMPTS - attempts) + ' kali.'
    );
  }

  clearLockout_();
  var exp = now + CONSTANTS.TOKEN_TTL_MS;
  var token = signToken_({ iat: now, exp: exp, v: 1 });
  return okResponse_({ token: token, exp: exp });
}
