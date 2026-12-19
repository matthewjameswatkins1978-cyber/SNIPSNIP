import { cssToPhysicalRect, computeFullPageStitchPlan } from './geometry.js';

/**
 * Convert a Blob to a base64 data URL (compatible with service workers, no URL.createObjectURL needed).
 */
export async function blobToDataUrl(blob) {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${blob.type};base64,${btoa(binary)}`;
}

async function decodeDataUrlToBitmap(dataUrl) {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return createImageBitmap(blob);
}

/**
 * Crop a captured visible-tab PNG data URL to the CSS selection rectangle at native resolution.
 */
export async function cropDataUrl(dataUrl, cssRect, viewportWidth, viewportHeight) {
  const bitmap = await decodeDataUrlToBitmap(dataUrl);
  try {
    const phys = cssToPhysicalRect(
      cssRect,
      viewportWidth,
      viewportHeight,
      bitmap.width,
      bitmap.height,
    );
    const canvas = new OffscreenCanvas(phys.width, phys.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(
      bitmap,
      phys.x,
      phys.y,
      phys.width,
      phys.height,
      0,
      0,
      phys.width,
      phys.height,
    );
    const outBlob = await canvas.convertToBlob({ type: 'image/png' });
    return {
      dataUrl: await blobToDataUrl(outBlob),
      width: phys.width,
      height: phys.height,
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Stitch full-page viewport captures into one native-resolution PNG using OffscreenCanvas.
 */
export async function stitchTiles(tiles, totalWidth, totalHeight, viewportWidth, viewportHeight) {
  if (!tiles.length) {
    throw new Error('No tiles provided for stitching');
  }
  const firstBitmap = await decodeDataUrlToBitmap(tiles[0].dataUrl);
  const scaleX = firstBitmap.width / viewportWidth;
  const scaleY = firstBitmap.height / viewportHeight;
  const plan = computeFullPageStitchPlan({
    totalWidth,
    totalHeight,
    viewportWidth,
    viewportHeight,
    scaleX,
    scaleY,
  });

  const canvas = new OffscreenCanvas(plan.canvasWidth, plan.canvasHeight);
  const ctx = canvas.getContext('2d');

  try {
    for (let i = 0; i < tiles.length; i += 1) {
      const tile = tiles[i];
      const bitmap = i === 0 ? firstBitmap : await decodeDataUrlToBitmap(tile.dataUrl);
      try {
        const step = plan.steps[i];
        const srcY = Math.min(step.sourceOffsetY, Math.max(0, bitmap.height - 1));
        const availH = bitmap.height - srcY;
        const drawH = Math.min(availH, plan.canvasHeight - step.drawY);
        const drawW = Math.min(bitmap.width, plan.canvasWidth);
        if (drawH > 0 && drawW > 0) {
          ctx.drawImage(bitmap, 0, srcY, drawW, drawH, 0, step.drawY, drawW, drawH);
        }
      } finally {
        if (i !== 0) {
          bitmap.close();
        }
      }
    }
  } finally {
    firstBitmap.close();
  }

  const outBlob = await canvas.convertToBlob({ type: 'image/png' });
  return {
    dataUrl: await blobToDataUrl(outBlob),
    width: plan.canvasWidth,
    height: plan.canvasHeight,
    truncated: plan.truncated,
  };
}

/**
 * Convert a PNG data URL to JPEG (white background for transparent pixels).
 */
export async function pngToJpegDataUrl(pngDataUrl, quality = 0.92) {
  const bitmap = await decodeDataUrlToBitmap(pngDataUrl);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, bitmap.width, bitmap.height);
    ctx.drawImage(bitmap, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
    return await blobToDataUrl(blob);
  } finally {
    bitmap.close();
  }
}
