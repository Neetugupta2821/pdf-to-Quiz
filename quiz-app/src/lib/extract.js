// PDF -> list of draft questions. Every page is rendered with pdf.js, split into
// photo / question / options by segment.js, then the text parts are OCR'd.
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { segmentPage } from './segment.js';
import { Ocr, cropCanvas, binarize } from './ocr.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

const RENDER_WIDTH = 1620; // 2x the 810px screenshots: sharp enough for OCR
const PHOTO_MAX_WIDTH = 720;

async function renderPage(pdf, n) {
  const page = await pdf.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: RENDER_WIDTH / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  page.cleanup();
  return canvas;
}

function photoDataUrl(pageCanvas, rect) {
  const scale = Math.min(1, PHOTO_MAX_WIDTH / rect.w);
  return cropCanvas(pageCanvas, rect, scale).toDataURL('image/jpeg', 0.82);
}

/**
 * @param {File} file
 * @param {(p: {page:number,total:number,stage:string}) => void} onProgress
 * @param {{ ocr?: { text(c): Promise<string>, questionId(c): Promise<string|null> } , signal?: AbortSignal }} opts
 */
export async function extractQuestions(file, onProgress, { signal, ocr } = {}) {
  const task = pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const pdf = await task.promise;
  const total = pdf.numPages;
  let ownOcr = null;
  if (!ocr) {
    onProgress({ page: 0, total, stage: 'Loading text reader (first time downloads ~15 MB)…' });
    ownOcr = ocr = new Ocr();
    await ocr.init();
  }
  const drafts = [];
  try {
    for (let n = 1; n <= total; n++) {
      if (signal?.aborted) break;
      onProgress({ page: n, total, stage: 'Reading page' });
      const canvas = await renderPage(pdf, n);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const seg = segmentPage(data, canvas.width, canvas.height);

      const draft = {
        page: n,
        sourceId: null,
        question: '',
        options: [],
        answer: seg.options.findIndex((o) => o.correct),
        image: seg.photo ? photoDataUrl(canvas, seg.photo) : null,
        warnings: [...seg.warnings],
      };
      if (seg.idBar) {
        const b = seg.idBar;
        const strip = { x: b.x + Math.round(0.4 * b.w), y: b.y, w: Math.round(0.3 * b.w), h: Math.round(0.95 * b.h) };
        draft.sourceId = await ocr.questionId(binarize(cropCanvas(canvas, strip, 1.5), 170, true));
      }
      if (seg.question) draft.question = await ocr.text(binarize(cropCanvas(canvas, seg.question)));
      for (const o of seg.options) draft.options.push(await ocr.text(binarize(cropCanvas(canvas, o))));

      if (!draft.question) draft.warnings.push('Question text is empty');
      if (draft.options.some((t) => !t)) draft.warnings.push('An option is empty');
      drafts.push(draft);
      canvas.width = canvas.height = 0; // free memory
    }
  } finally {
    await ownOcr?.close();
    await task.destroy();
  }
  return drafts;
}
