# SNIPSNIP — Qualification Report

**Product:** SNIPSNIP v1.0.0 (Toolglass)
**Target Browser:** Google Chrome for Testing `158.0.8127.88` (Windows 11, display scaling `1.605×` DPR)
**Branch:** `dev/snipsnip-001`
**Date:** December 19, 2026

---

## 1. Automated Unit Tests

Command: `node --test tests/unit/*.test.mjs`

- **Result:** `9/9 passed` (`0 failed`, `0 skipped`, `116.5 ms`)
- **Coverage:**
  - `tests/unit/geometry.test.mjs`: `normalizeRect` (forward & reverse drag), `clampRect`, `cssToPhysicalRect` (DPR & browser zoom scaling), `computeFullPageStitchPlan` (final-tile overlap & `16384` px canvas cap), `isRestrictedUrl`.
  - `tests/unit/redaction.test.mjs`: `applyOpaqueRedaction` (100% pixel-buffer overwrite in target rect, untouched exterior), `applyPixelBlur` (block-averaged pixelation in target rect). *(Note: `src/editor/redaction.js` remains tested and available as a pure helper module; drawing/redaction buttons were removed from the editor toolbar per user preference.)*
  - `tests/unit/manifest.test.mjs`: Manifest V3 schema, absence of `host_permissions` / `tabs` / `<all_urls>` / `default_popup`, existence of all declared icon PNGs, zero external analytics/CDN URLs across all runtime files.

---

## 2. Real Chrome 158 Qualification Results

Command: `node tests/qualification/qualify-chrome.mjs`
Real OS clipboard verified via `tests/qualification/check-clipboard.ps1` (`System.Windows.Forms.Clipboard::GetImage()`), clearing the clipboard before every test case.

| Qualification Check | Observed Result | Status |
|---|---|---|
| Area capture (forward drag, Q1 `#E03131`) | OS clipboard PNG `322 × 242 px` at `1.605×` DPR; center RGB `[224, 49, 49, 255]`; `"Copied!"` toast shown | PASS |
| Area capture (reverse drag, Q4 `#F08C00`) | OS clipboard PNG `322 × 194 px`; center RGB `[240, 140, 0, 255]` | PASS |
| Visible webpage capture (`Alt+Shift+V`) | OS clipboard PNG `2034 × 1045 px`; top-left `[224, 49, 49, 255]`, bottom-right `[240, 140, 0, 255]` | PASS |
| Browser zoom (`150%` via `chrome.tabs.setZoom`) | OS clipboard PNG `241 × 242 px`; center RGB `[224, 49, 49, 255]` | PASS |
| Full-page stitching & sticky headers (`/long.html`) | Stitched PNG `2034 × 5779 px`; sticky header (`[112, 72, 232]`) present at top-left and absent from lower center; `scrollY` restored to `300`; sticky header & fixed footer `visibility` restored to `visible` | PASS |
| Overlay one-click **Full page** button | Clicking `#snipsnip-fullpage-btn` inside the snip bar captured `2034 × 5779 px` full page directly to OS clipboard | PASS |
| Escape cancellation | Selection overlay removed; OS clipboard remained empty (`hasImage: false`) | PASS |
| Streamlined editor (`Undo`, `Redo`, `Copy`, `Save PNG`, `Save JPEG`, `Exit`) | Opened via toast `Edit` button; `0` drawing tool buttons and `0` swatches; Copy wrote `[224, 49, 49, 255]` to OS clipboard; Exit closed the editor tab | PASS |
| PNG & JPEG export validity | `image/png` (`data:image/png;base64,iVBOR...`) and `image/jpeg` (`data:image/jpeg;base64,/9j/...`) verified | PASS |
| Restricted page recovery (`chrome://version`) | Handled cleanly without uncaught exceptions | PASS |
| Repeated captures (5 consecutive visible) | 5/5 succeeded; end-to-end test-harness timings `1960, 1903, 1986, 1912, 1975 ms` (note: includes PowerShell Win32 shortcut + polling subprocess overhead) | PASS |
| Zero external network activity | CDP `Network.requestWillBeSent` audit recorded `0` external requests (`[]`) | PASS |

---

## 3. Package Size & Permission Audit

Command: `pwsh -File scripts/package-release.ps1`

- **Unpacked runtime size:** `82,929 bytes` (**80.99 KB**) — well under the `250 KB` target.
- **Release ZIP (`dist/snipsnip-1.0.0.zip`):** `34,359 bytes` (**33.55 KB**).
- **Permissions:** `activeTab`, `scripting`, `contextMenus`, `storage`, `offscreen`, `clipboardWrite`, `downloads`. No `host_permissions`, no `tabs`, no `<all_urls>`.

---

## 4. Architectural Decisions

1. **In-worker `OffscreenCanvas` (`src/shared/imaging.js`):** Cropping, full-page stitching, and PNG→JPEG conversion run directly in the MV3 service worker via `OffscreenCanvas` + `createImageBitmap` + `convertToBlob()` instead of shuttling multi-megabyte data URLs through an offscreen document on every capture.
2. **Focused-tab clipboard write with offscreen fallback:** `writePngToClipboard` writes `image/png` via `navigator.clipboard.write` in the focused tab on secure contexts (`https://`, `http://localhost`, `http://127.0.0.1`) and falls back to `src/offscreen/offscreen.html` when needed.

---

## 5. Known Limitations & Notes

- **Canvas 2D height/area cap:** Very tall pages exceeding `16,384 px` physical height or `64,000,000 px²` area are truncated at the safe Canvas 2D boundary with a user notification rather than risking an OOM crash.
- **Nested scroll containers:** Full-page capture scrolls the root document (`window.scrollTo`), so apps using an inner `overflow: auto` container instead of document scrolling capture only the visible portion of that inner container.
- **Offscreen clipboard on non-secure HTTP:** In Chrome, `navigator.clipboard.write()` in an unfocused offscreen document can be rejected if the active page is an insecure `http://` origin (excluding `localhost`/`127.0.0.1`).
- **Tab-switch abort during full-page capture:** Guarded by `chrome.tabs.onActivated`, `onRemoved`, and `onUpdated` in `background.js`, verified by code inspection; not triggered as an automated CDP sub-case in `qualify-chrome.mjs`.
- **End-to-end latency measurement:** `qualify-chrome.mjs` timings (~1.9s) include PowerShell subprocess startup for `SendInput` and polling `System.Windows.Forms.Clipboard` every 150ms; native capture-to-crop without test harness polling is faster, though exact sub-500ms browser-internal timing was not separately isolated.
