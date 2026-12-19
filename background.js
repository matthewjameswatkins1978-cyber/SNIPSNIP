import { CAPTURE_MIN_INTERVAL_MS, MSG } from './src/shared/constants.js';
import { isRestrictedUrl } from './src/shared/geometry.js';
import { cropDataUrl, pngToJpegDataUrl } from './src/shared/imaging.js';
import { getPreferences, putTempCapture } from './src/shared/storage.js';

const STATE_KEY = 'snipsnip_capture_state';
const LAST_CAPTURE_TS_KEY = 'snipsnip_last_capture_ts';
let offscreenCreatePromise = null;

async function getCaptureState() {
  const data = await chrome.storage.session.get(STATE_KEY);
  return data[STATE_KEY] || { status: 'idle', tabId: null };
}

async function setCaptureState(state) {
  await chrome.storage.session.set({ [STATE_KEY]: state });
}

async function ensureOverlay(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['src/content/overlay.js'],
  });
}

async function flashErrorBadge(text = '!') {
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color: '#B84A27' });
  setTimeout(() => {
    chrome.action.setBadgeText({ text: '' }).catch(() => {});
  }, 2500);
}

async function captureVisibleTabThrottled(windowId) {
  const tsData = await chrome.storage.session.get(LAST_CAPTURE_TS_KEY);
  const lastTs = tsData[LAST_CAPTURE_TS_KEY] || 0;
  const elapsed = Date.now() - lastTs;
  if (elapsed < CAPTURE_MIN_INTERVAL_MS) {
    await new Promise((r) => setTimeout(r, CAPTURE_MIN_INTERVAL_MS - elapsed));
  }

  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
    await chrome.storage.session.set({ [LAST_CAPTURE_TS_KEY]: Date.now() });
    return dataUrl;
  } catch (err) {
    if (String(err?.message || err).includes('MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND')) {
      await new Promise((r) => setTimeout(r, 600));
      const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
      await chrome.storage.session.set({ [LAST_CAPTURE_TS_KEY]: Date.now() });
      return dataUrl;
    }
    throw err;
  }
}

async function ensureOffscreenDocument() {
  const offscreenUrl = chrome.runtime.getURL('src/offscreen/offscreen.html');
  const existing = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [offscreenUrl],
  });
  if (existing.length > 0) return;

  if (!offscreenCreatePromise) {
    offscreenCreatePromise = chrome.offscreen
      .createDocument({
        url: 'src/offscreen/offscreen.html',
        reasons: ['CLIPBOARD'],
        justification: 'Fallback clipboard write for captured PNG screenshots',
      })
      .finally(() => {
        offscreenCreatePromise = null;
      });
  }
  await offscreenCreatePromise;
}

async function writePngToClipboard(tabId, pngDataUrl) {
  // Prefer focused-tab Clipboard API (reliable on HTTPS / localhost / 127.0.0.1).
  try {
    const tabResp = await chrome.tabs.sendMessage(tabId, {
      type: MSG.CONTENT_CLIPBOARD_WRITE,
      dataUrl: pngDataUrl,
    });
    if (tabResp?.ok) {
      return { ok: true, method: 'tab' };
    }
  } catch {
    // Fall through to offscreen fallback.
  }

  try {
    await ensureOffscreenDocument();
    const offResp = await chrome.runtime.sendMessage({
      type: MSG.OFFSCREEN_CLIPBOARD_WRITE,
      dataUrl: pngDataUrl,
    });
    if (offResp?.ok) {
      return { ok: true, method: 'offscreen' };
    }
    return { ok: false, error: offResp?.error || 'Offscreen clipboard write failed' };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

function makeFilename(ext) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `snipsnip-${stamp}.${ext}`;
}

async function finalizeCapture(tabId, pngDataUrl, meta) {
  const prefs = await getPreferences();
  let copied = false;
  let saved = false;
  let copyError = null;

  if (prefs.autoCopy) {
    const clipRes = await writePngToClipboard(tabId, pngDataUrl);
    copied = clipRes.ok;
    copyError = clipRes.error || null;
  }

  if (prefs.autoSave) {
    const ext = prefs.defaultFormat === 'jpeg' ? 'jpg' : 'png';
    const saveUrl = ext === 'jpg' ? await pngToJpegDataUrl(pngDataUrl) : pngDataUrl;
    await chrome.downloads.download({
      url: saveUrl,
      filename: makeFilename(ext),
      saveAs: false,
    });
    saved = true;
  }

  if (prefs.autoOpenEditor) {
    const captureId = await putTempCapture(pngDataUrl, meta);
    await chrome.tabs.create({
      url: chrome.runtime.getURL(`src/editor/editor.html?id=${encodeURIComponent(captureId)}`),
    });
    return;
  }

  if (prefs.showConfirmation) {
    let text = 'Captured!';
    let isError = false;
    if (prefs.autoCopy && !copied) {
      text = `Copy failed${copyError ? `: ${copyError}` : ''}`;
      isError = true;
    } else if (copied && saved) {
      text = 'Copied & saved!';
    } else if (copied) {
      text = 'Copied!';
    } else if (saved) {
      text = 'Saved!';
    }

    const captureId = await putTempCapture(pngDataUrl, meta);
    await chrome.tabs.sendMessage(tabId, {
      type: MSG.SHOW_TOAST,
      text,
      isError,
      captureId,
    }).catch(() => {});
  }
}

async function startAreaCapture(tab) {
  if (!tab?.id || isRestrictedUrl(tab.url)) {
    await flashErrorBadge('!');
    return;
  }

  const current = await getCaptureState();
  if (current.status === 'capturing') return;

  await setCaptureState({ status: 'selecting', tabId: tab.id });
  try {
    await ensureOverlay(tab.id);
    await chrome.tabs.sendMessage(tab.id, { type: MSG.START_AREA_SELECT });
  } catch {
    await setCaptureState({ status: 'idle', tabId: null });
    await flashErrorBadge('!');
  }
}

chrome.action.onClicked.addListener(async (tab) => {
  await startAreaCapture(tab);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'capture-area') {
    const targetTab = tab || (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    await startAreaCapture(targetTab);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === MSG.AREA_CANCELLED) {
    (async () => {
      await setCaptureState({ status: 'idle', tabId: null });
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message.type === MSG.AREA_SELECTED) {
    (async () => {
      const tab = sender.tab;
      if (!tab?.id) {
        await setCaptureState({ status: 'idle', tabId: null });
        sendResponse({ ok: false });
        return;
      }

      await setCaptureState({ status: 'capturing', tabId: tab.id });
      try {
        const rawDataUrl = await captureVisibleTabThrottled(tab.windowId);
        // Use window.innerWidth/innerHeight (full visible layout viewport including scrollbars,
        // matching captureVisibleTab's bitmap bounds).
        const cropped = await cropDataUrl(
          rawDataUrl,
          message.rect,
          message.viewportWidth,
          message.viewportHeight,
        );
        await finalizeCapture(tab.id, cropped.dataUrl, {
          mode: 'area',
          width: cropped.width,
          height: cropped.height,
        });
        sendResponse({ ok: true, width: cropped.width, height: cropped.height });
      } catch (err) {
        await flashErrorBadge('!');
        await chrome.tabs.sendMessage(tab.id, {
          type: MSG.SHOW_TOAST,
          text: `Capture failed: ${err?.message || err}`,
          isError: true,
        }).catch(() => {});
        sendResponse({ ok: false, error: err?.message || String(err) });
      } finally {
        await setCaptureState({ status: 'idle', tabId: null });
      }
    })();
    return true;
  }

  if (message.type === MSG.OPEN_EDITOR_CAPTURE) {
    (async () => {
      await chrome.tabs.create({
        url: chrome.runtime.getURL(`src/editor/editor.html?id=${encodeURIComponent(message.captureId)}`),
      });
      sendResponse({ ok: true });
    })();
    return true;
  }

  return false;
});
