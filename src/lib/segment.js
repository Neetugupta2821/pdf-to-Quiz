// Finds the parts of one quiz screenshot by colour:
//   photo (above the blue "Comments / Explanation" bars),
//   question text (light-grey box),
//   answer options (rows below it; the GREEN row is the correct one).
// Pure function: works on raw RGBA pixels, so it runs in the browser and in Node tests.

const isWhite = (r, g, b) => r > 225 && g > 225 && b > 225;
const isInk = (r, g, b) => Math.min(r, g, b) < 225;
const isBlue = (r, g, b) => b > 130 && b - r > 60 && b - g > 20;
const isLightGrey = (r, g, b) =>
  r > 190 && g > 195 && b > 195 && r < 240 && Math.max(r, g, b) - Math.min(r, g, b) < 30 && !isWhite(r, g, b);
const isGreen = (r, g, b) => g > 100 && g - r > 50 && g - b > 25;
const isDark = (r, g, b) => Math.max(r, g, b) < 110;

function runs(flags, minLen = 1) {
  const out = [];
  let start = -1;
  for (let i = 0; i <= flags.length; i++) {
    if (i < flags.length && flags[i]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      if (i - start >= minLen) out.push([start, i - 1]);
      start = -1;
    }
  }
  return out;
}

function mergeRuns(rs, maxGap) {
  const out = [];
  for (const r of rs) {
    const last = out[out.length - 1];
    if (last && r[0] - last[1] - 1 <= maxGap) last[1] = r[1];
    else out.push([r[0], r[1]]);
  }
  return out;
}

export function segmentPage(data, W, H) {
  const s = W / 810; // layout was measured on 810px-wide screenshots
  const warnings = [];
  const at = (x, y) => {
    const i = (y * W + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const rowCount = (y, x0, x1, test) => {
    let n = 0;
    for (let x = x0; x <= x1; x++) {
      const [r, g, b] = at(x, y);
      if (test(r, g, b)) n++;
    }
    return n;
  };

  // 1. Blue bars and the question box (rows by colour, across the full width)
  const blueRows = [], greyRows = [];
  for (let y = 0; y < H; y++) {
    blueRows.push(rowCount(y, 0, W - 1, isBlue) / W > 0.4);
    greyRows.push(rowCount(y, 0, W - 1, isLightGrey) / W > 0.15);
  }
  const blueRuns = mergeRuns(runs(blueRows, Math.round(10 * s)), Math.round(45 * s));
  const greyRuns = mergeRuns(runs(greyRows), Math.round(16 * s)).filter(
    ([a, b]) => b - a + 1 >= 40 * s
  );

  let qBand = null, blueBlock = null;
  for (const g of greyRuns) {
    const blue = blueRuns.find(([, b]) => g[0] - b > 0 && g[0] - b < 80 * s);
    if (blue) { qBand = g; blueBlock = blue; break; }
  }
  if (!qBand) return { photo: null, question: null, options: [], idBar: null, warnings: ['Question box not found'] };

  // 2. Card left/right edges, from the question box rows
  const lefts = [], rights = [];
  for (let y = qBand[0] + 2; y <= qBand[1] - 2; y += Math.max(1, Math.round(5 * s))) {
    let l = -1, r = -1;
    for (let x = 0; x < W; x++) { const p = at(x, y); if (!isWhite(...p)) { l = x; break; } }
    for (let x = W - 1; x >= 0; x--) { const p = at(x, y); if (!isWhite(...p)) { r = x; break; } }
    if (l >= 0) { lefts.push(l); rights.push(r); }
  }
  lefts.sort((a, b) => a - b); rights.sort((a, b) => a - b);
  const cardL = lefts[lefts.length >> 1], cardR = rights[rights.length >> 1];
  const cardW = cardR - cardL + 1;

  // Question text area = light-grey columns of the box (skips number box + arrow)
  const qH = qBand[1] - qBand[0] + 1;
  let qx0 = -1, qx1 = -1;
  for (let x = cardL; x <= cardR; x++) {
    let n = 0;
    for (let y = qBand[0]; y <= qBand[1]; y++) if (isLightGrey(...at(x, y))) n++;
    if (n / qH > 0.4) { if (qx0 < 0) qx0 = x; qx1 = x; }
  }
  const question = qx0 >= 0 ? { x: qx0, y: qBand[0], w: qx1 - qx0 + 1, h: qH } : null;

  // 3. Photo: the tall block of content just above the blue bars.
  //    Grey rows (the page-number bar) act as a barrier so they never join the photo.
  const inkCount = (y) => rowCount(y, cardL, cardR, isInk);
  const above = [], barrier = [];
  for (let yy = 0; yy < blueBlock[0]; yy++) {
    // page-number bar: grey rows that run edge to edge (photos have side margins)
    const edges = rowCount(yy, cardL, cardL + 5, isInk) + rowCount(yy, cardR - 5, cardR, isInk);
    const grey = rowCount(yy, cardL, cardR, isLightGrey) / cardW > 0.4 && edges >= 10;
    barrier.push(grey);
    above.push(!grey && inkCount(yy) > 3);
  }
  const contentRuns = [];
  for (const r of runs(above, Math.round(6 * s))) { // ignore thin shadow lines
    const last = contentRuns[contentRuns.length - 1];
    const gapHasBarrier = last && barrier.slice(last[1] + 1, r[0]).some(Boolean);
    if (last && r[0] - last[1] - 1 <= 30 * s && !gapHasBarrier) last[1] = r[1];
    else contentRuns.push([r[0], r[1]]);
  }
  const photoRun = contentRuns
    .filter(([a, b]) => b - a + 1 >= 80 * s && blueBlock[0] - b < 80 * s)
    .pop();
  let photo = null;
  if (photoRun) {
    const [pTop, pBot] = photoRun;
    let px0 = -1, px1 = -1;
    const ph = pBot - pTop + 1;
    for (let x = cardL; x <= cardR; x++) {
      let n = 0;
      for (let yy = pTop; yy <= pBot; yy += 2) if (isInk(...at(x, yy))) n++;
      if (n / (ph / 2) > 0.1) { if (px0 < 0) px0 = x; px1 = x; }
    }
    if (px0 >= 0) photo = { x: px0, y: pTop, w: px1 - px0 + 1, h: ph };
  } else warnings.push('No photo found');

  // 4. Options: between the thin full-width line under the question box and the next one
  const ink = [];
  for (let yy = 0; yy < H; yy++) ink.push(yy > qBand[1] ? inkCount(yy) : 0);
  const thinLines = runs(ink.map((v) => v >= 0.6 * cardW))
    .filter(([a, b]) => b - a + 1 <= 4 * s)
    .filter(([a, b]) => (ink[a - 1] ?? 0) < 0.1 * cardW && (ink[b + 1] ?? 0) < 0.1 * cardW);
  let oTop = qBand[1] + 1, oBot = H - 1;
  const first = thinLines.find(([a]) => a - qBand[1] < 30 * s);
  if (first) oTop = first[1] + 1;
  const next = thinLines.find(([a]) => a > oTop + 20 * s);
  if (next) oBot = next[0] - 1;

  // Row background is judged on the thin left/right edges of the card, where there is never text.
  const edge = Math.max(3, Math.round(6 * s));
  const rowClass = [];
  for (let yy = oTop; yy <= oBot; yy++) {
    const n = 2 * edge;
    const g = rowCount(yy, cardL, cardL + edge - 1, isGreen) + rowCount(yy, cardR - edge + 1, cardR, isGreen);
    const d = rowCount(yy, cardL, cardL + edge - 1, isDark) + rowCount(yy, cardR - edge + 1, cardR, isDark);
    rowClass.push(g >= 0.7 * n ? 'green' : d >= 0.7 * n ? 'dark' : 'white');
  }
  const textX = Math.round(cardL + 0.15 * cardW);
  const letterX0 = cardL + edge, letterX1 = Math.round(cardL + 0.12 * cardW);
  const items = [];
  for (const cls of ['green', 'dark']) {
    for (const [a, b] of runs(rowClass.map((c) => c === cls), Math.round(15 * s))) {
      items.push({ x: textX, y: oTop + a, w: cardR - textX - edge, h: b - a + 1, bg: cls, valid: true });
    }
  }
  // White areas: each cluster of text lines with a letter on the left is one option.
  // A cluster without that shape (an ad, a pop-up) ends the list of options.
  for (const [a, b] of runs(rowClass.map((c) => c === 'white'))) {
    const flags = [];
    for (let yy = oTop + a; yy <= oTop + b; yy++) flags.push(ink[yy] > 2);
    for (const [c0, c1] of mergeRuns(runs(flags), Math.round(18 * s))) {
      const y0 = oTop + a + c0, y1 = oTop + a + c1;
      const h = y1 - y0 + 1;
      if (h < 8 * s) continue;
      let letter = 0, text = 0, gutter = 0;
      for (let yy = y0; yy <= y1; yy++) {
        letter += rowCount(yy, letterX0, letterX1, isInk);
        text += rowCount(yy, textX, cardR - edge, isInk);
        gutter += rowCount(yy, letterX1 + 1, textX - 1, isInk);
      }
      const gutterArea = h * Math.max(1, textX - letterX1 - 1);
      const valid = letter >= 10 && text >= 10 && gutter < gutterArea * 0.3 && h < 140 * s;
      const pad = Math.round(6 * s);
      const top = Math.max(oTop + a, y0 - pad), bot = Math.min(oTop + b, y1 + pad);
      items.push({ x: textX, y: top, w: cardR - textX - edge, h: bot - top + 1, bg: 'white', valid, big: h >= 20 * s });
    }
  }
  items.sort((p, q) => p.y - q.y);
  const options = [];
  for (const it of items) {
    if (!it.valid) { if (options.length && it.big) break; continue; }
    const { valid, big, ...o } = it;
    o.correct = o.bg === 'green';
    options.push(o);
  }

  const nCorrect = options.filter((o) => o.correct).length;
  if (options.length < 2) warnings.push(`Only ${options.length} option(s) found`);
  if (nCorrect !== 1) warnings.push(nCorrect === 0 ? 'No green (correct) option found' : 'More than one green option');
  // strip holding "Comments  #5277  Save" (upper half of the blue bars), used to spot duplicates
  const idBar = { x: cardL, y: blueBlock[0], w: cardW, h: Math.round((blueBlock[1] - blueBlock[0] + 1) / 2) };
  return { photo, question, options, idBar, warnings };
}
