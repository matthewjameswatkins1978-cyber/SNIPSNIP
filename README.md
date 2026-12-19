# SNIPSNIP

**Click. Drag. Paste.**

A fast, open-source screenshot extension for Chrome and Chromium by [Toolglass](https://toolglass.co.uk).

No accounts, no advertising, no telemetry, no tracking, no subscriptions, no watermarks, and no external services.

---

## Core Experience

1. Click the SNIPSNIP toolbar icon (or press `Alt+Shift+S`).
2. Drag to select any area of the webpage (supports dragging in any direction; press `Esc` or right-click to cancel).
3. Release the mouse — SNIPSNIP captures the region at native display resolution, copies the real PNG image directly to your operating system clipboard, and shows a discreet **Copied!** confirmation.
4. Press `Ctrl+V` anywhere to paste immediately.

---

## Capture Modes & Keyboard Shortcuts

| Mode | Shortcut | Context Menu |
|---|---|---|
| Selected area | `Alt+Shift+S` (or toolbar icon click) | **Snip selected area** |
| Visible webpage | `Alt+Shift+V` | **Snip visible webpage** |
| Full webpage | `Alt+Shift+F` | **Snip full webpage** |

Customize shortcuts anytime at `chrome://extensions/shortcuts`.

---

## Optional Annotation Editor

Click **Edit** on the confirmation pill (or enable *Automatically open editor* in Preferences) to annotate a capture before copying or saving:

- **Tools:** Arrow, Rectangle, Ellipse, Freehand pen, Highlighter, Text, Pixel Blur, Secure Opaque Redaction, Crop
- **History:** Undo / Redo (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`, up to 25 snapshots)
- **Export:** Copy PNG to clipboard, Save PNG, Save JPEG (zero watermarks)

The **Redact** tool overwrites every RGBA pixel in the selected rectangle directly in the canvas buffer so no original pixel data survives.

---

## Preferences

Open **SNIPSNIP Preferences** via the extension options or context menu:

- **Automatically copy:** ON (default)
- **Automatically save:** OFF (default)
- **Automatically open editor:** OFF (default)
- **Capture confirmation:** ON (default)
- **Default format:** PNG (default) or JPEG

---

## Installation (Unpacked in Chrome / Chromium)

No build step or runtime dependencies are required:

1. Download or clone this repository (or unzip the release archive).
2. Open `chrome://extensions` in Chrome or Chromium.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the `SNIPSNIP` folder containing `manifest.json`.
5. Pin **SNIPSNIP** to your toolbar for one-click access.

---

## Architecture Notes

- **Manifest V3** with minimal permissions (`activeTab`, `scripting`, `contextMenus`, `storage`, `offscreen`, `clipboardWrite`, `downloads`) and **no `host_permissions`**, **no `tabs`**, and **no `<all_urls>`**.
- **In-worker `OffscreenCanvas` imaging (`src/shared/imaging.js`):** Cropping, full-page stitching, and PNG-to-JPEG conversion run directly in the service worker via `OffscreenCanvas`, `createImageBitmap`, and `convertToBlob()`, avoiding extra offscreen IPC serialization overhead on every capture.
- **Focused-tab + Offscreen clipboard delivery:** Writes `image/png` via `navigator.clipboard.write` in the focused tab on secure contexts, with `src/offscreen/offscreen.html` as a fallback.
- **No persistent screenshot storage:** Captures are never saved to disk or `chrome.storage.local` unless you explicitly save/download them; temporary editor handoff uses `chrome.storage.session` and deletes each entry immediately on read.

---

## Verification

Run unit tests (Node 24+):

```pwsh
node --test tests/unit/*.test.mjs
```

Run real Chrome qualification (requires Chrome for Testing / Chromium + Windows OS clipboard):

```pwsh
node tests/qualification/qualify-chrome.mjs
```

Package release ZIP (`dist/snipsnip-1.0.0.zip`):

```pwsh
pwsh -File scripts/package-release.ps1
```

---

Made by [Toolglass](https://toolglass.co.uk) · [MIT License](LICENSE)
