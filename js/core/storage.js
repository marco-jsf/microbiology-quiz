// localStorage access that never throws. A failed write returns false and
// dispatches window 'save:failed' {key} (full or blocked storage).

const ls = () => globalThis.localStorage;

function reportFailure(key) {
  try {
    const w = globalThis.window;
    if (w && w.dispatchEvent && typeof CustomEvent === 'function') w.dispatchEvent(new CustomEvent('save:failed', { detail: { key } }));
  } catch (e) { }
}

export function readRaw(key) {
  try { return ls().getItem(key); } catch (e) { return null; }
}
export function writeRaw(key, str) {
  try { ls().setItem(key, String(str)); return true; } catch (e) { reportFailure(key); return false; }
}
export function removeKey(key) {
  try { ls().removeItem(key); } catch (e) { }
}
// Missing, unparsable or JSON null → fallback.
export function readJSON(key, fallback) {
  const s = readRaw(key);
  if (s == null) return fallback;
  try { const v = JSON.parse(s); return v ?? fallback; } catch (e) { return fallback; }
}
// Before `key` is overwritten: a stored string that is unreadable (by default:
// not a JSON object, e.g. truncated or hand-edited) is copied to '<key>-backup',
// unless that key already holds something, so it can be recovered by hand.
// → false only if that copy was needed and failed (then do not overwrite).
export function backupUnreadable(key, readable = isObjectJSON) {
  const s = readRaw(key);
  if (s == null || readable(s)) return true;
  if (readRaw(key + '-backup') != null) return true;
  return writeRaw(key + '-backup', s);
}
function isObjectJSON(s) {
  try { const v = JSON.parse(s); return !!v && typeof v === 'object' && !Array.isArray(v); } catch (e) { return false; }
}
export function writeJSON(key, value) {
  let s;
  try { s = JSON.stringify(value); } catch (e) { return false; }
  return writeRaw(key, s);
}
