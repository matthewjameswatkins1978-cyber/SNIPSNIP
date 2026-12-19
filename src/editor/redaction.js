/**
 * Pure ImageData pixel-manipulation utilities for irreversible redaction and blur.
 */

function clampRegion(rect, width, height) {
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(width, Math.ceil(rect.x + rect.width));
  const y1 = Math.min(height, Math.ceil(rect.y + rect.height));
  return { x0, y0, x1, y1 };
}

/**
 * Irreversibly overwrite every pixel in rect with a solid opaque color.
 * Zero original pixel data or alpha remains in the target region.
 */
export function applyOpaqueRedaction(imageData, rect, fillRgba = [17, 19, 23, 255]) {
  const { width, height, data } = imageData;
  const { x0, y0, x1, y1 } = clampRegion(rect, width, height);
  const [r, g, b, a] = fillRgba;

  for (let y = y0; y < y1; y += 1) {
    let idx = (y * width + x0) * 4;
    for (let x = x0; x < x1; x += 1) {
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = a;
      idx += 4;
    }
  }
  return imageData;
}

/**
 * Pixelate (block-average) pixels inside rect in-place.
 */
export function applyPixelBlur(imageData, rect, blockSize = 12) {
  const { width, height, data } = imageData;
  const { x0, y0, x1, y1 } = clampRegion(rect, width, height);
  const step = Math.max(4, Math.round(blockSize));

  for (let by = y0; by < y1; by += step) {
    const byEnd = Math.min(y1, by + step);
    for (let bx = x0; bx < x1; bx += step) {
      const bxEnd = Math.min(x1, bx + step);
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let aSum = 0;
      let count = 0;

      for (let y = by; y < byEnd; y += 1) {
        let idx = (y * width + bx) * 4;
        for (let x = bx; x < bxEnd; x += 1) {
          rSum += data[idx];
          gSum += data[idx + 1];
          bSum += data[idx + 2];
          aSum += data[idx + 3];
          count += 1;
          idx += 4;
        }
      }

      if (count === 0) continue;
      const rAvg = Math.round(rSum / count);
      const gAvg = Math.round(gSum / count);
      const bAvg = Math.round(bSum / count);
      const aAvg = Math.round(aSum / count);

      for (let y = by; y < byEnd; y += 1) {
        let idx = (y * width + bx) * 4;
        for (let x = bx; x < bxEnd; x += 1) {
          data[idx] = rAvg;
          data[idx + 1] = gAvg;
          data[idx + 2] = bAvg;
          data[idx + 3] = aAvg;
          idx += 4;
        }
      }
    }
  }
  return imageData;
}
