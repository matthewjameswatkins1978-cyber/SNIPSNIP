/** Default user preferences (no persistent screenshot storage, no telemetry). */
export const DEFAULT_PREFS = Object.freeze({
  autoCopy: true,
  autoSave: false,
  autoOpenEditor: false,
  showConfirmation: true,
  defaultFormat: 'png',
});

/** Minimum interval (ms) between chrome.tabs.captureVisibleTab calls (Chrome quota: 2/sec). */
export const CAPTURE_MIN_INTERVAL_MS = 550;

/** Safe Canvas 2D limits to prevent OOM on ultra-tall pages. */
export const MAX_CANVAS_DIMENSION = 16384;
export const MAX_CANVAS_AREA = 64_000_000;

/** Restricted URL prefixes where Chrome forbids content-script injection. */
export const RESTRICTED_URL_PREFIXES = Object.freeze([
  'chrome://',
  'chrome-extension://',
  'edge://',
  'about:',
  'devtools://',
  'view-source:',
  'https://chrome.google.com/webstore',
  'https://chromewebstore.google.com',
]);

/** Internal message types shared between service worker, content overlay, offscreen, and editor. */
export const MSG = Object.freeze({
  START_AREA_SELECT: 'snipsnip:start-area-select',
  AREA_SELECTED: 'snipsnip:area-selected',
  AREA_CANCELLED: 'snipsnip:area-cancelled',
  CONTENT_CLIPBOARD_WRITE: 'snipsnip:content-clipboard-write',
  OFFSCREEN_CLIPBOARD_WRITE: 'snipsnip:offscreen-clipboard-write',
  SHOW_TOAST: 'snipsnip:show-toast',
  OPEN_EDITOR_CAPTURE: 'snipsnip:open-editor-capture',
  FULLPAGE_PREPARE: 'snipsnip:fullpage-prepare',
  FULLPAGE_STEP: 'snipsnip:fullpage-step',
  FULLPAGE_RESTORE: 'snipsnip:fullpage-restore',
  REQUEST_VISIBLE_CAPTURE: 'snipsnip:request-visible-capture',
  REQUEST_FULL_CAPTURE: 'snipsnip:request-full-capture',
});
