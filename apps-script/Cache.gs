/**
 * Cache.gs — Chunked CacheService (<= 90 KB per key, TTL 10 menit) + invalidasi bersih.
 */

function getCacheIndex_() {
  var raw = CacheService.getScriptCache().get(CONSTANTS.CACHE_INDEX_KEY);
  if (!raw) return [];
  try {
    var parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function saveCacheIndex_(keys) {
  CacheService.getScriptCache().put(
    CONSTANTS.CACHE_INDEX_KEY,
    JSON.stringify(keys),
    CONSTANTS.CACHE_TTL_SEC
  );
}

function getCachedJson_(baseKey) {
  var cache = CacheService.getScriptCache();
  var metaRaw = cache.get(baseKey + ':meta');
  if (!metaRaw) return null;
  try {
    var meta = JSON.parse(metaRaw);
    var count = Number(meta.chunks || 0);
    if (count <= 0) return null;
    var chunkKeys = [];
    for (var i = 0; i < count; i += 1) {
      chunkKeys.push(baseKey + ':' + i);
    }
    var parts = cache.getAll(chunkKeys);
    var combined = '';
    for (var j = 0; j < count; j += 1) {
      var piece = parts[chunkKeys[j]];
      if (piece === undefined || piece === null) return null;
      combined += piece;
    }
    return combined;
  } catch (e) {
    return null;
  }
}

function putCachedJson_(baseKey, jsonStr) {
  var cache = CacheService.getScriptCache();
  var size = CONSTANTS.CACHE_CHUNK_SIZE;
  var total = jsonStr.length;
  var count = Math.ceil(total / size);
  var batch = {};
  var keysToTrack = [baseKey + ':meta'];

  for (var i = 0; i < count; i += 1) {
    var ck = baseKey + ':' + i;
    batch[ck] = jsonStr.slice(i * size, (i + 1) * size);
    keysToTrack.push(ck);
  }
  batch[baseKey + ':meta'] = JSON.stringify({ chunks: count, ts: Date.now() });

  try {
    cache.putAll(batch, CONSTANTS.CACHE_TTL_SEC);
    var idx = getCacheIndex_();
    keysToTrack.forEach(function (k) {
      if (idx.indexOf(k) === -1) idx.push(k);
    });
    saveCacheIndex_(idx);
  } catch (e) {
    // Jika payload melampaui kuota sementara cache, lanjutkan tanpa gagal
  }
}

function invalidateDashboardCache_() {
  var cache = CacheService.getScriptCache();
  var idx = getCacheIndex_();
  if (idx.length > 0) {
    cache.removeAll(idx);
  }
  cache.remove(CONSTANTS.CACHE_INDEX_KEY);
}
