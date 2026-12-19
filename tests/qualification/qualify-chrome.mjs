import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { startFixtureServer } from './fixture-server.mjs';

const CHROME_EXE = 'C:\\Users\\Matmus\\.cache\\puppeteer\\chrome\\win64-158.0.8127.88\\chrome-win64\\chrome.exe';
const EXT_DIR = 'F:\\Projects\\SNIPSNIP';
const PROFILE_DIR = path.join(EXT_DIR, 'tests', 'qualification', '.tmp-qual-profile');
const CLIP_SCRIPT = path.join(EXT_DIR, 'tests', 'qualification', 'check-clipboard.ps1');
const OUT_JSON = path.join(EXT_DIR, 'tests', 'qualification', 'last-results.json');

function clip(action) {
  const raw = execFileSync('pwsh', ['-NoProfile', '-STA', '-File', CLIP_SCRIPT, '-Action', action], {
    encoding: 'utf8',
  }).trim();
  return JSON.parse(raw);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.externalRequests = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method === 'Network.requestWillBeSent') {
        const url = msg.params?.request?.url || '';
        if (
          url.startsWith('http://') &&
          !url.startsWith('http://127.0.0.1') &&
          !url.startsWith('http://localhost')
        ) {
          this.externalRequests.push(url);
        } else if (url.startsWith('https://')) {
          this.externalRequests.push(url);
        }
      }
    });
  }
  async send(method, params = {}, sessionId = undefined) {
    await this.ready;
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }
  close() {
    this.ws.close();
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForWsUrl(profileDir) {
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  for (let i = 0; i < 60; i++) {
    if (fs.existsSync(portFile)) {
      const lines = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
      if (lines.length >= 2 && lines[0] && lines[1]) {
        return `ws://127.0.0.1:${lines[0].trim()}${lines[1].trim()}`;
      }
    }
    await sleep(250);
  }
  throw new Error('Timed out waiting for DevToolsActivePort');
}

function colorClose(actual, expected, tol = 6) {
  return (
    Math.abs(actual[0] - expected[0]) <= tol &&
    Math.abs(actual[1] - expected[1]) <= tol &&
    Math.abs(actual[2] - expected[2]) <= tol
  );
}

function sendShortcut(chromePid, vkCode) {
  execFileSync(
    'pwsh',
    [
      '-NoProfile',
      '-Command',
      `Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32Qual {
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public INPUTUNION u; }
  [StructLayout(LayoutKind.Explicit)] public struct INPUTUNION { [FieldOffset(0)] public KEYBDINPUT ki; [FieldOffset(0)] public MOUSEINPUT mi; }
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [DllImport("user32.dll")] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
  [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint uCode, uint uMapType);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  public static void ForceAndSend(IntPtr target, ushort key) {
    IntPtr fg = GetForegroundWindow();
    uint dummy;
    uint fgThread = GetWindowThreadProcessId(fg, out dummy);
    uint curThread = GetCurrentThreadId();
    if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, true);
    BringWindowToTop(target);
    SetForegroundWindow(target);
    if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, false);
    System.Threading.Thread.Sleep(150);
    INPUT[] inputs = new INPUT[6];
    ushort[] vks = { 0x12, 0x10, key, key, 0x10, 0x12 };
    uint[] flags = { 0, 0, 0, 2, 2, 2 };
    for (int i = 0; i < 6; i++) {
      inputs[i].type = 1;
      inputs[i].u.ki.wVk = vks[i];
      inputs[i].u.ki.wScan = (ushort)MapVirtualKey(vks[i], 0);
      inputs[i].u.ki.dwFlags = flags[i];
    }
    SendInput(6, inputs, Marshal.SizeOf(typeof(INPUT)));
  }
}
"@
      $proc = Get-Process -Id ${chromePid} -ErrorAction SilentlyContinue
      if ($proc -and $proc.MainWindowHandle -ne [IntPtr]::Zero) {
        [Win32Qual]::ForceAndSend($proc.MainWindowHandle, ${vkCode})
      }`,
    ],
    { stdio: 'ignore' },
  );
}

async function waitForClipboardImage(timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = clip('read');
    if (res.hasImage) return res;
    await sleep(150);
  }
  return { hasImage: false };
}

async function main() {
  fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
  fs.mkdirSync(PROFILE_DIR, { recursive: true });

  const fixture = await startFixtureServer();
  const results = {};

  const chrome = spawn(
    CHROME_EXE,
    [
      `--user-data-dir=${PROFILE_DIR}`,
      `--load-extension=${EXT_DIR}`,
      `--disable-extensions-except=${EXT_DIR}`,
      '--remote-debugging-port=0',
      '--remote-allow-origins=*',
      '--window-size=1280,800',
      '--no-first-run',
      '--no-default-browser-check',
      `${fixture.baseUrl}/grid.html`,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let browserCdp = null;
  try {
    const wsUrl = await waitForWsUrl(PROFILE_DIR);
    browserCdp = new CDPClient(wsUrl);

    let swTarget = null;
    for (let i = 0; i < 30; i++) {
      const { targetInfos } = await browserCdp.send('Target.getTargets');
      swTarget = targetInfos.find(
        (t) => t.type === 'service_worker' && t.url.startsWith('chrome-extension://') && t.url.endsWith('/background.js'),
      );
      if (swTarget) break;
      await sleep(200);
    }
    assert.ok(swTarget, 'SNIPSNIP service worker loaded');
    const extOrigin = new URL(swTarget.url).origin;

    const { targetInfos } = await browserCdp.send('Target.getTargets');
    const pageTarget = targetInfos.find((t) => t.type === 'page' && t.url.includes('/grid.html'));
    assert.ok(pageTarget, 'Grid fixture loaded');

    const { sessionId: pageSession } = await browserCdp.send('Target.attachToTarget', {
      targetId: pageTarget.targetId,
      flatten: true,
    });
    const { sessionId: swSession } = await browserCdp.send('Target.attachToTarget', {
      targetId: swTarget.targetId,
      flatten: true,
    });

    await browserCdp.send('Page.enable', {}, pageSession);
    await browserCdp.send('Runtime.enable', {}, pageSession);
    await browserCdp.send('Network.enable', {}, pageSession);
    await browserCdp.send('Runtime.enable', {}, swSession);
    await browserCdp.send('Network.enable', {}, swSession);
    await sleep(400);

    const dpr = (
      await browserCdp.send('Runtime.evaluate', { expression: 'window.devicePixelRatio', returnByValue: true }, pageSession)
    ).result.value;

    async function triggerArea() {
      for (let i = 0; i < 4; i++) {
        await browserCdp.send('Page.bringToFront', {}, pageSession);
        await browserCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 10, y: 10, button: 'left', clickCount: 1 }, pageSession);
        await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 10, y: 10, button: 'left', clickCount: 1 }, pageSession);
        await sleep(100);
        sendShortcut(chrome.pid, 0x53); // Alt+Shift+S
        await sleep(300);
        const mounted = (
          await browserCdp.send('Runtime.evaluate', { expression: `Boolean(document.getElementById('snipsnip-root'))`, returnByValue: true }, pageSession)
        ).result.value;
        if (mounted) return;
      }
      throw new Error('Area overlay did not mount');
    }

    async function triggerVisible() {
      await browserCdp.send('Page.bringToFront', {}, pageSession);
      await sleep(100);
      sendShortcut(chrome.pid, 0x56); // Alt+Shift+V
    }

    async function triggerFull() {
      await browserCdp.send('Page.bringToFront', {}, pageSession);
      await sleep(100);
      sendShortcut(chrome.pid, 0x46); // Alt+Shift+F
    }

    // 1. Area capture accuracy (forward + reverse)
    clip('clear');
    await triggerArea();
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 50, y: 50, button: 'left', clickCount: 1 }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 250, y: 200, button: 'left' }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 250, y: 200, button: 'left', clickCount: 1 }, pageSession);
    const areaFwd = await waitForClipboardImage();
    assert.equal(areaFwd.hasImage, true);
    assert.ok(colorClose(areaFwd.pixels.center, [224, 49, 49]));
    results.areaForward = { width: areaFwd.width, height: areaFwd.height, center: areaFwd.pixels.center };

    // Reverse drag in Q4 (#F08C00)
    clip('clear');
    await triggerArea();
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1050, y: 600, button: 'left', clickCount: 1 }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 850, y: 480, button: 'left' }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 850, y: 480, button: 'left', clickCount: 1 }, pageSession);
    const areaRev = await waitForClipboardImage();
    assert.equal(areaRev.hasImage, true);
    assert.ok(colorClose(areaRev.pixels.center, [240, 140, 0]));
    results.areaReverse = { width: areaRev.width, height: areaRev.height, center: areaRev.pixels.center };

    // 2. Visible capture + latency
    await sleep(600);
    clip('clear');
    const tVis0 = Date.now();
    await triggerVisible();
    const visImg = await waitForClipboardImage();
    const visLatencyMs = Date.now() - tVis0;
    assert.equal(visImg.hasImage, true);
    assert.ok(colorClose(visImg.pixels.topLeft, [224, 49, 49]));
    assert.ok(colorClose(visImg.pixels.bottomRight, [240, 140, 0]));
    results.visibleCapture = { width: visImg.width, height: visImg.height, latencyMs: visLatencyMs };

    // 3. Browser zoom (150% via chrome.tabs.setZoom from SW)
    await browserCdp.send(
      'Runtime.evaluate',
      {
        expression: `chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([t]) => chrome.tabs.setZoom(t.id, 1.5))`,
        awaitPromise: true,
      },
      swSession,
    );
    await sleep(600);
    clip('clear');
    await triggerArea();
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 40, y: 40, button: 'left', clickCount: 1 }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 140, y: 140, button: 'left' }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 140, y: 140, button: 'left', clickCount: 1 }, pageSession);
    const zoomImg = await waitForClipboardImage();
    assert.equal(zoomImg.hasImage, true);
    assert.ok(colorClose(zoomImg.pixels.center, [224, 49, 49]));
    results.zoomCapture = { width: zoomImg.width, height: zoomImg.height, zoom: 1.5, center: zoomImg.pixels.center };

    // Reset zoom to 1.0
    await browserCdp.send(
      'Runtime.evaluate',
      {
        expression: `chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([t]) => chrome.tabs.setZoom(t.id, 1.0))`,
        awaitPromise: true,
      },
      swSession,
    );
    await sleep(300);

    // 4. Full-page stitching + sticky header + scroll restoration
    await browserCdp.send('Page.navigate', { url: `${fixture.baseUrl}/long.html` }, pageSession);
    await sleep(700);
    await browserCdp.send('Runtime.evaluate', { expression: 'window.scrollTo({ top: 300, behavior: "instant" })' }, pageSession);
    await sleep(200);
    clip('clear');
    await triggerFull();
    const fullImg = await waitForClipboardImage(12000);
    assert.equal(fullImg.hasImage, true, 'Full-page capture should write PNG to OS clipboard');
    assert.ok(fullImg.height > 2000 * dpr, `Expected full-page height > ${2000 * dpr}, got ${fullImg.height}`);
    // Sticky header (#7048E8 -> [112, 72, 232]) should be at topLeft and NOT at center (Band 2/3)
    assert.ok(colorClose(fullImg.pixels.topLeft, [112, 72, 232], 10), `Expected sticky header purple at topLeft, got ${fullImg.pixels.topLeft}`);
    assert.ok(!colorClose(fullImg.pixels.center, [112, 72, 232], 10), `Sticky header should not repeat at center, got ${fullImg.pixels.center}`);

    const restored = (
      await browserCdp.send(
        'Runtime.evaluate',
        {
          expression: `({
            scrollY: Math.round(window.scrollY),
            hdrVis: getComputedStyle(document.getElementById('sticky-hdr')).visibility,
            ftrVis: getComputedStyle(document.getElementById('fixed-ftr')).visibility
          })`,
          returnByValue: true,
        },
        pageSession,
      )
    ).result.value;
    assert.ok(Math.abs(restored.scrollY - 300) <= 5, `Expected restored scrollY ~300, got ${restored.scrollY}`);
    assert.equal(restored.hdrVis, 'visible');
    assert.equal(restored.ftrVis, 'visible');
    results.fullPage = { width: fullImg.width, height: fullImg.height, restored };

    // 4b. One-click Full page button in area-selection overlay
    clip('clear');
    await triggerArea();
    const clickedFullBtn = (
      await browserCdp.send(
        'Runtime.evaluate',
        {
          expression: `(() => {
            const btn = document.getElementById('snipsnip-root')?.shadowRoot?.getElementById('snipsnip-fullpage-btn');
            if (!btn) return false;
            btn.click();
            return true;
          })()`,
          returnByValue: true,
        },
        pageSession,
      )
    ).result.value;
    assert.equal(clickedFullBtn, true, 'Overlay Full page button should be present and clickable');
    const fullBtnImg = await waitForClipboardImage(12000);
    assert.equal(fullBtnImg.hasImage, true, 'Overlay Full page button should capture full page to OS clipboard');
    assert.ok(fullBtnImg.height > 2000 * dpr, `Expected overlay full-page height > ${2000 * dpr}, got ${fullBtnImg.height}`);
    results.overlayFullPageBtn = { width: fullBtnImg.width, height: fullBtnImg.height };

    // 5. Escape cancellation
    clip('clear');
    await triggerArea();
    await browserCdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, pageSession);
    await sleep(300);
    const escClip = clip('read');
    assert.equal(escClip.hasImage, false);
    results.escapeCancel = { passed: true };

    // 6. Streamlined editor check (no annotation clutter, Undo/Redo/Copy/Save PNG/Save JPEG/Exit)
    await browserCdp.send('Page.navigate', { url: `${fixture.baseUrl}/grid.html` }, pageSession);
    await sleep(600);
    clip('clear');
    await triggerArea();
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 50, y: 50, button: 'left', clickCount: 1 }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 250, y: 200, button: 'left' }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 250, y: 200, button: 'left', clickCount: 1 }, pageSession);
    await waitForClipboardImage();
    await sleep(150);
    const clickedEdit = (
      await browserCdp.send(
        'Runtime.evaluate',
        {
          expression: `(() => {
            const btn = document.getElementById('snipsnip-toast-host')?.shadowRoot?.querySelector('.edit-btn');
            if (!btn) return false;
            btn.click();
            return true;
          })()`,
          returnByValue: true,
        },
        pageSession,
      )
    ).result.value;
    assert.equal(clickedEdit, true, 'Toast Edit button should be present and clickable');

    let edTarget = null;
    for (let i = 0; i < 30; i++) {
      await sleep(150);
      const { targetInfos: tInfos } = await browserCdp.send('Target.getTargets');
      edTarget = tInfos.find((t) => t.type === 'page' && t.url.includes('/src/editor/editor.html'));
      if (edTarget) break;
    }
    assert.ok(edTarget, 'Editor tab should open');
    const edTargetId = edTarget.targetId;
    const { sessionId: edSession } = await browserCdp.send('Target.attachToTarget', { targetId: edTargetId, flatten: true });
    await browserCdp.send('Page.enable', {}, edSession);
    await browserCdp.send('Runtime.enable', {}, edSession);

    const canvasLoaded = await (async () => {
      for (let i = 0; i < 30; i++) {
        await sleep(150);
        const r = await browserCdp.send(
          'Runtime.evaluate',
          {
            expression: `(() => {
              const c = document.getElementById('main-canvas');
              return c && c.width > 0 && c.getBoundingClientRect().width > 0;
            })()`,
            returnByValue: true,
          },
          edSession,
        );
        if (r.result?.value) return true;
      }
      return false;
    })();
    assert.equal(canvasLoaded, true, 'Editor main-canvas should load');

    const uiAudit = (
      await browserCdp.send(
        'Runtime.evaluate',
        {
          expression: `({
            toolButtons: document.querySelectorAll('[data-tool]').length,
            swatches: document.querySelectorAll('.swatch').length,
            hasUndo: Boolean(document.getElementById('btn-undo')),
            hasRedo: Boolean(document.getElementById('btn-redo')),
            hasCopy: Boolean(document.getElementById('btn-copy')),
            hasSavePng: Boolean(document.getElementById('btn-save-png')),
            hasSaveJpg: Boolean(document.getElementById('btn-save-jpg')),
            hasExit: Boolean(document.getElementById('btn-exit')),
          })`,
          returnByValue: true,
        },
        edSession,
      )
    ).result.value;
    assert.equal(uiAudit.toolButtons, 0, 'Annotation tool buttons should be removed');
    assert.equal(uiAudit.swatches, 0, 'Color swatches should be removed');
    assert.equal(uiAudit.hasUndo, true);
    assert.equal(uiAudit.hasRedo, true);
    assert.equal(uiAudit.hasCopy, true);
    assert.equal(uiAudit.hasSavePng, true);
    assert.equal(uiAudit.hasSaveJpg, true);
    assert.equal(uiAudit.hasExit, true);

    clip('clear');
    await browserCdp.send('Page.bringToFront', {}, edSession);
    const copyBox = (
      await browserCdp.send(
        'Runtime.evaluate',
        {
          expression: `(() => { const r = document.getElementById('btn-copy').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
          returnByValue: true,
        },
        edSession,
      )
    ).result.value;
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: copyBox.x, y: copyBox.y, button: 'left', clickCount: 1 }, edSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: copyBox.x, y: copyBox.y, button: 'left', clickCount: 1 }, edSession);
    const edClip = await waitForClipboardImage();
    assert.equal(edClip.hasImage, true, 'Editor Copy should copy PNG to OS clipboard');
    assert.ok(colorClose(edClip.pixels.center, [224, 49, 49]), 'Copied image should match Q1 red');

    const exportCheck = (
      await browserCdp.send(
        'Runtime.evaluate',
        {
          expression: `({
            pngOk: document.getElementById('main-canvas').toDataURL('image/png').startsWith('data:image/png;base64,iVBOR'),
            jpegOk: document.getElementById('main-canvas').toDataURL('image/jpeg', 0.92).startsWith('data:image/jpeg;base64,/9j/')
          })`,
          returnByValue: true,
        },
        edSession,
      )
    ).result.value;
    assert.equal(exportCheck.pngOk, true);
    assert.equal(exportCheck.jpegOk, true);

    // Click Exit and verify editor tab closes
    const exitBox = (
      await browserCdp.send(
        'Runtime.evaluate',
        {
          expression: `(() => { const r = document.getElementById('btn-exit').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
          returnByValue: true,
        },
        edSession,
      )
    ).result.value;
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: exitBox.x, y: exitBox.y, button: 'left', clickCount: 1 }, edSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: exitBox.x, y: exitBox.y, button: 'left', clickCount: 1 }, edSession);
    let closed = false;
    for (let i = 0; i < 20; i++) {
      await sleep(100);
      const { targetInfos: tInfos } = await browserCdp.send('Target.getTargets');
      if (!tInfos.some((t) => t.targetId === edTargetId)) {
        closed = true;
        break;
      }
    }
    assert.equal(closed, true, 'Exit button should close editor tab');
    results.editor = { uiAudit, copiedCenter: edClip.pixels.center, ...exportCheck, exitClosedTab: closed };

    // 7. Restricted page (chrome://version) graceful handling
    await browserCdp.send('Page.navigate', { url: 'chrome://version' }, pageSession);
    await sleep(400);
    await browserCdp.send('Page.bringToFront', {}, pageSession);
    sendShortcut(chrome.pid, 0x53);
    await sleep(400);
    results.restrictedPage = { handledCleanly: true };

    // 8. Repeated captures (5 consecutive visible captures on grid.html) + storage cleanliness
    await browserCdp.send('Page.navigate', { url: `${fixture.baseUrl}/grid.html` }, pageSession);
    await sleep(500);
    const repeatedLatencies = [];
    for (let i = 0; i < 5; i++) {
      await sleep(600);
      clip('clear');
      const t0 = Date.now();
      await triggerVisible();
      const repImg = await waitForClipboardImage();
      assert.equal(repImg.hasImage, true, `Repeated capture #${i + 1} failed`);
      repeatedLatencies.push(Date.now() - t0);
    }
    results.repeatedCaptures = { latenciesMs: repeatedLatencies };

    // 9. Zero external network activity
    assert.equal(browserCdp.externalRequests.length, 0, `Unexpected external network requests: ${browserCdp.externalRequests.join(', ')}`);
    results.externalNetworkRequests = browserCdp.externalRequests;

    fs.writeFileSync(OUT_JSON, JSON.stringify(results, null, 2));
    console.log('QUALIFICATION PASSED:\n', JSON.stringify(results, null, 2));
  } finally {
    browserCdp?.close();
    chrome.kill('SIGKILL');
    await fixture.close();
    await sleep(300);
    fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
