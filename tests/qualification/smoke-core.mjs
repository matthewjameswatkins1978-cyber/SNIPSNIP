import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { startFixtureServer } from './fixture-server.mjs';

const CHROME_EXE = 'C:\\Users\\Matmus\\.cache\\puppeteer\\chrome\\win64-158.0.8127.88\\chrome-win64\\chrome.exe';
const EXT_DIR = 'F:\\Projects\\SNIPSNIP';
const PROFILE_DIR = path.join(EXT_DIR, 'tests', 'qualification', '.tmp-profile');
const CLIP_SCRIPT = path.join(EXT_DIR, 'tests', 'qualification', 'check-clipboard.ps1');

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
    this.events = [];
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
      } else if (msg.method) {
        this.events.push(msg);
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
      if (lines.length >= 2) {
        const port = lines[0].trim();
        const wsPath = lines[1].trim();
        if (port && wsPath) {
          return `ws://127.0.0.1:${port}${wsPath}`;
        }
      }
    }
    await sleep(250);
  }
  throw new Error('Timed out waiting for DevToolsActivePort');
}

function colorClose(actual, expected, tol = 4) {
  return (
    Math.abs(actual[0] - expected[0]) <= tol &&
    Math.abs(actual[1] - expected[1]) <= tol &&
    Math.abs(actual[2] - expected[2]) <= tol
  );
}

async function main() {
  fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
  fs.mkdirSync(PROFILE_DIR, { recursive: true });

  const fixture = await startFixtureServer();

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
  chrome.stderr.on('data', (d) => process.stderr.write(`[chrome] ${d}`));
  chrome.on('exit', (code, sig) => console.error(`[chrome exit] code=${code} sig=${sig}`));

  let browserCdp = null;
  try {
    const wsUrl = await waitForWsUrl(PROFILE_DIR);
    browserCdp = new CDPClient(wsUrl);

    // Wait for extension service worker target
    let swTarget = null;
    for (let i = 0; i < 30; i++) {
      const { targetInfos } = await browserCdp.send('Target.getTargets');
      swTarget = targetInfos.find(
        (t) => t.type === 'service_worker' && t.url.startsWith('chrome-extension://') && t.url.endsWith('/background.js'),
      );
      if (swTarget) break;
      await sleep(200);
    }
    assert.ok(swTarget, 'SNIPSNIP service worker should be loaded');

    const { targetInfos } = await browserCdp.send('Target.getTargets');
    const pageTarget = targetInfos.find((t) => t.type === 'page' && t.url.includes('/grid.html'));
    assert.ok(pageTarget, 'Grid fixture page should be open');

    const { sessionId: pageSession } = await browserCdp.send('Target.attachToTarget', {
      targetId: pageTarget.targetId,
      flatten: true,
    });
    const { sessionId: swSession } = await browserCdp.send('Target.attachToTarget', {
      targetId: swTarget.targetId,
      flatten: true,
    });

    await browserCdp.send('Page.bringToFront', {}, pageSession);
    await browserCdp.send('Runtime.enable', {}, pageSession);
    await browserCdp.send('Runtime.enable', {}, swSession);
    browserCdp.ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.consoleAPICalled') {
        console.log('[SW/Page console]', m.params.type, m.params.args?.map((a) => a.value ?? a.description));
      } else if (m.method === 'Runtime.exceptionThrown') {
        console.error('[SW/Page exception]', JSON.stringify(m.params.exceptionDetails));
      }
    });
    await sleep(400);

    const dpr = (
      await browserCdp.send('Runtime.evaluate', { expression: 'window.devicePixelRatio', returnByValue: true }, pageSession)
    ).result.value;
    console.log('Detected DPR:', dpr);

    // Trigger area capture via real OS Alt+Shift+S keystroke (genuine user gesture granting activeTab)
    async function triggerActionClick() {
      for (let attempt = 0; attempt < 4; attempt++) {
        await browserCdp.send('Page.bringToFront', {}, pageSession);
        await browserCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 10, y: 10, button: 'left', clickCount: 1 }, pageSession);
        await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 10, y: 10, button: 'left', clickCount: 1 }, pageSession);
        await sleep(100);
        const focusOut = execFileSync(
          'pwsh',
          [
            '-NoProfile',
            '-Command',
            `Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32Input {
  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT { public uint type; public INPUTUNION u; }
  [StructLayout(LayoutKind.Explicit)]
  public struct INPUTUNION { [FieldOffset(0)] public KEYBDINPUT ki; [FieldOffset(0)] public MOUSEINPUT mi; }
  [StructLayout(LayoutKind.Sequential)]
  public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [DllImport("user32.dll", SetLastError=true)] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
  [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint uCode, uint uMapType);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  public static bool ForceFocus(IntPtr target) {
    IntPtr fg = GetForegroundWindow();
    uint dummy;
    uint fgThread = GetWindowThreadProcessId(fg, out dummy);
    uint curThread = GetCurrentThreadId();
    if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, true);
    BringWindowToTop(target);
    bool ok = SetForegroundWindow(target);
    if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, false);
    return ok;
  }
  public static void SendAltShiftS() {
    INPUT[] inputs = new INPUT[6];
    ushort[] vks = { 0x12, 0x10, 0x53, 0x53, 0x10, 0x12 };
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
            $proc = Get-Process -Id ${chrome.pid} -ErrorAction SilentlyContinue
            if ($proc -and $proc.MainWindowHandle -ne [IntPtr]::Zero) {
              $fgOk = [Win32Input]::ForceFocus($proc.MainWindowHandle)
              Start-Sleep -Milliseconds 150
              [Win32Input]::SendAltShiftS()
              $fgNow = [Win32Input]::GetForegroundWindow()
              Write-Output "fg=$fgOk target=$($proc.MainWindowHandle) fgNow=$fgNow"
            } else {
              Write-Output "proc_not_found"
            }`,
          ],
          { encoding: 'utf8' },
        ).trim();
        console.log('Focus attempt', attempt + 1, focusOut);
        await sleep(300);
        const rootOk = await browserCdp.send(
          'Runtime.evaluate',
          { expression: `Boolean(document.getElementById('snipsnip-root'))`, returnByValue: true },
          pageSession,
        );
        if (rootOk.result?.value) {
          console.log('triggerActionClick (Alt+Shift+S) overlayMounted: true (attempt ' + (attempt + 1) + ')');
          return;
        }
      }
      throw new Error('Overlay failed to mount after Alt+Shift+S');
    }

    // 1. Test forward drag in Q1 (#E03131 -> [224, 49, 49])
    clip('clear');
    const t0 = Date.now();
    await triggerActionClick();
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 50, y: 50, button: 'left', clickCount: 1 }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 250, y: 200, button: 'left' }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 250, y: 200, button: 'left', clickCount: 1 }, pageSession);

    let clipData = { hasImage: false };
    for (let i = 0; i < 20; i++) {
      await sleep(150);
      clipData = clip('read');
      if (clipData.hasImage) break;
    }
    const elapsedMs = Date.now() - t0;
    const toastDebug = await browserCdp.send(
      'Runtime.evaluate',
      {
        expression: `({
          root: Boolean(document.getElementById('snipsnip-root')),
          toast: document.getElementById('snipsnip-toast-host')?.shadowRoot?.querySelector('.pill')?.textContent || null
        })`,
        returnByValue: true,
      },
      pageSession,
    );
    console.log('Forward drag clipboard:', clipData, 'elapsedMs:', elapsedMs, 'toastDebug:', toastDebug.result.value);
    if (!clipData.hasImage) {
      const swState = await browserCdp.send(
        'Runtime.evaluate',
        {
          expression: `chrome.storage.session.get(null).then(d => JSON.stringify(d))`,
          awaitPromise: true,
          returnByValue: true,
        },
        swSession,
      );
      console.log('SW session storage:', swState.result?.value);
    }
    assert.equal(clipData.hasImage, true, 'OS clipboard should contain PNG image after drag');
    assert.ok(Math.abs(clipData.width - 200 * dpr) <= 4, `Expected ~${200 * dpr}px width, got ${clipData.width}`);
    assert.ok(Math.abs(clipData.height - 150 * dpr) <= 4, `Expected ~${150 * dpr}px height, got ${clipData.height}`);
    assert.ok(colorClose(clipData.pixels.center, [224, 49, 49]), `Expected Q1 red [224,49,49], got ${clipData.pixels.center}`);

    // Verify toast "Copied!" appeared
    const toastText = await browserCdp.send(
      'Runtime.evaluate',
      {
        expression: `document.getElementById('snipsnip-toast-host')?.shadowRoot?.querySelector('.pill')?.textContent || ''`,
        returnByValue: true,
      },
      pageSession,
    );
    console.log('Toast text:', toastText.result.value);
    assert.ok(toastText.result.value.includes('Copied!'), 'Should show Copied! toast');

    // 2. Test reverse drag in Q4 (#F08C00 -> [240, 140, 0])
    clip('clear');
    await triggerActionClick();
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1050, y: 600, button: 'left', clickCount: 1 }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 850, y: 480, button: 'left' }, pageSession);
    await browserCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 850, y: 480, button: 'left', clickCount: 1 }, pageSession);

    clipData = { hasImage: false };
    for (let i = 0; i < 20; i++) {
      await sleep(150);
      clipData = clip('read');
      if (clipData.hasImage) break;
    }
    console.log('Reverse drag clipboard:', clipData);
    assert.equal(clipData.hasImage, true, 'Reverse drag should copy image to OS clipboard');
    assert.ok(colorClose(clipData.pixels.center, [240, 140, 0]), `Expected Q4 amber [240,140,0], got ${clipData.pixels.center}`);

    // 3. Test Escape cancellation (clipboard stays empty, overlay removed)
    clip('clear');
    await triggerActionClick();
    await browserCdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, pageSession);
    await sleep(300);
    const overlayExists = await browserCdp.send(
      'Runtime.evaluate',
      { expression: `Boolean(document.getElementById('snipsnip-root'))`, returnByValue: true },
      pageSession,
    );
    assert.equal(overlayExists.result.value, false, 'Overlay should be removed after Escape');
    const afterEsc = clip('read');
    assert.equal(afterEsc.hasImage, false, 'Clipboard should remain empty after Escape cancel');

    console.log('ALL CORE SMOKE CHECKS PASSED');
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
