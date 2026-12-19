<p align="center">
  <img src="store-assets/snipsnip-artwork-source.jpeg" alt="SNIPSNIP — A screenshot tool. Not a business model." width="760" />
</p>

# SNIPSNIP

**Click. Drag. Paste.**

A fast, open-source screenshot extension for Chrome and Chromium by [Toolglass](https://toolglass.co.uk).

A screenshot tool, not a business model — no accounts, no advertising, no telemetry, no tracking, no subscriptions, no watermarks, and no external services.

---

## Core Experience

1. Click the **SNIPSNIP** toolbar icon (or press `Alt+Shift+S`).
2. **Drag** anywhere on the page to crop a region — or click **Full page**, **Visible**, or **Cancel** on the compact top bar.
3. Release the mouse: SNIPSNIP captures at native display resolution, copies the real PNG image directly to your operating system clipboard, and displays a discreet **Copied!** confirmation.
4. Press `Ctrl+V` anywhere to paste immediately.

---

## Capture Modes & Keyboard Shortcuts

| Mode | In-Page Trigger | Shortcut | Context Menu |
|---|---|---|---|
| **Selected area** | Toolbar icon click + drag | `Alt+Shift+S` | **Snip selected area** |
| **Full webpage** | **Full page** button on snip bar | `Alt+Shift+F` | **Snip full webpage** |
| **Visible webpage** | **Visible** button on snip bar | `Alt+Shift+V` | **Snip visible webpage** |

Customize shortcuts anytime at `chrome://extensions/shortcuts`.

---

## Optional Review & Export View

Click **Edit** on the confirmation pill (or enable *Automatically open editor* in Preferences) to open the clean capture view:

- **Undo** (`Ctrl+Z`) and **Redo** (`Ctrl+Y` / `Ctrl+Shift+Z`)
- **Copy** (real PNG to clipboard)
- **Save PNG** and **Save JPEG** (zero watermarks)
- **Exit** (`Esc`) to close the tab cleanly

---

## Preferences

Open **SNIPSNIP Preferences** via extension options or the right-click menu:

- **Automatically copy:** ON (default)
- **Automatically save:** OFF (default)
- **Automatically open editor:** OFF (default)
- **Capture confirmation:** ON (default)
- **Default format:** PNG (default) or JPEG

---

## Installation (Chrome / Chromium)

No build step or runtime dependencies required:

1. Download or clone this repository (or unzip `snipsnip-1.0.0.zip`).
2. Open `chrome://extensions`.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the `SNIPSNIP` folder containing `manifest.json`.
5. Pin **SNIPSNIP** to your toolbar for one-click access.

---

## Privacy & Architecture

- **Minimal Manifest V3 permissions:** `activeTab`, `scripting`, `contextMenus`, `storage`, `offscreen`, `clipboardWrite`, `downloads`. No `host_permissions`, no `tabs`, and no `<all_urls>`.
- **Zero network activity:** Never sends screenshots, URLs, or telemetry anywhere. See [PRIVACY.md](PRIVACY.md).
- **No persistent screenshot storage:** Captures live only in memory, your OS clipboard, or your chosen Downloads folder. Temporary handoff to the review view uses `chrome.storage.session` and is deleted immediately on read.
- **Fast native imaging:** Cropping, full-page stitching (with sticky/fixed header deduplication and automatic scroll/style restoration), and PNG-to-JPEG conversion run directly in the service worker via `OffscreenCanvas`.

---

## Development & Qualification

```pwsh
# Unit tests (Node 24+)
node --test tests/unit/*.test.mjs

# Real Chrome qualification (Chrome for Testing + Windows OS clipboard verification)
node tests/qualification/qualify-chrome.mjs

# Package release ZIP (dist/snipsnip-1.0.0.zip)
pwsh -File scripts/package-release.ps1
```

See [QUALIFICATION_REPORT.md](QUALIFICATION_REPORT.md) for measured Chrome 158 test results and known limitations.

---

Made by [Toolglass](https://toolglass.co.uk) · [MIT License](LICENSE) · [Privacy Policy](PRIVACY.md) · [Third-Party Notices](THIRD_PARTY_NOTICES.md)
