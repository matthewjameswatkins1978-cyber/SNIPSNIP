# Privacy Policy — SNIPSNIP

**Publisher:** Toolglass (https://toolglass.co.uk)
**Effective Date:** December 19, 2026

SNIPSNIP is designed from the ground up to operate completely locally on your device.

## Data Collection

**SNIPSNIP collects zero data.**

- **No telemetry or analytics:** SNIPSNIP contains no analytics SDKs, crash reporters, or usage tracking.
- **No external network requests:** SNIPSNIP never transmits screenshots, URLs, page contents, or preferences to any server.
- **No accounts:** No sign-in, registration, or identity is required or supported.
- **No persistent screenshot storage:** Captured screenshots exist only in memory, on your operating system clipboard (when *Automatically copy* is enabled), or in your chosen Downloads folder (when you save a file). Temporary handoff to the optional editor uses `chrome.storage.session` in memory and is deleted immediately when opened or when the browser closes.

## Local Preferences

Your 5 extension preferences (*Automatically copy*, *Automatically save*, *Automatically open editor*, *Capture confirmation*, and *Default format*) are stored locally in `chrome.storage.local` on your device and never leave your browser.

## Browser Permissions

SNIPSNIP requests only the minimum Manifest V3 permissions required to function:

- `activeTab` & `scripting`: Access the active tab only when you explicitly invoke SNIPSNIP to render the selection overlay, scroll during full-page capture, or restore page state.
- `contextMenus`: Provide right-click menu options for area, visible, and full-page capture.
- `storage`: Save your local preferences (`storage.local`) and ephemeral editor handoff (`storage.session`).
- `offscreen` & `clipboardWrite`: Copy captured PNG images reliably to your operating system clipboard.
- `downloads`: Save PNG or JPEG screenshots to your Downloads folder only when you enable *Automatically save* or click Save in the editor.

## Contact

Questions regarding this policy can be directed to Toolglass via https://toolglass.co.uk.
