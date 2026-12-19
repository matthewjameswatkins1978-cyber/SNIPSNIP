import { MSG } from '../shared/constants.js';

async function writePngOffscreen(dataUrl) {
  try {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
      return { ok: false, error: 'Clipboard API unavailable in offscreen document' };
    }
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== MSG.OFFSCREEN_CLIPBOARD_WRITE) return false;

  (async () => {
    const result = await writePngOffscreen(message.dataUrl);
    sendResponse(result);
  })();
  return true;
});
