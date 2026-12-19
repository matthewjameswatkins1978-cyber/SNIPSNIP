(() => {
  if (window.__SNIPSNIP_LOADED__) return;
  window.__SNIPSNIP_LOADED__ = true;

  const MSG = {
    START_AREA_SELECT: 'snipsnip:start-area-select',
    AREA_SELECTED: 'snipsnip:area-selected',
    AREA_CANCELLED: 'snipsnip:area-cancelled',
    CONTENT_CLIPBOARD_WRITE: 'snipsnip:content-clipboard-write',
    SHOW_TOAST: 'snipsnip:show-toast',
    OPEN_EDITOR_CAPTURE: 'snipsnip:open-editor-capture',
    FULLPAGE_PREPARE: 'snipsnip:fullpage-prepare',
    FULLPAGE_STEP: 'snipsnip:fullpage-step',
    FULLPAGE_RESTORE: 'snipsnip:fullpage-restore',
    REQUEST_VISIBLE_CAPTURE: 'snipsnip:request-visible-capture',
    REQUEST_FULL_CAPTURE: 'snipsnip:request-full-capture',
  };

  let activeOverlayCleanup = null;
  let toastTimer = null;
  let fullPageSavedState = null;

  function removeToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    const existing = document.getElementById('snipsnip-toast-host');
    if (existing) existing.remove();
  }

  function showToast({ text, isError = false, captureId = null }) {
    removeToast();

    const host = document.createElement('div');
    host.id = 'snipsnip-toast-host';
    host.style.cssText = 'all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647;';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      .pill {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        padding: 9px 14px;
        border-radius: 10px;
        font: 600 13px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #F7F4EC;
        color: #1F2328;
        border: 1.5px solid ${isError ? '#B84A27' : '#1E4E8C'};
        box-shadow: 0 8px 24px rgba(20, 23, 27, 0.22);
      }
      .dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: ${isError ? '#B84A27' : '#1E4E8C'};
        flex: none;
      }
      .edit-btn {
        appearance: none;
        border: 1px solid #1E4E8C;
        background: transparent;
        color: #1E4E8C;
        font: 600 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        padding: 4px 8px;
        border-radius: 6px;
        cursor: pointer;
      }
      .edit-btn:hover {
        background: #1E4E8C;
        color: #F7F4EC;
      }
      @media (prefers-color-scheme: dark) {
        .pill {
          background: #14171B;
          color: #F7F4EC;
          border-color: ${isError ? '#B84A27' : '#4C82C9'};
        }
        .edit-btn {
          border-color: #4C82C9;
          color: #F7F4EC;
        }
        .edit-btn:hover {
          background: #1E4E8C;
        }
      }
    `;

    const pill = document.createElement('div');
    pill.className = 'pill';
    pill.setAttribute('role', 'status');
    pill.setAttribute('aria-live', 'polite');

    const dot = document.createElement('span');
    dot.className = 'dot';
    pill.appendChild(dot);

    const label = document.createElement('span');
    label.textContent = text;
    pill.appendChild(label);

    if (captureId && !isError) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'edit-btn';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => {
        removeToast();
        chrome.runtime.sendMessage({ type: MSG.OPEN_EDITOR_CAPTURE, captureId });
      });
      pill.appendChild(editBtn);
    }

    shadow.appendChild(style);
    shadow.appendChild(pill);
    (document.documentElement || document.body).appendChild(host);

    const duration = isError ? 3500 : 2200;
    toastTimer = setTimeout(removeToast, duration);
    pill.addEventListener('mouseenter', () => {
      if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }
    });
    pill.addEventListener('mouseleave', () => {
      toastTimer = setTimeout(removeToast, 1200);
    });
  }

  function startAreaSelect() {
    if (activeOverlayCleanup) {
      activeOverlayCleanup();
      activeOverlayCleanup = null;
    }
    removeToast();

    const host = document.createElement('div');
    host.id = 'snipsnip-root';
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:auto;';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      .backdrop {
        position: fixed;
        inset: 0;
        cursor: crosshair;
        user-select: none;
        background: rgba(20, 23, 27, 0.36);
        touch-action: none;
      }
      .backdrop.dragging {
        background: transparent;
      }
      .selection {
        position: fixed;
        display: none;
        border: 2px solid #1E4E8C;
        box-shadow: 0 0 0 99999px rgba(20, 23, 27, 0.44);
        background: transparent;
        pointer-events: none;
        box-sizing: border-box;
      }
      .corner {
        position: absolute;
        width: 8px;
        height: 8px;
        background: #B84A27;
        border: 1px solid #F7F4EC;
      }
      .tl { top: -4px; left: -4px; }
      .tr { top: -4px; right: -4px; }
      .bl { bottom: -4px; left: -4px; }
      .br { bottom: -4px; right: -4px; }
      .badge {
        position: fixed;
        display: none;
        padding: 4px 8px;
        border-radius: 6px;
        background: #1F2328;
        color: #F7F4EC;
        border: 1px solid #1E4E8C;
        font: 600 12px/1.2 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        pointer-events: none;
        white-space: nowrap;
      }
      .hint {
        position: fixed;
        top: 16px;
        left: 50%;
        transform: translateX(-50%);
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 6px 8px 6px 12px;
        border-radius: 999px;
        background: #F7F4EC;
        color: #1F2328;
        border: 1.5px solid #1E4E8C;
        font: 600 12px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        pointer-events: auto;
        box-shadow: 0 6px 20px rgba(20, 23, 27, 0.28);
        white-space: nowrap;
      }
      .hint-label {
        padding-right: 4px;
        user-select: none;
      }
      .hint-btn {
        appearance: none;
        border: 1px solid #1E4E8C;
        background: transparent;
        color: #1E4E8C;
        font: 600 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        padding: 5px 10px;
        border-radius: 999px;
        cursor: pointer;
      }
      .hint-btn:hover {
        background: #1E4E8C;
        color: #F7F4EC;
      }
      .hint-btn.primary {
        background: #1E4E8C;
        color: #F7F4EC;
      }
      .hint-btn.primary:hover {
        background: #173E70;
      }
      .hint-btn.cancel {
        border-color: #B84A27;
        color: #B84A27;
      }
      .hint-btn.cancel:hover {
        background: #B84A27;
        color: #F7F4EC;
      }
      @media (prefers-color-scheme: dark) {
        .hint {
          background: #14171B;
          color: #F7F4EC;
          border-color: #4C82C9;
        }
        .hint-btn {
          border-color: #4C82C9;
          color: #F7F4EC;
        }
        .hint-btn.primary {
          background: #2D66B0;
          border-color: #2D66B0;
        }
        .hint-btn.cancel {
          border-color: #D46A46;
          color: #F2A58C;
        }
      }
    `;

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';

    const selection = document.createElement('div');
    selection.className = 'selection';
    for (const cls of ['tl', 'tr', 'bl', 'br']) {
      const c = document.createElement('span');
      c.className = `corner ${cls}`;
      selection.appendChild(c);
    }

    const badge = document.createElement('div');
    badge.className = 'badge';

    const hint = document.createElement('div');
    hint.className = 'hint';

    const hintLabel = document.createElement('span');
    hintLabel.className = 'hint-label';
    hintLabel.textContent = 'Drag to snip';
    hint.appendChild(hintLabel);

    const fullBtn = document.createElement('button');
    fullBtn.type = 'button';
    fullBtn.id = 'snipsnip-fullpage-btn';
    fullBtn.className = 'hint-btn primary';
    fullBtn.textContent = 'Full page';
    hint.appendChild(fullBtn);

    const visibleBtn = document.createElement('button');
    visibleBtn.type = 'button';
    visibleBtn.id = 'snipsnip-visible-btn';
    visibleBtn.className = 'hint-btn';
    visibleBtn.textContent = 'Visible';
    hint.appendChild(visibleBtn);

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.id = 'snipsnip-cancel-btn';
    cancelBtn.className = 'hint-btn cancel';
    cancelBtn.textContent = 'Cancel';
    hint.appendChild(cancelBtn);

    function triggerMode(msgType) {
      cleanup();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          chrome.runtime.sendMessage({ type: msgType });
        });
      });
    }

    hint.addEventListener('pointerdown', (e) => e.stopPropagation());
    hint.addEventListener('contextmenu', (e) => e.stopPropagation());
    fullBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerMode(MSG.REQUEST_FULL_CAPTURE);
    });
    visibleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerMode(MSG.REQUEST_VISIBLE_CAPTURE);
    });
    cancelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      cancel();
    });

    shadow.appendChild(style);
    shadow.appendChild(backdrop);
    shadow.appendChild(selection);
    shadow.appendChild(badge);
    shadow.appendChild(hint);

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let currentX = 0;
    let currentY = 0;

    function getRect() {
      const x = Math.min(startX, currentX);
      const y = Math.min(startY, currentY);
      const width = Math.abs(currentX - startX);
      const height = Math.abs(currentY - startY);
      return { x, y, width, height };
    }

    function updateVisuals() {
      const r = getRect();
      selection.style.display = 'block';
      selection.style.left = `${r.x}px`;
      selection.style.top = `${r.y}px`;
      selection.style.width = `${r.width}px`;
      selection.style.height = `${r.height}px`;

      badge.style.display = 'block';
      badge.textContent = `${Math.round(r.width)} × ${Math.round(r.height)}`;
      const bx = Math.min(window.innerWidth - 110, Math.max(8, r.x));
      const by = r.y > 32 ? r.y - 28 : Math.min(window.innerHeight - 28, r.y + r.height + 8);
      badge.style.left = `${bx}px`;
      badge.style.top = `${by}px`;
    }

    function cleanup() {
      window.removeEventListener('keydown', onKeyDown, true);
      backdrop.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      backdrop.removeEventListener('contextmenu', onContextMenu);
      host.remove();
      activeOverlayCleanup = null;
    }

    function cancel() {
      cleanup();
      chrome.runtime.sendMessage({ type: MSG.AREA_CANCELLED });
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    }

    function onContextMenu(e) {
      e.preventDefault();
      cancel();
    }

    function onPointerDown(e) {
      if (e.button !== 0) return;
      e.preventDefault();
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      currentX = e.clientX;
      currentY = e.clientY;
      backdrop.classList.add('dragging');
      hint.style.display = 'none';
      updateVisuals();
    }

    function onPointerMove(e) {
      if (!dragging) return;
      currentX = Math.max(0, Math.min(window.innerWidth, e.clientX));
      currentY = Math.max(0, Math.min(window.innerHeight, e.clientY));
      updateVisuals();
    }

    function onPointerUp(e) {
      if (!dragging) return;
      dragging = false;
      currentX = Math.max(0, Math.min(window.innerWidth, e.clientX));
      currentY = Math.max(0, Math.min(window.innerHeight, e.clientY));
      const rect = getRect();
      cleanup();

      if (rect.width < 4 || rect.height < 4) {
        chrome.runtime.sendMessage({ type: MSG.AREA_CANCELLED });
        return;
      }

      const payload = {
        type: MSG.AREA_SELECTED,
        rect,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        clientWidth: document.documentElement.clientWidth,
        clientHeight: document.documentElement.clientHeight,
        dpr: window.devicePixelRatio || 1,
      };

      // Wait 2 animation frames so Chrome paints cleanly without the selection overlay.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          chrome.runtime.sendMessage(payload);
        });
      });
    }

    window.addEventListener('keydown', onKeyDown, true);
    backdrop.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    backdrop.addEventListener('contextmenu', onContextMenu);

    activeOverlayCleanup = cleanup;
    (document.documentElement || document.body).appendChild(host);
  }

  async function writePngToFocusedClipboard(dataUrl) {
    try {
      if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
        return { ok: false, error: 'Clipboard API unavailable in this page context' };
      }
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  function restoreFullPageState() {
    if (!fullPageSavedState) return;
    const state = fullPageSavedState;
    fullPageSavedState = null;
    window.removeEventListener('beforeunload', restoreFullPageState);

    for (const item of state.stickyEls) {
      if (item.hadInline) {
        item.el.style.setProperty('visibility', item.value, item.priority);
      } else {
        item.el.style.removeProperty('visibility');
      }
    }

    window.scrollTo({ left: state.origX, top: state.origY, behavior: 'instant' });

    const html = document.documentElement;
    if (html) {
      if (state.htmlScrollBehavior) html.style.scrollBehavior = state.htmlScrollBehavior;
      else html.style.removeProperty('scroll-behavior');
    }
    if (document.body) {
      if (state.bodyScrollBehavior) document.body.style.scrollBehavior = state.bodyScrollBehavior;
      else document.body.style.removeProperty('scroll-behavior');
    }
  }

  async function prepareFullPage() {
    restoreFullPageState();
    removeToast();

    const html = document.documentElement;
    const body = document.body;
    const origX = window.scrollX;
    const origY = window.scrollY;
    const htmlScrollBehavior = html ? html.style.scrollBehavior : '';
    const bodyScrollBehavior = body ? body.style.scrollBehavior : '';

    if (html) html.style.scrollBehavior = 'auto';
    if (body) body.style.scrollBehavior = 'auto';

    const stickyEls = [];
    const all = document.querySelectorAll('*');
    for (let i = 0; i < all.length; i += 1) {
      const el = all[i];
      if (el === html || el === body) continue;
      const cs = getComputedStyle(el);
      if ((cs.position === 'fixed' || cs.position === 'sticky') && cs.visibility !== 'hidden' && cs.display !== 'none') {
        stickyEls.push({
          el,
          hadInline: el.style.getPropertyValue('visibility') !== '',
          value: el.style.getPropertyValue('visibility'),
          priority: el.style.getPropertyPriority('visibility'),
          hiddenApplied: false,
        });
      }
    }

    fullPageSavedState = { origX, origY, htmlScrollBehavior, bodyScrollBehavior, stickyEls };
    window.addEventListener('beforeunload', restoreFullPageState);

    window.scrollTo(0, 0);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const totalWidth = Math.max(
      html?.scrollWidth || 0,
      body?.scrollWidth || 0,
      window.innerWidth,
    );
    const totalHeight = Math.max(
      html?.scrollHeight || 0,
      body?.scrollHeight || 0,
      window.innerHeight,
    );

    return {
      ok: true,
      totalWidth,
      totalHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
    };
  }

  async function stepFullPage(scrollY, hideSticky) {
    if (fullPageSavedState) {
      for (const item of fullPageSavedState.stickyEls) {
        if (hideSticky && !item.hiddenApplied) {
          item.el.style.setProperty('visibility', 'hidden', 'important');
          item.hiddenApplied = true;
        } else if (!hideSticky && item.hiddenApplied) {
          if (item.hadInline) {
            item.el.style.setProperty('visibility', item.value, item.priority);
          } else {
            item.el.style.removeProperty('visibility');
          }
          item.hiddenApplied = false;
        }
      }
    }

    window.scrollTo(0, scrollY);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 40));
    return { ok: true, actualScrollY: window.scrollY };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    if (message.type === MSG.START_AREA_SELECT) {
      startAreaSelect();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === MSG.CONTENT_CLIPBOARD_WRITE) {
      (async () => {
        const result = await writePngToFocusedClipboard(message.dataUrl);
        sendResponse(result);
      })();
      return true;
    }

    if (message.type === MSG.SHOW_TOAST) {
      showToast(message);
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === MSG.FULLPAGE_PREPARE) {
      (async () => {
        const metrics = await prepareFullPage();
        sendResponse(metrics);
      })();
      return true;
    }

    if (message.type === MSG.FULLPAGE_STEP) {
      (async () => {
        const res = await stepFullPage(message.scrollY, Boolean(message.hideSticky));
        sendResponse(res);
      })();
      return true;
    }

    if (message.type === MSG.FULLPAGE_RESTORE) {
      restoreFullPageState();
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });
})();
