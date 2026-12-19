import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOpaqueRedaction, applyPixelBlur } from '../../src/editor/redaction.js';

function makeImageData(w, h) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = (x * 7 + 13) % 256;
      data[i + 1] = (y * 11 + 29) % 256;
      data[i + 2] = ((x + y) * 5 + 41) % 256;
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

test('applyOpaqueRedaction overwrites 100% of pixels in rect with solid opaque fill', () => {
  const img = makeImageData(40, 40);
  const beforeOutside = Array.from(img.data.slice(0, 4));
  applyOpaqueRedaction(img, { x: 10, y: 10, width: 15, height: 12 }, [17, 19, 23, 255]);

  // Outside remains untouched
  assert.deepEqual(Array.from(img.data.slice(0, 4)), beforeOutside);

  // Inside has zero original pixel data
  for (let y = 10; y < 22; y++) {
    for (let x = 10; x < 25; x++) {
      const i = (y * 40 + x) * 4;
      assert.deepEqual([img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]], [17, 19, 23, 255]);
    }
  }
});

test('applyPixelBlur homogenizes blocks inside rect without touching outside', () => {
  const img = makeImageData(32, 32);
  const beforeOutside = Array.from(img.data.slice(0, 4));
  applyPixelBlur(img, { x: 8, y: 8, width: 16, height: 16 }, 8);
  assert.deepEqual(Array.from(img.data.slice(0, 4)), beforeOutside);

  // Pixels in the same 8x8 block must have identical RGB values
  const p1 = (8 * 32 + 8) * 4;
  const p2 = (15 * 32 + 15) * 4;
  assert.deepEqual(
    [img.data[p1], img.data[p1 + 1], img.data[p1 + 2]],
    [img.data[p2], img.data[p2 + 1], img.data[p2 + 2]],
  );
});
