import { RESTRICTED_URL_PREFIXES, MAX_CANVAS_DIMENSION, MAX_CANVAS_AREA } from './constants.js';

/**
 * Normalize drag coordinates from any direction into positive width/height rectangle.
 */
export function normalizeRect(startX, startY, endX, endY) {
  const x = Math.min(startX, endX);
  const y = Math.min(startY, endY);
  const width = Math.abs(endX - startX);
  const height = Math.abs(endY - startY);
  return { x, y, width, height };
}

/**
 * Clamp a rectangle to [0..maxWidth] x [0..maxHeight].
 */
export function clampRect(rect, maxWidth, maxHeight) {
  const left = Math.max(0, Math.min(rect.x, maxWidth));
  const top = Math.max(0, Math.min(rect.y, maxHeight));
  const right = Math.max(left, Math.min(rect.x + rect.width, maxWidth));
  const bottom = Math.max(top, Math.min(rect.y + rect.height, maxHeight));
  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  };
}

/**
 * Convert CSS-pixel selection rectangle to physical bitmap pixels using empirical
 * bitmap-to-viewport scale, which naturally accounts for DPR and arbitrary browser zoom.
 */
export function cssToPhysicalRect(
  cssRect,
  viewportCssWidth,
  viewportCssHeight,
  bitmapWidth,
  bitmapHeight,
) {
  if (viewportCssWidth <= 0 || viewportCssHeight <= 0 || bitmapWidth <= 0 || bitmapHeight <= 0) {
    throw new RangeError('Viewport and bitmap dimensions must be positive');
  }
  const scaleX = bitmapWidth / viewportCssWidth;
  const scaleY = bitmapHeight / viewportCssHeight;

  const left = Math.max(0, Math.floor(cssRect.x * scaleX));
  const top = Math.max(0, Math.floor(cssRect.y * scaleY));
  const right = Math.min(bitmapWidth, Math.ceil((cssRect.x + cssRect.width) * scaleX));
  const bottom = Math.min(bitmapHeight, Math.ceil((cssRect.y + cssRect.height) * scaleY));

  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

/**
 * Compute scroll steps and master canvas dimensions for full-page stitching,
 * enforcing Canvas 2D memory bounds.
 */
export function computeFullPageStitchPlan({
  totalWidth,
  totalHeight,
  viewportWidth,
  viewportHeight,
  scaleX,
  scaleY,
  maxDimension = MAX_CANVAS_DIMENSION,
  maxArea = MAX_CANVAS_AREA,
}) {
  if (viewportWidth <= 0 || viewportHeight <= 0) {
    throw new RangeError('Viewport dimensions must be positive');
  }
  const safeWidthCss = Math.max(viewportWidth, totalWidth);
  const safeHeightCss = Math.max(viewportHeight, totalHeight);

  const rawCanvasW = Math.round(safeWidthCss * scaleX);
  const rawCanvasH = Math.round(safeHeightCss * scaleY);

  let cappedCanvasW = Math.min(rawCanvasW, maxDimension);
  let cappedCanvasH = Math.min(rawCanvasH, maxDimension);

  if (cappedCanvasW * cappedCanvasH > maxArea) {
    cappedCanvasH = Math.floor(maxArea / cappedCanvasW);
  }

  const maxCssHeight = Math.floor(cappedCanvasH / scaleY);
  const truncated = cappedCanvasW < rawCanvasW || cappedCanvasH < rawCanvasH;
  const targetCssHeight = Math.min(safeHeightCss, maxCssHeight);

  const steps = [];
  if (targetCssHeight <= viewportHeight) {
    steps.push({
      scrollY: 0,
      drawY: 0,
      sourceOffsetY: 0,
      cssHeight: targetCssHeight,
    });
  } else {
    let y = 0;
    while (y < targetCssHeight) {
      const remaining = targetCssHeight - y;
      if (remaining <= viewportHeight) {
        const scrollY = targetCssHeight - viewportHeight;
        const overlapCss = scrollY - y;
        const sourceOffsetY = Math.max(0, Math.round(-overlapCss * scaleY));
        steps.push({
          scrollY,
          drawY: Math.round(y * scaleY),
          sourceOffsetY,
          cssHeight: remaining,
        });
        break;
      }
      steps.push({
        scrollY: y,
        drawY: Math.round(y * scaleY),
        sourceOffsetY: 0,
        cssHeight: viewportHeight,
      });
      y += viewportHeight;
    }
  }

  return {
    steps,
    canvasWidth: Math.min(cappedCanvasW, Math.round(viewportWidth * scaleX)),
    canvasHeight: cappedCanvasH,
    truncated,
  };
}

/**
 * Return true if the URL is a known restricted browser or Web Store page where scripting is disallowed.
 * When tab.url is undefined (e.g. without the "tabs" permission), returns false and lets scripting try/catch handle it.
 */
export function isRestrictedUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const lower = url.toLowerCase();
  return RESTRICTED_URL_PREFIXES.some((prefix) => lower.startsWith(prefix));
}
