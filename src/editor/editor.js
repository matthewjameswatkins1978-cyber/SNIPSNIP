import { takeTempCapture } from '../shared/storage.js';

const mainCanvas = document.getElementById('main-canvas');
const mainCtx = mainCanvas.getContext('2d', { willReadFrequently: true });
const statusMsg = document.getElementById('status-msg');
const dimLabel = document.getElementById('dim-label');
const emptyState = document.getElementById('empty-state');
const canvasWrap = document.getElementById('canvas-wrap');
const btnUndo = document.getElementById('btn-undo');
const btnRedo = document.getElementById('btn-redo');

const MAX_HISTORY = 25;
let history = [];
let historyIndex = -1;

function setStatus(msg) {
  statusMsg.textContent = msg;
  if (msg) {
    setTimeout(() => {
      if (statusMsg.textContent === msg) statusMsg.textContent = '';
    }, 2400);
  }
}

function updateDimensionsLabel() {
  dimLabel.textContent = `${mainCanvas.width} × ${mainCanvas.height} px`;
}

function updateUndoButtons() {
  btnUndo.disabled = historyIndex <= 0;
  btnRedo.disabled = historyIndex >= history.length - 1;
}

function pushSnapshot() {
  const snap = {
    width: mainCanvas.width,
    height: mainCanvas.height,
    imageData: mainCtx.getImageData(0, 0, mainCanvas.width, mainCanvas.height),
  };
  history = history.slice(0, historyIndex + 1);
  history.push(snap);
  if (history.length > MAX_HISTORY) {
    history.shift();
  }
  historyIndex = history.length - 1;
  updateUndoButtons();
}

function restoreSnapshot(index) {
  const snap = history[index];
  if (!snap) return;
  mainCanvas.width = snap.width;
  mainCanvas.height = snap.height;
  mainCtx.putImageData(snap.imageData, 0, 0);
  historyIndex = index;
  updateDimensionsLabel();
  updateUndoButtons();
}

async function exitEditor() {
  try {
    if (chrome?.tabs?.getCurrent && chrome?.tabs?.remove) {
      const tab = await chrome.tabs.getCurrent();
      if (tab?.id) {
        await chrome.tabs.remove(tab.id);
        return;
      }
    }
  } catch {
    // Fall through to window.close().
  }
  window.close();
}

btnUndo.addEventListener('click', () => {
  if (historyIndex > 0) restoreSnapshot(historyIndex - 1);
});

btnRedo.addEventListener('click', () => {
  if (historyIndex < history.length - 1) restoreSnapshot(historyIndex + 1);
});

document.getElementById('btn-exit').addEventListener('click', () => {
  exitEditor();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    exitEditor();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) {
      if (historyIndex < history.length - 1) restoreSnapshot(historyIndex + 1);
    } else if (historyIndex > 0) {
      restoreSnapshot(historyIndex - 1);
    }
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    if (historyIndex < history.length - 1) restoreSnapshot(historyIndex + 1);
  }
});

document.getElementById('btn-copy').addEventListener('click', async () => {
  if (!mainCanvas.width) return;
  try {
    const blob = await new Promise((resolve) => mainCanvas.toBlob(resolve, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    setStatus('Copied!');
  } catch (err) {
    setStatus(`Copy failed: ${err?.message || err}`);
  }
});

function saveCanvasAs(mimeType, ext) {
  if (!mainCanvas.width) return;
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = mainCanvas.width;
  exportCanvas.height = mainCanvas.height;
  const ctx = exportCanvas.getContext('2d');
  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  }
  ctx.drawImage(mainCanvas, 0, 0);
  const url = exportCanvas.toDataURL(mimeType, 0.92);
  const a = document.createElement('a');
  a.href = url;
  a.download = `snipsnip-${Date.now()}.${ext}`;
  a.click();
  setStatus(`Saved ${ext.toUpperCase()}`);
}

document.getElementById('btn-save-png').addEventListener('click', () => saveCanvasAs('image/png', 'png'));
document.getElementById('btn-save-jpg').addEventListener('click', () => saveCanvasAs('image/jpeg', 'jpg'));

async function init() {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  const capture = await takeTempCapture(id);

  if (!capture?.dataUrl) {
    canvasWrap.classList.add('hidden');
    emptyState.classList.remove('hidden');
    return;
  }

  const img = new Image();
  img.onload = () => {
    mainCanvas.width = img.naturalWidth;
    mainCanvas.height = img.naturalHeight;
    mainCtx.drawImage(img, 0, 0);
    updateDimensionsLabel();
    pushSnapshot();
  };
  img.src = capture.dataUrl;
}

init();
