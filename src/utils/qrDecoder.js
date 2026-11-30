import jsQR from 'jsqr';

/**
 * Extracts a packaging token from a scanned QR string or URL.
 * Supports /f/<token>, /scan/<token>, ?token=<token>, or raw token strings.
 */
export function extractTokenFromQR(rawValue) {
  const raw = (rawValue || '').trim();
  if (!raw) return '';

  const pathMatch = raw.match(/\/(?:f|scan)\/([a-zA-Z0-9_-]+)/i);
  if (pathMatch?.[1]) return pathMatch[1];

  const queryMatch = raw.match(/[?&]token=([a-zA-Z0-9_-]+)/i);
  if (queryMatch?.[1]) return queryMatch[1];

  return raw;
}

/**
 * Runs jsQR on an HTMLImageElement scaled to a target max dimension.
 */
function scanImageAtScale(img, maxDim) {
  const scale = maxDim ? Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight)) : 1;
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // Fill white background in case PNG/SVG screenshot has transparency
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const imageData = ctx.getImageData(0, 0, width, height);
  const code = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
  return code?.data || null;
}

/**
 * Decodes a QR code from an uploaded image File across all browsers (Desktop & Mobile).
 * Returns { token, rawValue } or null if no QR code could be read.
 */
export async function decodeQRFromImageFile(file) {
  if (!file) return null;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image file'));
      el.src = objectUrl;
    });

    // Try native/scaled resolutions — high-res phone photos often decode cleaner at ~1000px or ~600px
    const raw =
      scanImageAtScale(img, 1200) ||
      scanImageAtScale(img, 700) ||
      scanImageAtScale(img, 0);

    if (raw) {
      return { rawValue: raw, token: extractTokenFromQR(raw) };
    }

    // Optional native BarcodeDetector fallback
    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const codes = await detector.detect(img);
        if (codes.length > 0 && codes[0].rawValue) {
          return {
            rawValue: codes[0].rawValue,
            token: extractTokenFromQR(codes[0].rawValue)
          };
        }
      } catch {
        // Ignore BarcodeDetector errors
      }
    }

    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Decodes a QR code from a live <video> element frame using an offscreen canvas.
 */
export function decodeQRFromVideoFrame(videoEl, canvasEl) {
  if (!videoEl || !canvasEl || videoEl.readyState < 2 || !videoEl.videoWidth || !videoEl.videoHeight) {
    return null;
  }

  // Cap processing resolution to 640px wide for smooth 250ms scanning
  const maxWidth = 640;
  const scale = Math.min(1, maxWidth / videoEl.videoWidth);
  const width = Math.max(1, Math.round(videoEl.videoWidth * scale));
  const height = Math.max(1, Math.round(videoEl.videoHeight * scale));

  if (canvasEl.width !== width) canvasEl.width = width;
  if (canvasEl.height !== height) canvasEl.height = height;

  const ctx = canvasEl.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(videoEl, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  const code = jsQR(imageData.data, width, height, { inversionAttempts: 'dontInvert' });
  if (!code?.data) return null;

  return { rawValue: code.data, token: extractTokenFromQR(code.data) };
}
