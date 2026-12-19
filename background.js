import { CAPTURE_MIN_INTERVAL_MS, MSG } from './src/shared/constants.js';
import { computeFullPageStitchPlan, isRestrictedUrl } from './src/shared/geometry.js';
import { cropDataUrl, pngToJpegDataUrl, stitchTiles } from './src/shared/imaging.js';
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

async function captureVisiblePage(tab) {
  if (!tab?.id || isRestrictedUrl(tab.url)) {
    await flashErrorBadge('!');
    return;
  }

  const current = await getCaptureState();
  if (current.status === 'capturing') return;

  await setCaptureState({ status: 'capturing', tabId: tab.id });
  try {
    await ensureOverlay(tab.id);
    const pngDataUrl = await captureVisibleTabThrottled(tab.windowId);
    await finalizeCapture(tab.id, pngDataUrl, { mode: 'visible' });
  } catch (err) {
    await flashErrorBadge('!');
    await chrome.tabs.sendMessage(tab.id, {
      type: MSG.SHOW_TOAST,
      text: `Capture failed: ${err?.message || err}`,
      isError: true,
    }).catch(() => {});
  } finally {
    await setCaptureState({ status: 'idle', tabId: null });
  }
}

async function captureFullPage(tab) {
  if (!tab?.id || isRestrictedUrl(tab.url)) {
    await flashErrorBadge('!');
    return;
  }

  const current = await getCaptureState();
  if (current.status === 'capturing') return;

  await setCaptureState({ status: 'capturing', tabId: tab.id });

  let aborted = false;
  let abortReason = '';
  let tabRemoved = false;

  const onActivated = (info) => {
    if (info.tabId !== tab.id) {
      aborted = true;
      abortReason = 'Tab changed during full-page capture';
    }
  };
  const onRemoved = (closedTabId) => {
    if (closedTabId === tab.id) {
      aborted = true;
      tabRemoved = true;
      abortReason = 'Tab closed during capture';
    }
  };
  const onUpdated = (updatedTabId, changeInfo) => {
    if (updatedTabId === tab.id && changeInfo.url) {
      aborted = true;
      abortReason = 'Page navigated during capture';
    }
  };

  chrome.tabs.onActivated.addListener(onActivated);
  chrome.tabs.onRemoved.addListener(onRemoved);
  chrome.tabs.onUpdated.addListener(onUpdated);

  try {
    await ensureOverlay(tab.id);
    const metrics = await chrome.tabs.sendMessage(tab.id, { type: MSG.FULLPAGE_PREPARE });
    if (!metrics?.ok) throw new Error('Could not inspect page dimensions');

    // Tile 0 at scrollY = 0 with sticky/fixed elements visible.
    const firstTileUrl = await captureVisibleTabThrottled(tab.windowId);
    if (aborted) throw new Error(abortReason);

    const probeBitmap = await createImageBitmap(await (await fetch(firstTileUrl)).blob());
    const scaleX = probeBitmap.width / metrics.viewportWidth;
    const scaleY = probeBitmap.height / metrics.viewportHeight;
    probeBitmap.close();

    const plan = computeFullPageStitchPlan({
      totalWidth: metrics.totalWidth,
      totalHeight: metrics.totalHeight,
      viewportWidth: metrics.viewportWidth,
      viewportHeight: metrics.viewportHeight,
      scaleX,
      scaleY,
    });

    const tiles = [{ dataUrl: firstTileUrl }];
    for (let i = 1; i < plan.steps.length; i += 1) {
      if (aborted) throw new Error(abortReason);
      const step = plan.steps[i];
      await chrome.tabs.sendMessage(tab.id, {
        type: MSG.FULLPAGE_STEP,
        scrollY: step.scrollY,
        hideSticky: true,
      });
      if (aborted) throw new Error(abortReason);
      const tileUrl = await captureVisibleTabThrottled(tab.windowId);
      if (aborted) throw new Error(abortReason);
      tiles.push({ dataUrl: tileUrl });
    }

    await chrome.tabs.sendMessage(tab.id, { type: MSG.FULLPAGE_RESTORE }).catch(() => {});

    const stitched = await stitchTiles(
      tiles,
      metrics.totalWidth,
      metrics.totalHeight,
      metrics.viewportWidth,
      metrics.viewportHeight,
    );

    await finalizeCapture(tab.id, stitched.dataUrl, {
      mode: 'full',
      width: stitched.width,
      height: stitched.height,
      truncated: stitched.truncated,
    });

    if (stitched.truncated) {
      await chrome.tabs.sendMessage(tab.id, {
        type: MSG.SHOW_TOAST,
        text: 'Copied (long page capped at safe canvas limit)',
        isError: false,
      }).catch(() => {});
    }
  } catch (err) {
    await flashErrorBadge('!');
    if (!tabRemoved) {
      await chrome.tabs.sendMessage(tab.id, { type: MSG.FULLPAGE_RESTORE }).catch(() => {});
      await chrome.tabs.sendMessage(tab.id, {
        type: MSG.SHOW_TOAST,
        text: err?.message || 'Full-page capture failed',
        isError: true,
      }).catch(() => {});
    }
  } finally {
    chrome.tabs.onActivated.removeListener(onActivated);
    chrome.tabs.onRemoved.removeListener(onRemoved);
    chrome.tabs.onUpdated.removeListener(onUpdated);
    if (!tabRemoved) {
      await chrome.tabs.sendMessage(tab.id, { type: MSG.FULLPAGE_RESTORE }).catch(() => {});
    }
    await setCaptureState({ status: 'idle', tabId: null });
  }
}

async function setupContextMenus() {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: 'snip-area',
    title: 'Snip selected area',
    contexts: ['page', 'selection', 'image', 'link'],
  });
  chrome.contextMenus.create({
    id: 'snip-visible',
    title: 'Snip visible webpage',
    contexts: ['page', 'selection', 'image', 'link'],
  });
  chrome.contextMenus.create({
    id: 'snip-full',
    title: 'Snip full webpage',
    contexts: ['page', 'selection', 'image', 'link'],
  });
  chrome.contextMenus.create({
    id: 'snip-sep',
    type: 'separator',
    contexts: ['page', 'selection', 'image', 'link'],
  });
  chrome.contextMenus.create({
    id: 'snip-options',
    title: 'SNIPSNIP Preferences',
    contexts: ['page', 'selection', 'image', 'link'],
  });
}

chrome.runtime.onInstalled.addListener(() => {
  setupContextMenus().catch(() => {});
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'snip-area') await startAreaCapture(tab);
  else if (info.menuItemId === 'snip-visible') await captureVisiblePage(tab);
  else if (info.menuItemId === 'snip-full') await captureFullPage(tab);
  else if (info.menuItemId === 'snip-options') await chrome.runtime.openOptionsPage();
});

chrome.action.onClicked.addListener(async (tab) => {
  await startAreaCapture(tab);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  const targetTab = tab || (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
  if (command === 'capture-area') await startAreaCapture(targetTab);
  else if (command === 'capture-visible') await captureVisiblePage(targetTab);
  else if (command === 'capture-full') await captureFullPage(targetTab);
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

  if (message.type === MSG.REQUEST_VISIBLE_CAPTURE) {
    (async () => {
      const tab = sender.tab;
      await setCaptureState({ status: 'idle', tabId: null });
      if (tab) await captureVisiblePage(tab);
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message.type === MSG.REQUEST_FULL_CAPTURE) {
    (async () => {
      const tab = sender.tab;
      await setCaptureState({ status: 'idle', tabId: null });
      if (tab) await captureFullPage(tab);
      sendResponse({ ok: true });
    })();
    return true;
  }

  return false;
});
