// Crossed Wires v27 (Step 3) | v26 + full-16-frame orbit consensus gate + surgical rival-bulb bijection check.
const ROI_Y0 = 78;
const ROI_Y1 = 447;
const RH = ROI_Y1 - ROI_Y0 + 1; // 370
const RX = 9.5;
const RY = 7.5;
const NUM_FRAMES = 16;
const SAMPLE_TIMES = [0, 200, 400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800, 3000];

// 8 evenly-spaced relative frames (stride 2) ordered maximally apart for instant rejection
const N_CHECK = 8;
const T_OFF = [8, 4, 12, 2, 10, 6, 14, 0];
const SX_A = new Float64Array(N_CHECK);
const SX_B = new Float64Array(N_CHECK);
const SY_A = new Float64Array(N_CHECK);
const SY_B = new Float64Array(N_CHECK);
for (let k = 0; k < N_CHECK; k++) {
  const th = (2 * Math.PI * T_OFF[k]) / NUM_FRAMES;
  const s = Math.sin(th), c1 = Math.cos(th) - 1.0;
  SX_A[k] = RX * s;
  SX_B[k] = RX * c1;
  SY_A[k] = RY * c1;
  SY_B[k] = -RY * s;
}
const SA0 = SX_A[0], SB0 = SX_B[0], TA0 = SY_A[0], TB0 = SY_B[0];
const SA1 = SX_A[1], SB1 = SX_B[1], TA1 = SY_A[1], TB1 = SY_B[1];
const SA2 = SX_A[2], SB2 = SX_B[2], TA2 = SY_A[2], TB2 = SY_B[2];
const SA3 = SX_A[3], SB3 = SX_B[3], TA3 = SY_A[3], TB3 = SY_B[3];
const SA4 = SX_A[4], SB4 = SX_B[4], TA4 = SY_A[4], TB4 = SY_B[4];
const SA5 = SX_A[5], SB5 = SX_B[5], TA5 = SY_A[5], TB5 = SY_B[5];
const SA6 = SX_A[6], SB6 = SX_B[6], TA6 = SY_A[6], TB6 = SY_B[6];
const SA7 = SX_A[7], SB7 = SX_B[7], TA7 = SY_A[7], TB7 = SY_B[7];

// Orthogonal phase schedules
const FWD_SHIFTS = [0, 9, 4, 13, 2, 6];
const REV_SHIFTS = [0, 9, 4, 13];

// Coarse initial (a, b) disk (69 points)
const INIT_A = [0];
const INIT_B = [0];
for (const [r, n] of [[0.30, 8], [0.60, 12], [0.85, 16], [1.02, 20], [1.18, 12]]) {
  for (let k = 0; k < n; k++) {
    const ang = (2 * Math.PI * k) / n;
    INIT_A.push(r * Math.cos(ang));
    INIT_B.push(r * Math.sin(ang));
  }
}
const INIT_LEN = INIT_A.length;

// Tiered local search around predicted (a, b): center, r=0.12 (6), r=0.26 (8), r=0.44 (10)
const INV_RAW = 1.0 / 389.0;
const RAW_SCALE = 389.0;
const D_PEN_RAW = 0.35 * RAW_SCALE;
const LOC_DA = [0];
const LOC_DB = [0];
const LOC_RAW_PEN = [0];
for (const [r, n] of [[0.12, 6], [0.26, 8], [0.44, 10]]) {
  for (let k = 0; k < n; k++) {
    const ang = (2 * Math.PI * k) / n;
    LOC_DA.push(r * Math.cos(ang));
    LOC_DB.push(r * Math.sin(ang));
    LOC_RAW_PEN.push(Math.round(D_PEN_RAW * r));
  }
}
const LOC_LEN = LOC_DA.length;

const REF_DA = [0, 0.08, -0.08, 0.04, -0.04, 0.04, -0.04];
const REF_DB = [0, 0, 0, 0.069, 0.069, -0.069, -0.069];
const DTHS = [-1.12, -0.72, -0.36, 0.0, 0.36, 0.72, 1.12];
const STEER_COS = DTHS.map((a) => Math.cos(a));
const STEER_SIN = DTHS.map((a) => Math.sin(a));
const MAX_AB2 = 1.38 * 1.38;
const MAX_TRACE_COST = 200;
const ROUND_BUDGET_MS = 1050;
// Reserve ~450ms total for unmeasured SDK setup + frame transfer + teardown.
const MAX_DC_W = 4.0;

const STATE_FRAMES = [];
let STATE_BULB = -1;
let STATE_W = 720;
let STATE_DONE = false;
let STATE_CAPTURE_MS = 0;

function detectBulb(width, height, pixels) {
  const u32 = new Uint32Array(pixels.buffer, pixels.byteOffset, width * height);
  const scores = new Float32Array(12);
  const yHi = height < 72 ? height : 72;
  for (let y = 14; y < yHi; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const c = u32[row + x];
      const r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
      if (r > 180 && g > 140 && r - b > 60) {
        const idx = ((x - 29.5) / 60.0 + 0.5) | 0;
        if (idx >= 0 && idx < 12) scores[idx] += (r - b) + (g - b) * 0.5;
      }
    }
  }
  let best = 0;
  for (let i = 1; i < 12; i++) if (scores[i] > scores[best]) best = i;
  return best;
}

function extractFrame(width, height, pixels) {
  const u32 = new Uint32Array(pixels.buffer, pixels.byteOffset, width * height);
  return u32.slice(ROI_Y0 * width, (ROI_Y1 + 1) * width);
}

// A solid wire pixel already scores 389, so it cannot lower the running minimum.
const SOLID_WIRE = 0xfff2e37c;

// Unrolled integer NN raw alpha (0..389) over 8 frames
function minRaw8(f0, f1, f2, f3, f4, f5, f6, f7, W, wm1, hm1, px, py, a, b, cutoff) {
  let mn = 389, qx, qy, c, g, bch, raw;

  qx = (px + a * SA0 + b * SB0 + 0.5) | 0; qy = (py + a * TA0 + b * TB0 + 0.5) | 0;
  if (qx < 0 || qy < 0 || qx > wm1 || qy > hm1) return 0;
  c = f0[qy * W + qx];
  if (c !== SOLID_WIRE) {
    g = (c >>> 8) & 255; if (g <= 75) return 0;
    bch = (c >>> 16) & 255; if (bch <= g - 12 || g <= (c & 255) + 15) return 0;
    raw = g + bch - 80; if (raw < mn) { mn = raw; if (mn <= cutoff) return mn; }
  }

  qx = (px + a * SA1 + b * SB1 + 0.5) | 0; qy = (py + a * TA1 + b * TB1 + 0.5) | 0;
  if (qx < 0 || qy < 0 || qx > wm1 || qy > hm1) return 0;
  c = f1[qy * W + qx];
  if (c !== SOLID_WIRE) {
    g = (c >>> 8) & 255; if (g <= 75) return 0;
    bch = (c >>> 16) & 255; if (bch <= g - 12 || g <= (c & 255) + 15) return 0;
    raw = g + bch - 80; if (raw < mn) { mn = raw; if (mn <= cutoff) return mn; }
  }

  qx = (px + a * SA2 + b * SB2 + 0.5) | 0; qy = (py + a * TA2 + b * TB2 + 0.5) | 0;
  if (qx < 0 || qy < 0 || qx > wm1 || qy > hm1) return 0;
  c = f2[qy * W + qx];
  if (c !== SOLID_WIRE) {
    g = (c >>> 8) & 255; if (g <= 75) return 0;
    bch = (c >>> 16) & 255; if (bch <= g - 12 || g <= (c & 255) + 15) return 0;
    raw = g + bch - 80; if (raw < mn) { mn = raw; if (mn <= cutoff) return mn; }
  }

  qx = (px + a * SA3 + b * SB3 + 0.5) | 0; qy = (py + a * TA3 + b * TB3 + 0.5) | 0;
  if (qx < 0 || qy < 0 || qx > wm1 || qy > hm1) return 0;
  c = f3[qy * W + qx];
  if (c !== SOLID_WIRE) {
    g = (c >>> 8) & 255; if (g <= 75) return 0;
    bch = (c >>> 16) & 255; if (bch <= g - 12 || g <= (c & 255) + 15) return 0;
    raw = g + bch - 80; if (raw < mn) { mn = raw; if (mn <= cutoff) return mn; }
  }

  qx = (px + a * SA4 + b * SB4 + 0.5) | 0; qy = (py + a * TA4 + b * TB4 + 0.5) | 0;
  if (qx < 0 || qy < 0 || qx > wm1 || qy > hm1) return 0;
  c = f4[qy * W + qx];
  if (c !== SOLID_WIRE) {
    g = (c >>> 8) & 255; if (g <= 75) return 0;
    bch = (c >>> 16) & 255; if (bch <= g - 12 || g <= (c & 255) + 15) return 0;
    raw = g + bch - 80; if (raw < mn) { mn = raw; if (mn <= cutoff) return mn; }
  }

  qx = (px + a * SA5 + b * SB5 + 0.5) | 0; qy = (py + a * TA5 + b * TB5 + 0.5) | 0;
  if (qx < 0 || qy < 0 || qx > wm1 || qy > hm1) return 0;
  c = f5[qy * W + qx];
  if (c !== SOLID_WIRE) {
    g = (c >>> 8) & 255; if (g <= 75) return 0;
    bch = (c >>> 16) & 255; if (bch <= g - 12 || g <= (c & 255) + 15) return 0;
    raw = g + bch - 80; if (raw < mn) { mn = raw; if (mn <= cutoff) return mn; }
  }

  qx = (px + a * SA6 + b * SB6 + 0.5) | 0; qy = (py + a * TA6 + b * TB6 + 0.5) | 0;
  if (qx < 0 || qy < 0 || qx > wm1 || qy > hm1) return 0;
  c = f6[qy * W + qx];
  if (c !== SOLID_WIRE) {
    g = (c >>> 8) & 255; if (g <= 75) return 0;
    bch = (c >>> 16) & 255; if (bch <= g - 12 || g <= (c & 255) + 15) return 0;
    raw = g + bch - 80; if (raw < mn) { mn = raw; if (mn <= cutoff) return mn; }
  }

  qx = (px + a * SA7 + b * SB7 + 0.5) | 0; qy = (py + a * TA7 + b * TB7 + 0.5) | 0;
  if (qx < 0 || qy < 0 || qx > wm1 || qy > hm1) return 0;
  c = f7[qy * W + qx];
  if (c !== SOLID_WIRE) {
    g = (c >>> 8) & 255; if (g <= 75) return 0;
    bch = (c >>> 16) & 255; if (bch <= g - 12 || g <= (c & 255) + 15) return 0;
    raw = g + bch - 80; if (raw < mn) mn = raw;
  }
  return mn;
}

function sampBilin(arr, W, x, y) {
  if (x < 0 || y < 0) return 0;
  const x0 = x | 0, y0 = y | 0;
  if (x0 >= W - 1 || y0 >= RH - 1) return 0;
  const fx = x - x0, fy = y - y0;
  const i = y0 * W + x0;
  let c, g, bch, r, a00 = 0, a10 = 0, a01 = 0, a11 = 0;
  c = arr[i]; g = (c >>> 8) & 255; if (g > 75) { bch = (c >>> 16) & 255; r = c & 255; if (bch > g - 12 && g > r + 15) { a00 = g + bch - 80; if (a00 > 389) a00 = 389; } }
  c = arr[i + 1]; g = (c >>> 8) & 255; if (g > 75) { bch = (c >>> 16) & 255; r = c & 255; if (bch > g - 12 && g > r + 15) { a10 = g + bch - 80; if (a10 > 389) a10 = 389; } }
  c = arr[i + W]; g = (c >>> 8) & 255; if (g > 75) { bch = (c >>> 16) & 255; r = c & 255; if (bch > g - 12 && g > r + 15) { a01 = g + bch - 80; if (a01 > 389) a01 = 389; } }
  c = arr[i + W + 1]; g = (c >>> 8) & 255; if (g > 75) { bch = (c >>> 16) & 255; r = c & 255; if (bch > g - 12 && g > r + 15) { a11 = g + bch - 80; if (a11 > 389) a11 = 389; } }
  const v0 = a00 + (a10 - a00) * fx;
  const v1 = a01 + (a11 - a01) * fx;
  return v0 + (v1 - v0) * fy;
}

function minBilinRaw8(phaseFrames, W, px, py, a, b, cutoff) {
  let mn = 389.0;
  for (let k = 0; k < N_CHECK; k++) {
    const v = sampBilin(phaseFrames[k], W, px + a * SX_A[k] + b * SX_B[k], py + a * SY_A[k] + b * SY_B[k]);
    if (v < mn) {
      mn = v;
      if (mn <= cutoff) return mn;
    }
  }
  return mn;
}

function sampNNRaw(arr, W, x, y) {
  const qx = (x + 0.5) | 0, qy = (y + 0.5) | 0;
  if (qx < 0 || qy < 0 || qx >= W || qy >= RH) return 0;
  const c = arr[qy * W + qx];
  if (c === SOLID_WIRE) return 389;
  const g = (c >>> 8) & 255;
  if (g <= 75) return 0;
  const bch = (c >>> 16) & 255;
  if (bch <= g - 12 || g <= (c & 255) + 15) return 0;
  const v = g + bch - 80;
  return v > 389 ? 389 : v;
}

function initAB(phaseFrames, W, px, py) {
  const f0 = phaseFrames[0], f1 = phaseFrames[1], f2 = phaseFrames[2], f3 = phaseFrames[3];
  const f4 = phaseFrames[4], f5 = phaseFrames[5], f6 = phaseFrames[6], f7 = phaseFrames[7];
  const wm1 = W - 1, hm1 = RH - 1;
  let bestMn = -1, bestA = 0, bestB = 0;
  for (let k = 0; k < INIT_LEN; k++) {
    const a = INIT_A[k], b = INIT_B[k];
    const mn = minRaw8(f0, f1, f2, f3, f4, f5, f6, f7, W, wm1, hm1, px, py, a, b, bestMn);
    if (mn > bestMn) { bestMn = mn; bestA = a; bestB = b; }
  }
  if (bestMn < 183) {
    for (let k = 0; k < INIT_LEN; k++) {
      const a = INIT_A[k], b = INIT_B[k];
      const mn = minBilinRaw8(phaseFrames, W, px, py, a, b, bestMn);
      if (mn > bestMn) { bestMn = mn; bestA = a; bestB = b; }
    }
  }
  let rMn = minBilinRaw8(phaseFrames, W, px, py, bestA, bestB, -1), rA = bestA, rB = bestB;
  for (let k = 1; k < REF_DA.length; k++) {
    const a = bestA + REF_DA[k], b = bestB + REF_DB[k];
    const mn = minBilinRaw8(phaseFrames, W, px, py, a, b, rMn);
    if (mn > rMn) { rMn = mn; rA = a; rB = b; }
  }
  return { a: rA, b: rB, mn: rMn * INV_RAW };
}

const LOC_RES = { a: 0, b: 0, mn: 0 };

function localAB(phaseFrames, f0, f1, f2, f3, f4, f5, f6, f7, W, wm1, hm1, px, py, a0, b0) {
  let bestSc = -1e9, bestA = a0, bestB = b0, bestMn = 0;
  if (a0 * a0 + b0 * b0 <= MAX_AB2) {
    const mn0 = minRaw8(f0, f1, f2, f3, f4, f5, f6, f7, W, wm1, hm1, px, py, a0, b0, 0);
    bestSc = mn0; bestMn = mn0;
    if (mn0 >= 335) {
      LOC_RES.a = a0; LOC_RES.b = b0; LOC_RES.mn = mn0 * INV_RAW;
      return;
    }
  }
  for (let k = 1; k < LOC_LEN; k++) {
    if (k === 7 && bestMn >= 310) break;
    if (k === 15 && bestMn >= 278) break;
    const a = a0 + LOC_DA[k];
    const b = b0 + LOC_DB[k];
    if (a * a + b * b > MAX_AB2) continue;
    const pen = LOC_RAW_PEN[k];
    const mn = minRaw8(f0, f1, f2, f3, f4, f5, f6, f7, W, wm1, hm1, px, py, a, b, bestSc + pen);
    const sc = mn - pen;
    if (sc > bestSc) {
      bestSc = sc; bestA = a; bestB = b; bestMn = mn;
    }
  }
  if (bestMn < 328) {
    bestMn = minBilinRaw8(phaseFrames, W, px, py, bestA, bestB, 0);
  }
  LOC_RES.a = bestA;
  LOC_RES.b = bestB;
  LOC_RES.mn = bestMn * INV_RAW;
}

const RC_RES = { x: 0, y: 0 };

function recenter(img0, W, px, py, nx, ny) {
  let bestV = -1, bestO = 0;
  for (let k = -2; k <= 2; k++) {
    const o = k * 1.1;
    const v = sampNNRaw(img0, W, px + nx * o, py + ny * o);
    if (v > bestV) { bestV = v; bestO = o; }
  }
  if (bestV < 117) return false;
  let wsum = 0, osum = 0;
  for (let k = -1; k <= 1; k++) {
    const o = bestO + k * 0.9;
    const v = sampBilin(img0, W, px + nx * o, py + ny * o);
    if (v > 78) { wsum += v; osum += v * o; }
  }
  const off = wsum > 0 ? osum / wsum : bestO;
  RC_RES.x = px + nx * off;
  RC_RES.y = py + ny * off;
  return true;
}

function normAng(d) {
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function traceBase(frames, sh, W, startIdx, dir, beamW, deadline, ds = 5, partial = null) {
  if (Date.now() >= deadline) return [];
  const phaseFrames = T_OFF.map((offset) => frames[(sh + offset) & 15]);
  const f0 = phaseFrames[0], f1 = phaseFrames[1], f2 = phaseFrames[2], f3 = phaseFrames[3];
  const f4 = phaseFrames[4], f5 = phaseFrames[5], f6 = phaseFrames[6], f7 = phaseFrames[7];
  const img0 = f7;
  const wm1 = W - 1, hm1 = RH - 1;
  let x = 29.5 + 60.0 * startIdx;
  let y = dir === 1 ? 0.0 : RH - 1.0;
  let th = dir === 1 ? Math.PI * 0.5 : -Math.PI * 0.5;
  for (let i = 0; i < 12; i++) {
    if (dir === 1 ? y >= 35 : y <= RH - 36) break;
    const dx = Math.cos(th), dy = Math.sin(th);
    if (!recenter(img0, W, x + ds * dx, y + ds * dy, -dy, dx)) break;
    th = Math.atan2(RC_RES.y - y, RC_RES.x - x);
    x = RC_RES.x; y = RC_RES.y;
  }
  const init = initAB(phaseFrames, W, x, y);
  let beam = [{ c: 0, x, y, th, a: init.a, b: init.b, da: 0, db: 0, st: 0, key: 0, maxDc: 0 }];
  const bestDest = new Float32Array(12);
  const bestEff = new Float32Array(12);
  for (let i = 0; i < 12; i++) { bestDest[i] = 1e9; bestEff[i] = 1e9; }
  let minDestCost = 1e9;
  const sxArr = new Float64Array(DTHS.length);
  const syArr = new Float64Array(DTHS.length);

  for (let step = 0; step < 320; step++) {
    if (Date.now() >= deadline) break;
    const bLen = beam.length;
    if (bLen === 0) break;
    const nxt = [];
    for (let bi = 0; bi < bLen; bi++) {
      const s = beam[bi];
      const cx = s.x, cy = s.y, cth = s.th, ca = s.a, cb = s.b, cda = s.da, cdb = s.db, st = s.st;
      // Track the closest approach to the plug row for interrupted searches.
      // Only use this estimate if no phase ever reaches a terminal.
      if (partial && cy > partial.y) {
        partial.y = cy;
        partial.x = cx;
      }
      const done = dir === 1 ? (cy >= RH - 14) : (cy <= 14);
      if (done) {
        const oidx = ((cx - 29.5) / 60.0 + 0.5) | 0;
        if (oidx >= 0 && oidx < 12 && Math.abs(cx - (29.5 + 60.0 * oidx)) < 22) {
          const eff = s.c + MAX_DC_W * s.maxDc;
          if (eff < bestEff[oidx]) {
            bestEff[oidx] = eff;
            bestDest[oidx] = s.c;
          }
          if (s.c < minDestCost) minDestCost = s.c;
        }
        continue;
      }
      if (st > 4 && (dir === 1 ? cy < 8 : cy > RH - 8)) continue;
      const pa = ca + 0.5 * cda;
      const pb = cb + 0.5 * cdb;
      let seen = 0;
      const cosHeading = Math.cos(cth), sinHeading = Math.sin(cth);
      for (let di = 0; di < DTHS.length; di++) {
        const cosTurn = STEER_COS[di], sinTurn = STEER_SIN[di];
        const dx = cosHeading * cosTurn - sinHeading * sinTurn;
        const dy = sinHeading * cosTurn + cosHeading * sinTurn;
        const px = cx + ds * dx;
        const py = cy + ds * dy;
        if (px < 4 || px >= W - 4 || py < 2 || py >= RH - 2) continue;
        const c0 = img0[((py + 0.5) | 0) * W + ((px + 0.5) | 0)];
        if (((c0 >>> 8) & 255) <= 85) continue;
        if (!recenter(img0, W, px, py, -dy, dx)) continue;
        const rx = RC_RES.x, ry = RC_RES.y;
        let dup = false;
        for (let q = 0; q < seen; q++) {
          const ddx = rx - sxArr[q], ddy = ry - syArr[q];
          if (ddx * ddx + ddy * ddy < 4.0) { dup = true; break; }
        }
        if (dup) continue;
        sxArr[seen] = rx;
        syArr[seen++] = ry;
        const ath = Math.atan2(ry - cy, rx - cx);
        const adth = normAng(ath - cth);
        if (Math.abs(adth) > 1.45) continue;

        localAB(phaseFrames, f0, f1, f2, f3, f4, f5, f6, f7, W, wm1, hm1, rx, ry, pa, pb);
        const na = LOC_RES.a, nb = LOC_RES.b, mn = LOC_RES.mn;
        const nearEnd = dir === 1 ? (ry > RH - 42) : (ry < 42);
        let dc;
        if (nearEnd) {
          dc = (mn < 0.55 ? (0.55 - mn) * 2.0 : 0) + adth * adth * 0.4;
        } else {
          const mx = 0.5 * (cx + rx), my = 0.5 * (cy + ry);
          const ma = 0.5 * (ca + na), mb = 0.5 * (cb + nb);
          let mmn = minRaw8(f0, f1, f2, f3, f4, f5, f6, f7, W, wm1, hm1, mx, my, ma, mb, 0) * INV_RAW;
          if (mmn < 0.72) {
            mmn = minBilinRaw8(phaseFrames, W, mx, my, ma, mb, 0) * INV_RAW;
          }
          const da = na - ca;
          const db = nb - cb;
          const jmp2 = da * da + db * db;
          dc = (mn < 0.80 ? (0.80 - mn) * 14.0 : 0) +
               (mmn < 0.72 ? (0.72 - mmn) * 10.0 : 0) +
               (jmp2 > 0.14 * 0.14 ? (Math.sqrt(jmp2) - 0.14) * 14.0 : 0) +
               adth * adth * 5.0;
        }
        const nc = s.c + dc;
        if (nc > MAX_TRACE_COST || nc > minDestCost + 20.0) continue;
        let nda = na - ca; if (nda > 0.20) nda = 0.20; else if (nda < -0.20) nda = -0.20;
        let ndb = nb - cb; if (ndb > 0.20) ndb = 0.20; else if (ndb < -0.20) ndb = -0.20;
        nxt.push({
          c: nc, x: rx, y: ry, th: ath, a: na, b: nb,
          da: 0.5 * cda + 0.5 * nda, db: 0.5 * cdb + 0.5 * ndb, st: st + 1,
          key: 0, maxDc: dc > s.maxDc ? dc : s.maxDc
        });
      }
    }
    nxt.sort((u, v) => u.c - v.c);
    beam = [];
    for (let i = 0; i < nxt.length; i++) {
      const s = nxt[i];
      const bx = (s.x * 0.2) | 0;
      const by = (s.y * 0.2) | 0;
      const bt = Math.round(s.th * 2.0);
      const ba = Math.round(s.a * 3.57);
      const bb = Math.round(s.b * 3.57);
      const key = bx | (by << 8) | ((bt + 8) << 15) | ((ba + 8) << 19) | ((bb + 8) << 23);
      let dup = false;
      for (let q = 0; q < beam.length; q++) {
        if (key === beam[q].key) { dup = true; break; }
      }
      if (dup) continue;
      s.key = key;
      beam.push(s);
      if (beam.length >= beamW) break;
    }
    if (minDestCost < 1e8 && beam.length > 0 && beam[0].c > minDestCost + 18.0) break;
  }

  const out = [];
  for (let i = 0; i < 12; i++) if (bestEff[i] < 1e8) out.push({ p: i, c: bestEff[i], r: bestDest[i] });
  out.sort((u, v) => u.c - v.c);
  return out;
}

// A node represents a point on the time-averaged wire. Its horizontal
// displacement is a*sin(t)+b*cos(t), and vertical displacement is
// ratio*(a*cos(t)-b*sin(t)). Motion coordinates here are in pixels.
const ratio = 7.5/9.5;
const sn = Array.from({length:16}, (_,i) => Math.sin(i*Math.PI/8));
const cs = Array.from({length:16}, (_,i) => Math.cos(i*Math.PI/8));
const turns = [0, -0.47, 0.47, -0.94, 0.94];
const turnSin = turns.map(Math.sin), turnCos = turns.map(Math.cos);

// Project the cross-section offsets onto the constant, sine and cosine
// components. The inverse rotation converts these to orbit corrections.
function advance(frames, W, s, dx, dy, stride, count, phase) {
  const x = s.x+stride*dx, y = s.y+stride*dy;
  if (x<4 || x>W-5 || y<3 || y>RH-4) return null;
  const nx = -dy, ny = dx;
  const a = s.a+s.da, b = s.b+s.db;
  let z=0, u=0, v=0, missing=0;
  const gap=16/count;
  // A projected point outside the image must not wrap to another row.
  const ox=nx*1.8, oy=ny*1.8;
  for(let j=0;j<count;j++){
    const i=(phase+j*gap)&15;
    const si=sn[i], co=cs[i], img=frames[i];
    const px=x+a*si+b*co+0.5, py=y+ratio*(a*co-b*si)+0.5;
    if(px<3 || px>=W-3 || py<3 || py>=RH-3)return null;
    const m=(img[(py|0)*W+(px|0)]>>>8)&255;
    const l=(img[((py-oy)|0)*W+((px-ox)|0)]>>>8)&255;
    const r=(img[((py+oy)|0)*W+((px+ox)|0)]>>>8)&255;
    let d=(r-l)*0.007;
    if(m<105){
      if(l<105 && r<105) {
        if(++missing>count*0.375) return null;
      } else d*=1.75;
    }
    z+=d; u+=d*si; v+=d*co;
  }
  const inv=2/(count*(nx*nx+ratio*ratio*ny*ny));
  const da=s.da+(u*nx+v*ny*ratio)*inv;
  const db=s.db+(v*nx-u*ny*ratio)*inv;
  const na=s.a+da, nb=s.b+db;
  if(na*na+nb*nb>155)return null;
  z/=count;
  const rx=x+z*nx, ry=y+z*ny;
  const vx=rx-s.x, vy=ry-s.y;
  const len=Math.sqrt(vx*vx+vy*vy);
  const bend=1-(vx*s.dx+vy*s.dy)/len;
  if(bend>1.2)return null;
  // Evaluate the fitted path at the endpoint and halfway along the step.
  let loss=0, worst=0;
  for(let j=0;j<count;j++){
    const i=(phase+j*gap)&15;
    const si=sn[i], co=cs[i], img=frames[i];
    const px=rx+na*si+nb*co+0.5, py=ry+ratio*(na*co-nb*si)+0.5;
    const mx=px-0.5*(vx+da*si+db*co), my=py-0.5*(vy+ratio*(da*co-db*si));
    if(px<1 || px>=W-1 || py<1 || py>=RH-1)return null;
    const g=(img[(py|0)*W+(px|0)]>>>8)&255;
    const h=(img[(my|0)*W+(mx|0)]>>>8)&255;
    const err=(g<200?(200-g)*0.006:0)+(h<180?(180-h)*0.006:0);
    loss+=err;
    if(err>worst)worst=err;
  }
  const accel=(da-s.da)*(da-s.da)+(db-s.db)*(db-s.db);
  const dc=loss*26/count+worst*1.8+bend*9+0.32*accel+0.08*(da*da+db*db);
  return {x:rx,y:ry,a:na,b:nb,dx:vx/len,dy:vy/len,da:0.55*da+0.35*s.da,db:0.55*db+0.35*s.db,
    cost:s.cost+dc,peak:Math.max(dc,s.peak)};
}

function orbitTrace(frames,W,start,dir,deadline,width=5,stride=5,count=8,phase=0,partial=null){
  const origin=29.5+60*start;
  let beam=[{x:origin,y:dir===1?5:RH-6,dx:0,dy:dir,a:0,b:0,da:0,db:0,cost:0,peak:0}];
  const ends=[];
  let best=Infinity;
  for(let step=0;step<340 && beam.length;step++){
    if(Date.now()>=deadline)break;
    const next=[];
    for(const s of beam){
      if(Date.now()>=deadline)break;
      if(partial && s.y>partial.y){partial.y=s.y;partial.x=s.x;}
      if(dir===1?s.y>RH-32:s.y<32){
        const p=Math.round((s.x-29.5)/60);
        if(p>=0 && p<12 && Math.abs(s.x-29.5-60*p)<19){
          const c=s.cost+3*s.peak;
          if(!ends[p]||c<ends[p].c)ends[p]={p,c,r:s.cost,steps:step};
          if(c<best)best=c;
        }
        continue;
      }
      if(step>8 && (dir===1?s.y<16:s.y>RH-16))continue;
      for(let j=0;j<turns.length;j++){
        const dx=s.dx*turnCos[j]-s.dy*turnSin[j];
        const dy=s.dx*turnSin[j]+s.dy*turnCos[j];
        const n=advance(frames,W,s,dx,dy,stride,count,phase);
        if(n && n.cost<best+20 && n.cost<420)next.push(n);
      }
    }
    next.sort((a,b)=>a.cost-b.cost);
    beam=[];
    outer:for(const n of next){
      for(const q of beam){
        const x=n.x-q.x,y=n.y-q.y,a=n.a-q.a,b=n.b-q.b;
        if(x*x+y*y<6 && a*a+b*b<3 && n.dx*q.dx+n.dy*q.dy>0.89)continue outer;
      }
      beam.push(n);
      if(beam.length===width)break;
    }
  }
  return ends.filter(Boolean).sort((a,b)=>a.c-b.c);
}

// --- v23 bidirectional partial-path engine (reuses v25 ROI frames, RH=370) ---
const V23_ASPECT = 0.81;
const V23_N = 16;
const V23_SIN = [], V23_COS = [];
for (let i = 0; i < V23_N; i++) {
  V23_SIN.push(Math.sin(2 * Math.PI * i / V23_N));
  V23_COS.push(Math.cos(2 * Math.PI * i / V23_N));
}
const V23_FAN = [0, -0.54, 0.54, -1.08, 1.08];
const V23_LEFT = V23_FAN.map(Math.sin), V23_AHEAD = V23_FAN.map(Math.cos);

function v23Probe(images, w, node, ux, uy, step, offset, skip) {
  let px = node.x + ux * step, py = node.y + uy * step;
  const ax = node.a + node.va, by = node.b + node.vb;
  const dx = -uy * 1.65, dy = ux * 1.65;
  let sum = 0, s = 0, c = 0, energy = 0, gaps = 0, wide = 0;
  const n = V23_N / skip;
  for (let i = offset; i < V23_N; i += skip) {
    const im = images[i], sn = V23_SIN[i], cs = V23_COS[i];
    const x = px + ax * cs + by * sn + 0.5, y = py + V23_ASPECT * (by * cs - ax * sn) + 0.5;
    if (x < 4 || x >= w - 4 || y < 4 || y >= RH - 4) return;
    const mid = ((im[(y | 0) * w + (x | 0)] >> 8) & 255) - 30;
    const a = ((im[((y + dy) | 0) * w + ((x + dx) | 0)] >> 8) & 255) - 30;
    const b = ((im[((y - dy) | 0) * w + ((x - dx) | 0)] >> 8) & 255) - 30;
    let num = a - b, den = mid + a + b;
    if (den < 100 && ++gaps > n / 4) return;
    if (a > 50) {
      const l = ((im[((y + 2 * dy) | 0) * w + ((x + 2 * dx) | 0)] >> 8) & 255) - 30;
      num += 2 * l; den += l;
    }
    if (b > 50) {
      const r = ((im[((y - 2 * dy) | 0) * w + ((x - 2 * dx) | 0)] >> 8) & 255) - 30;
      num -= 2 * r; den += r;
    }
    const d = den < 100 ? 0 : 1.65 * num / (den > 760 ? 2 * den : den);
    if (den > 760) wide++;
    sum += d; s += d * sn; c += d * cs; energy += d * d;
  }
  const lateral = sum / n, sinPart = 2 * s / n, cosPart = 2 * c / n;
  const scale = 1 / (uy * uy + V23_ASPECT * V23_ASPECT * ux * ux);
  const da = -(cosPart * uy + sinPart * V23_ASPECT * ux) * scale;
  const db = (cosPart * V23_ASPECT * ux - sinPart * uy) * scale;
  const a = ax + da, b = by + db;
  if (a * a + b * b > 150) return;
  px -= uy * lateral; py += ux * lateral;
  const vx = px - node.x, vy = py - node.y, norm = 1 / Math.sqrt(vx * vx + vy * vy);
  const turn = 1 - (vx * node.u + vy * node.v) * norm;
  if (turn > 1.05) return;
  const residual = energy / n - lateral * lateral - (sinPart * sinPart + cosPart * cosPart) / 2;
  let unsupported = 0;
  for (let i = offset; i < V23_N; i += skip) {
    const sn = V23_SIN[i], cs = V23_COS[i];
    const x = px + a * cs + b * sn + 0.5, y = py + V23_ASPECT * (b * cs - a * sn) + 0.5;
    const gx = x - 0.5 * (vx + (a - node.a) * cs + (b - node.b) * sn);
    const gy = y - 0.5 * (vy + V23_ASPECT * ((b - node.b) * cs - (a - node.a) * sn));
    const im = images[i];
    if (((im[(y | 0) * w + (x | 0)] >> 8) & 255) < 165) unsupported++;
    if (((im[(gy | 0) * w + (gx | 0)] >> 8) & 255) < 140) unsupported++;
  }
  const cost = turn * 5 + residual * 0.7 + unsupported * 18 / n + 0.20 * (da * da + db * db) +
    (gaps * 6 + wide * 0.10) / n + 0.03 * ((a - node.a) * (a - node.a) + (b - node.b) * (b - node.b));
  return { x: px, y: py, u: vx * norm, v: vy * norm, a, b,
    va: 0.9 * node.va + 0.6 * da, vb: 0.9 * node.vb + 0.6 * db,
    cost: node.cost + cost, peak: Math.max(node.peak, cost), prev: node };
}

function v23Walk(images, w, index, dir, step, width, offset, skip, end) {
  let tip = { x: 29.5 + 60 * index, y: dir > 0 ? 7 : RH - 8, u: 0, v: dir,
    a: 0, b: 0, va: 0, vb: 0, cost: 0, peak: 0, prev: null };
  let active = [tip], best = null, value = Infinity, plug = -1;
  for (let t = 0; t < 300 && active.length; t++) {
    if (Date.now() >= end) break;
    const options = [];
    for (const node of active) {
      if (Date.now() >= end) break;
      const distance = dir > 0 ? RH - node.y : node.y;
      if (distance < 32) {
        const dest = Math.round((node.x - 29.5) / 60);
        const score = node.cost + 2 * node.peak;
        if (dest >= 0 && dest < 12 && Math.abs(node.x - 29.5 - dest * 60) < 20 && score < value) {
          plug = dest; best = node; value = score;
        }
        continue;
      }
      if (t > 9 && distance > RH - 20) continue;
      for (let j = 0; j < V23_FAN.length; j++) {
        const ux = node.u * V23_AHEAD[j] - node.v * V23_LEFT[j];
        const uy = node.v * V23_AHEAD[j] + node.u * V23_LEFT[j];
        const next = v23Probe(images, w, node, ux, uy, step, offset, skip);
        if (next && next.cost < value && next.cost < 300) options.push(next);
      }
    }
    options.sort((x, y) => x.cost - y.cost);
    active = [];
    choose: for (const q of options) {
      for (const r of active) {
        if ((q.x - r.x) * (q.x - r.x) + (q.y - r.y) * (q.y - r.y) < 5 &&
            (q.a - r.a) * (q.a - r.a) + (q.b - r.b) * (q.b - r.b) < 4) continue choose;
      }
      active.push(q);
      if (active.length === width) break;
    }
    if (active.length && (active[0].y - tip.y) * dir > 0) tip = active[0];
  }
  return { plug, tip: best || tip };
}

function v23Index(tip) {
  const bins = [];
  for (let p = tip; p; p = p.prev) {
    const k = (p.x >> 4) + 48 * (p.y >> 4);
    if (!bins[k]) bins[k] = [];
    bins[k].push(p);
  }
  return bins;
}

function v23Overlap(bins, tip) {
  let run = 0, longest = 0;
  for (let q = tip; q; q = q.prev) {
    const k = ((q.x - 7) >> 4) + 48 * ((q.y - 7) >> 4);
    let best = 0;
    for (let r = 0; r <= 48; r += 48) for (let i = k + r; i <= k + r + 1; i++) {
      const cell = bins[i];
      if (!cell) continue;
      for (const p of cell) {
        const align = -(p.u * q.u + p.v * q.v);
        if (align < 0.72) continue;
        const metric = (p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y) +
          3 * ((p.a - q.a) * (p.a - q.a) + (p.b - q.b) * (p.b - q.b));
        if (metric < 49) best = Math.max(best, align * (1 - metric / 49));
      }
    }
    run = best > 0 ? run + best : Math.max(0, run - 2);
    if (run > longest) longest = run;
  }
  return longest;
}

function solveFromFrames(frames,W,bulb,captureMs){
  const start=Date.now();
  const deadline=start+Math.max(0,ROUND_BUDGET_MS-captureMs);
  if(Date.now()>=deadline)return {plug:bulb,ran:0,ms:Date.now()-start,phaseLogs:['budget_exhausted'],bwdLogs:[]};
  const partial={x:29.5+60*bulb,y:0};
  const scores=new Float64Array(12);
  const contradictions=new Uint8Array(12);
  const matches=new Uint8Array(12);
  const minFwdCost=new Float64Array(12); minFwdCost.fill(Infinity);
  const rivalBulbs=Array.from({length:12},()=>[]);
  const phaseLogs=[], bwdLogs=[];
  const rank=()=>Array.from(scores.keys()).filter(p=>scores[p]>0)
    .sort((a,b)=>scores[b]-scores[a]);

  function addOrbitRes(res, w){
    for(const t of res){
      scores[t.p]+=w*Math.exp(-(t.c-res[0].c)*0.11)*(0.20+0.8*Math.exp(-t.c*0.008));
      if(t.c<minFwdCost[t.p])minFwdCost[t.p]=t.c;
    }
  }

  // Stage 1: mean-coordinate 8-frame forward orbits (fast anchor)
  for(const [stride,phase] of [[5,0],[4,1],[6,0]]){
    if(Date.now()+25>=deadline)break;
    const res=orbitTrace(frames,W,bulb,1,Math.min(deadline,Date.now()+220),4,stride,8,phase,partial);
    phaseLogs.push(res.length ? res[0].p+1 : 0);
    addOrbitRes(res, 1.0);
  }

  function check(p,stride,phase){
    if(Date.now()+25>=deadline)return;
    const rev=orbitTrace(frames,W,p,-1,Math.min(deadline,Date.now()+200),4,stride,8,phase);
    bwdLogs.push([p+1,rev.length ? rev[0].p+1 : 0]);
    if(!rev.length)return;
    if(rev[0].p===bulb){
      matches[p]++;
      scores[p]+=1.2*Math.exp(-rev[0].c*0.008);
    }else{
      const rb=rev[0].p;
      if(!rivalBulbs[p].includes(rb))rivalBulbs[p].push(rb);
      if(rev.some(t=>t.p===bulb))scores[p]+=0.2;
      else contradictions[p]++;
    }
  }

  const first=rank()[0];
  if(first!==undefined)check(first,5,1);
  if(first!==undefined && contradictions[first])scores[first]*=0.85;
  const unanimous=first!==undefined && phaseLogs.length===3 && phaseLogs.every(p=>p===first+1);

  // Stage 2: Independent v23 full-16-frame forward trace
  let v23Plug=-1, v23Bins=null, fastConsensus=false;
  if(Date.now()+40<deadline){
    const f23=v23Walk(frames,W,bulb,1,6,4,0,1,Math.min(deadline,Date.now()+210));
    v23Plug=f23.plug;
    v23Bins=v23Index(f23.tip);
    phaseLogs.push('v23:'+(v23Plug+1));
    if(v23Plug>=0)scores[v23Plug]+=0.95;
  }

  // Stage 3 (Step 3 NEW): Full-16-frame orbit trace catches 8-frame crossing aliases!
  // On 40-board diagnostic, f16 matched 19/20 TRUE boards and exposed 6/14 universal traps.
  let f16Plug=-1;
  if(Date.now()+55<deadline){
    const f16=orbitTrace(frames,W,bulb,1,Math.min(deadline,Date.now()+200),4,4.5,16,0,partial);
    f16Plug=f16.length ? f16[0].p : -1;
    phaseLogs.push('f16:'+(f16Plug+1));
    if(f16.length)addOrbitRes(f16, 1.55);
  }

  if(unanimous && matches[first] && v23Plug===first && (f16Plug===first || f16Plug<0)){
    // Triple cross-family consensus: 8f orbit + reverse + 16f v23 + 16f orbit
    fastConsensus=true;
  }

  // Stage 4 (disagreement or uncertain): v23 reverse partial-path overlap + traceBase + extra reverse
  const v23OverlapBonus=new Float64Array(12);
  if(!fastConsensus){
    const cands=[];
    if(first!==undefined)cands.push(first);
    if(f16Plug>=0 && !cands.includes(f16Plug))cands.push(f16Plug);
    if(v23Plug>=0 && !cands.includes(v23Plug))cands.push(v23Plug);
    for(const p of rank())if(!cands.includes(p))cands.push(p);
    const revOrder=cands.slice(0,3);
    if(v23Bins){
      for(const p of revOrder){
        if(Date.now()+35>=deadline)break;
        const back=v23Walk(frames,W,p,-1,6,2,1,2,Math.min(deadline,Date.now()+105));
        const ov=v23Overlap(v23Bins,back.tip);
        bwdLogs.push(['m'+(p+1),back.plug+1,Math.round(ov)]);
        if(back.plug===bulb){ matches[p]++; v23OverlapBonus[p]+=0.95; }
        else if(back.plug>=0){
          if(!rivalBulbs[p].includes(back.plug))rivalBulbs[p].push(back.plug);
          v23OverlapBonus[p]-=0.18;
        }
        v23OverlapBonus[p]+=Math.min(0.95,ov/22);
      }
    }

    // Orthogonal single-frame wave-beam traceBase tie-breaker
    for(const sh of [0,9,4,13]){
      const now=Date.now();
      if(now+85>=deadline)break;
      const end=Math.min(now+185,deadline-65);
      const res=traceBase(frames,sh,W,bulb,1,9,end,5,partial);
      phaseLogs.push(res.length ? res[0].p+1 : 0);
      for(const t of res)scores[t.p]+=Math.exp(-(t.c-res[0].c)*0.13)*(0.15+1.1*Math.exp(-t.r*0.015));
      if(sh===9 && first!==undefined && matches[first]>=1 &&
         phaseLogs[phaseLogs.length-1]===first+1 && phaseLogs[phaseLogs.length-2]===first+1)break;
    }

    const top=rank().slice(0,2);
    for(const p of top)if(p!==first)check(p,5,1);
    for(const [stride,phase] of [[4,0],[6,0]]){
      for(const p of top)check(p,stride,phase);
    }
  }

  // Stage 5 (Step 3 NEW): Surgical bijection/ownership check on top contender's rival bulb(s).
  // Only triggers when reverse traces pointed a candidate plug at a competing bulb B' != bulb.
  const preRank=rank();
  const rivalPen=new Float64Array(12); rivalPen.fill(1.0);
  if(preRank.length>=2){
    const pTop=preRank[0];
    const rList=rivalBulbs[pTop];
    const myBest=minFwdCost[pTop];
    if(rList.length && myBest<Infinity && Date.now()+55<deadline){
      for(let ri=0;ri<rList.length && ri<2;ri++){
        if(Date.now()+40>=deadline)break;
        const b2=rList[ri];
        const rRes=orbitTrace(frames,W,b2,1,Math.min(deadline,Date.now()+85),4,5,8,0,null);
        if(rRes.length && rRes[0].p===pTop && rRes[0].c<myBest-1.5){
          rivalPen[pTop]=0.65;
          phaseLogs.push('riv:'+(b2+1)+'->'+(pTop+1));
          break;
        }
      }
    }
  }

  for(let p=0;p<12;p++){
    scores[p]=(scores[p]/(1+0.55*contradictions[p])+Math.max(0,v23OverlapBonus[p]))*rivalPen[p];
  }
  const order=rank();
  let plug=order[0];
  const ran=phaseLogs.length+bwdLogs.length;
  if(plug===undefined){
    plug=Math.max(0,Math.min(11,Math.round((partial.x-29.5)/60)));
    phaseLogs.push('partial@'+Math.round(partial.y));
  }
  return {plug,ran,ms:Date.now()-start,phaseLogs,bwdLogs};
}

function solve(challenge) {
  if (STATE_DONE) { challenge.wait(100); return; }
  const start = Date.now();
  const f = challenge.observe();
  if (STATE_BULB < 0) {
    STATE_BULB = detectBulb(f.width, f.height, f.pixels);
    STATE_W = f.width;
  }
  STATE_FRAMES.push(extractFrame(f.width, f.height, f.pixels));
  STATE_CAPTURE_MS += Date.now() - start;
  const idx = STATE_FRAMES.length;
  if (idx >= SAMPLE_TIMES.length || challenge.remaining < 3500) {
    const res = solveFromFrames(STATE_FRAMES, STATE_W, STATE_BULB, STATE_CAPTURE_MS);
    challenge.log({
      b: STATE_BULB + 1,
      p: res.plug + 1,
      ms: res.ms,
      n: res.ran,
      ph: res.phaseLogs,
      bw: res.bwdLogs,
    });
    challenge.click(29.5 + 60 * res.plug, 500);
    STATE_DONE = true;
    return;
  }
  challenge.wait(Math.max(20, SAMPLE_TIMES[idx] - f.time));
}
