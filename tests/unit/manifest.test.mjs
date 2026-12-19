import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

test('manifest.json is valid MV3 with minimal permissions and real icon files', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'SNIPSNIP');
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.action?.default_popup, undefined);
  assert.ok(!manifest.permissions.includes('tabs'));
  assert.ok(!manifest.permissions.includes('<all_urls>'));

  for (const [size, relPath] of Object.entries(manifest.icons)) {
    const abs = path.join(ROOT, relPath);
    assert.ok(fs.existsSync(abs), `Missing icon ${relPath} for size ${size}`);
  }
});

test('runtime extension source has zero external analytics or CDN URLs', () => {
  const runtimeFiles = [
    'manifest.json',
    'background.js',
    'src/shared/constants.js',
    'src/shared/geometry.js',
    'src/shared/imaging.js',
    'src/shared/storage.js',
    'src/content/overlay.js',
    'src/offscreen/offscreen.html',
    'src/offscreen/offscreen.js',
    'src/editor/editor.html',
    'src/editor/editor.css',
    'src/editor/editor.js',
    'src/editor/redaction.js',
    'src/options/options.html',
    'src/options/options.css',
    'src/options/options.js',
  ];

  const allowedExternal = new Set([
    'https://toolglass.co.uk',
    'https://chrome.google.com/webstore',
    'https://chromewebstore.google.com',
  ]);

  for (const rel of runtimeFiles) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const urls = content.match(/https?:\/\/[^\s"'`)>]+/g) || [];
    for (const url of urls) {
      assert.ok(allowedExternal.has(url), `Unexpected external URL in ${rel}: ${url}`);
    }
  }
});
