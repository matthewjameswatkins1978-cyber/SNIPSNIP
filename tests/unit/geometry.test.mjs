import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeRect,
  clampRect,
  cssToPhysicalRect,
  computeFullPageStitchPlan,
  isRestrictedUrl,
} from '../../src/shared/geometry.js';

test('normalizeRect handles forward and reverse drag directions', () => {
  assert.deepEqual(normalizeRect(10, 20, 110, 220), { x: 10, y: 20, width: 100, height: 200 });
  assert.deepEqual(normalizeRect(110, 220, 10, 20), { x: 10, y: 20, width: 100, height: 200 });
  assert.deepEqual(normalizeRect(110, 20, 10, 220), { x: 10, y: 20, width: 100, height: 200 });
});

test('clampRect constrains coordinates to viewport bounds', () => {
  assert.deepEqual(clampRect({ x: -10, y: 5, width: 120, height: 50 }, 100, 40), {
    x: 0,
    y: 5,
    width: 100,
    height: 35,
  });
});

test('cssToPhysicalRect scales accurately across DPR and zoom', () => {
  const phys = cssToPhysicalRect({ x: 100, y: 50, width: 200, height: 150 }, 1000, 800, 2000, 1600);
  assert.deepEqual(phys, { x: 200, y: 100, width: 400, height: 300 });

  const zoom = cssToPhysicalRect({ x: 50, y: 50, width: 200, height: 150 }, 800, 500, 1280, 800);
  assert.deepEqual(zoom, { x: 80, y: 80, width: 320, height: 240 });
});

test('computeFullPageStitchPlan aligns final tile and enforces canvas limits', () => {
  const plan = computeFullPageStitchPlan({
    totalWidth: 1280,
    totalHeight: 2500,
    viewportWidth: 1280,
    viewportHeight: 800,
    scaleX: 1,
    scaleY: 1,
  });
  assert.equal(plan.truncated, false);
  assert.equal(plan.canvasHeight, 2500);
  assert.equal(plan.steps.length, 4);
  assert.equal(plan.steps[3].scrollY, 1700);
  assert.equal(plan.steps[3].drawY, 2400);
  assert.equal(plan.steps[3].sourceOffsetY, 700);

  const capped = computeFullPageStitchPlan({
    totalWidth: 1280,
    totalHeight: 30000,
    viewportWidth: 1280,
    viewportHeight: 800,
    scaleX: 1,
    scaleY: 1,
    maxDimension: 16384,
  });
  assert.equal(capped.truncated, true);
  assert.equal(capped.canvasHeight, 16384);
});

test('isRestrictedUrl identifies restricted URLs and allows unknown undefined URLs', () => {
  assert.equal(isRestrictedUrl('chrome://settings'), true);
  assert.equal(isRestrictedUrl('chrome-extension://abc/page.html'), true);
  assert.equal(isRestrictedUrl('https://chromewebstore.google.com/detail/xyz'), true);
  assert.equal(isRestrictedUrl('https://example.com'), false);
  assert.equal(isRestrictedUrl(undefined), false);
});
