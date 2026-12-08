// Every localStorage key the app uses. No side effects: safe to import anywhere,
// also in Node. Existing keys never change (a real save lives under them).

export const DEFAULT_COURSE = 'neurobiologie';
export const COURSE_ID_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;

export const KEYS = {
  wallet: 'microbioCoinsV1', garden: 'microbioBirdsV1', gardenBackup: 'microbioBirdsV1-backup',
  course: 'nq:course', labelMode: 'neuroLabelMode', cloud: 'neuroCloudV1', cloudBackup: 'neuroCloudBackupV1',
};

// neurobiologie keeps the keys from before there were courses
const DEFAULT_SRS = 'neuroQuizV1';
const DEFAULT_PREFS = 'neuroQuizPrefs';
const SRS_PREFIX = 'nq:srs:';
const PREFS_PREFIX = 'nq:prefs:';

export function srsKey(courseId) {
  return courseId === DEFAULT_COURSE ? DEFAULT_SRS : SRS_PREFIX + courseId;
}
export function prefsKey(courseId) {
  return courseId === DEFAULT_COURSE ? DEFAULT_PREFS : PREFS_PREFIX + courseId;
}

// 'neuroQuizV1' → 'neurobiologie', 'nq:srs:<id>' → id; anything else → null
// (also microbioQuizV1, the old microbiology progress, which nobody touches).
export function courseIdOfSrsKey(key) {
  if (key === DEFAULT_SRS) return DEFAULT_COURSE;
  if (typeof key !== 'string' || !key.startsWith(SRS_PREFIX)) return null;
  const id = key.slice(SRS_PREFIX.length);
  return COURSE_ID_RE.test(id) && id !== DEFAULT_COURSE ? id : null;
}

// Course ids that have an SRS key in storage (neurobiologie too, when
// neuroQuizV1 exists), sorted. Enumerates the storage, not the registry.
export function listSrsCourseIds(storage = globalThis.localStorage) {
  const out = new Set();
  try {
    for (let i = 0; i < storage.length; i++) {
      const id = courseIdOfSrsKey(storage.key(i));
      if (id) out.add(id);
    }
  } catch (e) { }
  return [...out].sort();
}
