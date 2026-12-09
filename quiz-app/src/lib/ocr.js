// Image helpers + OCR (tesseract.js) for the cropped regions of a page.
import { createWorker } from 'tesseract.js';

export function cropCanvas(src, r, scale = 1) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(r.w * scale));
  c.height = Math.max(1, Math.round(r.h * scale));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  return c;
}

function otsu(hist, total) {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, threshold = 127;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; threshold = i; }
  }
  return threshold;
}

// Black text on white, whatever the row colour was (white text on green/dark rows gets flipped).
export function binarize(canvas, fixedThreshold = null, lightTextIsInk = null) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data, n = d.length / 4;
  const gray = new Uint8Array(n), hist = new Array(256).fill(0);
  for (let i = 0; i < n; i++) {
    const g = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
    gray[i] = g; hist[g]++;
  }
  const t = fixedThreshold ?? otsu(hist, n);
  let below = 0;
  for (let i = 0; i < n; i++) if (gray[i] <= t) below++;
  const bgIsDark = lightTextIsInk ?? below > n / 2;
  for (let i = 0; i < n; i++) {
    const ink = bgIsDark ? gray[i] > t : gray[i] <= t;
    const v = ink ? 0 : 255;
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

const clean = (t) =>
  t.replace(/-\n(?=\p{Ll})/gu, '').replace(/\s+/g, ' ').replace(/\s([,.;:?!])/g, '$1').trim();

export class Ocr {
  async init(onStatus) {
    // Language data downloads once from the tesseract.js CDN, then the browser caches it.
    this.worker = await createWorker(['por', 'eng'], 1, {
      logger: (m) => onStatus?.(m.status, m.progress),
    });
  }
  async text(canvas) {
    await this.worker.setParameters({ tessedit_pageseg_mode: '6', tessedit_char_whitelist: '' });
    const { data } = await this.worker.recognize(canvas);
    return clean(data.text);
  }
  async questionId(canvas) {
    await this.worker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '#0123456789' });
    const { data } = await this.worker.recognize(canvas);
    const m = data.text.match(/(\d{4,6})/);
    return m ? m[1] : null;
  }
  async close() {
    await this.worker?.terminate();
  }
}
