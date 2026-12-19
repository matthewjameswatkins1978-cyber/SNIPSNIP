import { normalizeRect } from '../shared/geometry.js';
import { takeTempCapture } from '../shared/storage.js';
import { applyOpaqueRedaction, applyPixelBlur } from './redaction.js';

const mainCanvas = document.getElementById('main-canvas');
const previewCanvas = document.getElementById('preview-canvas');
const mainCtx = mainCanvas.getContext('2d', { willReadFrequently: true });
const previewCtx = previewCanvas.getContext('2d');
const textInput = document.getElementById('text-input');
const statusMsg = document.getElementById('status-msg');
const dimLabel = document.getElementById('dim-label');
const emptyState = document.getElementById('empty-state');
const canvasWrap = document.getElementById('canvas-wrap');
const btnUndo = document.getElementById('btn-undo');
const btnRedo = document.getElementById('btn-redo');
const strokeInput = document.getElementById('stroke-width');

let currentTool = 'arrow';
let currentColor = '#B84A27';
let strokeWidth = 4;

const MAX_HISTORY = 25;
let history = [];
let historyIndex = -1;

let drawing = false;
let startPt = { x: 0, y: 0 };
let freehandPts = [];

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
  previewCanvas.width = snap.width;
  previewCanvas.height = snap.height;
  mainCtx.putImageData(snap.imageData, 0, 0);
  historyIndex = index;
  updateDimensionsLabel();
  updateUndoButtons();
}

function toCanvasCoords(clientX, clientY) {
  const rect = previewCanvas.getBoundingClientRect();
  const scaleX = previewCanvas.width / rect.width;
  const scaleY = previewCanvas.height / rect.height;
  return {
    x: Math.max(0, Math.min(previewCanvas.width, (clientX - rect.left) * scaleX)),
    y: Math.max(0, Math.min(previewCanvas.height, (clientY - rect.top) * scaleY)),
  };
}

function drawArrow(ctx, from, to, width, color) {
  const headLen = Math.max(12, width * 3.5);
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - headLen * Math.cos(angle - Math.PI / 6), to.y - headLen * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(to.x - headLen * Math.cos(angle + Math.PI / 6), to.y - headLen * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawShape(ctx, tool, from, to, width, color) {
  const r = normalizeRect(from.x, from.y, to.x, to.y);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (tool === 'rect') {
    ctx.strokeRect(r.x, r.y, r.width, r.height);
  } else if (tool === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (tool === 'redact') {
    ctx.fillStyle = '#111317';
    ctx.fillRect(r.x, r.y, r.width, r.height);
  } else if (tool === 'blur' || tool === 'crop') {
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#1E4E8C';
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x, r.y, r.width, r.height);
  }
  ctx.restore();
}

function drawPath(ctx, pts, width, color, isHighlight) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = isHighlight ? width * 4 : width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = isHighlight ? 0.35 : 1;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.stroke();
  ctx.restore();
}

function commitTextAt(pt, text) {
  if (!text.trim()) return;
  mainCtx.save();
  mainCtx.fillStyle = currentColor;
  const fontSize = Math.max(16, strokeWidth * 4);
  mainCtx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  mainCtx.textBaseline = 'top';
  mainCtx.fillText(text, pt.x, pt.y);
  mainCtx.restore();
  pushSnapshot();
}

previewCanvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !mainCanvas.width) return;

  const pt = toCanvasCoords(e.clientX, e.clientY);

  if (currentTool === 'text') {
    const rect = previewCanvas.getBoundingClientRect();
    textInput.style.left = `${e.clientX - rect.left}px`;
    textInput.style.top = `${e.clientY - rect.top}px`;
    textInput.value = '';
    textInput.classList.remove('hidden');
    textInput.dataset.cx = String(pt.x);
    textInput.dataset.cy = String(pt.y);
    textInput.focus();
    return;
  }

  drawing = true;
  startPt = pt;
  freehandPts = [pt];
  previewCanvas.setPointerCapture(e.pointerId);
});

previewCanvas.addEventListener('pointermove', (e) => {
  if (!drawing) return;
  const pt = toCanvasCoords(e.clientX, e.clientY);
  previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);

  if (currentTool === 'pen' || currentTool === 'highlighter') {
    freehandPts.push(pt);
    drawPath(previewCtx, freehandPts, strokeWidth, currentColor, currentTool === 'highlighter');
  } else if (currentTool === 'arrow') {
    drawArrow(previewCtx, startPt, pt, strokeWidth, currentColor);
  } else {
    drawShape(previewCtx, currentTool, startPt, pt, strokeWidth, currentColor);
  }
});

previewCanvas.addEventListener('pointerup', (e) => {
  if (!drawing) return;
  drawing = false;
  const pt = toCanvasCoords(e.clientX, e.clientY);
  previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);

  const r = normalizeRect(startPt.x, startPt.y, pt.x, pt.y);

  if (currentTool === 'pen' || currentTool === 'highlighter') {
    freehandPts.push(pt);
    drawPath(mainCtx, freehandPts, strokeWidth, currentColor, currentTool === 'highlighter');
    pushSnapshot();
  } else if (currentTool === 'arrow') {
    if (r.width >= 3 || r.height >= 3) {
      drawArrow(mainCtx, startPt, pt, strokeWidth, currentColor);
      pushSnapshot();
    }
  } else if (currentTool === 'rect' || currentTool === 'ellipse') {
    if (r.width >= 3 && r.height >= 3) {
      drawShape(mainCtx, currentTool, startPt, pt, strokeWidth, currentColor);
      pushSnapshot();
    }
  } else if (currentTool === 'redact') {
    if (r.width >= 3 && r.height >= 3) {
      const imgData = mainCtx.getImageData(0, 0, mainCanvas.width, mainCanvas.height);
      applyOpaqueRedaction(imgData, r);
      mainCtx.putImageData(imgData, 0, 0);
      pushSnapshot();
    }
  } else if (currentTool === 'blur') {
    if (r.width >= 4 && r.height >= 4) {
      const imgData = mainCtx.getImageData(0, 0, mainCanvas.width, mainCanvas.height);
      applyPixelBlur(imgData, r, Math.max(8, strokeWidth * 2));
      mainCtx.putImageData(imgData, 0, 0);
      pushSnapshot();
    }
  } else if (currentTool === 'crop') {
    if (r.width >= 8 && r.height >= 8) {
      const cx = Math.floor(r.x);
      const cy = Math.floor(r.y);
      const cw = Math.min(mainCanvas.width - cx, Math.round(r.width));
      const ch = Math.min(mainCanvas.height - cy, Math.round(r.height));
      if (cw > 0 && ch > 0) {
        const cropped = mainCtx.getImageData(cx, cy, cw, ch);
        mainCanvas.width = cw;
        mainCanvas.height = ch;
        previewCanvas.width = cw;
        previewCanvas.height = ch;
        mainCtx.putImageData(cropped, 0, 0);
        updateDimensionsLabel();
        pushSnapshot();
      }
    }
  }
});

textInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    const cx = Number(textInput.dataset.cx || 0);
    const cy = Number(textInput.dataset.cy || 0);
    commitTextAt({ x: cx, y: cy }, textInput.value);
    textInput.classList.add('hidden');
  } else if (e.key === 'Escape') {
    textInput.classList.add('hidden');
  }
});

document.querySelectorAll('.tool-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tool-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentTool = btn.dataset.tool;
  });
});

document.querySelectorAll('.swatch').forEach((sw) => {
  sw.addEventListener('click', () => {
    document.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
    sw.classList.add('active');
    currentColor = sw.dataset.color;
  });
});

strokeInput.addEventListener('input', () => {
  strokeWidth = Number(strokeInput.value);
});

btnUndo.addEventListener('click', () => {
  if (historyIndex > 0) restoreSnapshot(historyIndex - 1);
});

btnRedo.addEventListener('click', () => {
  if (historyIndex < history.length - 1) restoreSnapshot(historyIndex + 1);
});

window.addEventListener('keydown', (e) => {
  if (document.activeElement === textInput) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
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
    previewCanvas.width = img.naturalWidth;
    previewCanvas.height = img.naturalHeight;
    mainCtx.drawImage(img, 0, 0);
    updateDimensionsLabel();
    pushSnapshot();
  };
  img.src = capture.dataUrl;
}

init();
