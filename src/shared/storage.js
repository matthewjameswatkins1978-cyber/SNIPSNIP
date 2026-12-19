import { DEFAULT_PREFS } from './constants.js';

const PREFS_KEY = 'snipsnip_prefs';
const TEMP_PREFIX = 'snipsnip_tmp_';
const LAST_TEMP_ID_KEY = 'snipsnip_last_tmp_id';

/** Read user preferences merged with defaults. */
export async function getPreferences() {
  const result = await chrome.storage.local.get(PREFS_KEY);
  return { ...DEFAULT_PREFS, ...(result[PREFS_KEY] || {}) };
}

/** Persist partial preference updates. */
export async function setPreferences(partial) {
  const current = await getPreferences();
  const next = { ...current, ...partial };
  await chrome.storage.local.set({ [PREFS_KEY]: next });
  return next;
}

/**
 * Store a temporary capture in chrome.storage.session (cleared on browser close),
 * evicting any prior temporary capture so memory stays bounded.
 */
export async function putTempCapture(dataUrl, meta = {}) {
  const prev = await chrome.storage.session.get(LAST_TEMP_ID_KEY);
  const prevId = prev[LAST_TEMP_ID_KEY];
  if (prevId) {
    await chrome.storage.session.remove(`${TEMP_PREFIX}${prevId}`);
  }
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  await chrome.storage.session.set({
    [`${TEMP_PREFIX}${id}`]: { dataUrl, meta, createdAt: Date.now() },
    [LAST_TEMP_ID_KEY]: id,
  });
  return id;
}

/**
 * Read and immediately delete a temporary capture from chrome.storage.session.
 */
export async function takeTempCapture(id) {
  if (!id) return null;
  const key = `${TEMP_PREFIX}${id}`;
  const result = await chrome.storage.session.get(key);
  const entry = result[key] || null;
  if (entry) {
    await chrome.storage.session.remove(key);
  }
  return entry;
}
