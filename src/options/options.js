import { getPreferences, setPreferences } from '../shared/storage.js';

const BOOL_KEYS = ['autoCopy', 'autoSave', 'autoOpenEditor', 'showConfirmation'];
const formatSelect = document.getElementById('defaultFormat');
const statusEl = document.getElementById('save-status');

function flashSaved() {
  statusEl.textContent = 'Saved';
  setTimeout(() => {
    if (statusEl.textContent === 'Saved') statusEl.textContent = '';
  }, 1400);
}

async function init() {
  const prefs = await getPreferences();

  for (const key of BOOL_KEYS) {
    const el = document.getElementById(key);
    el.checked = Boolean(prefs[key]);
    el.addEventListener('change', async () => {
      await setPreferences({ [key]: el.checked });
      flashSaved();
    });
  }

  formatSelect.value = prefs.defaultFormat === 'jpeg' ? 'jpeg' : 'png';
  formatSelect.addEventListener('change', async () => {
    await setPreferences({ defaultFormat: formatSelect.value });
    flashSaved();
  });
}

init();
