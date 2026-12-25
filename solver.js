// Crossed Wires — $0-Inference 16-Frame Ultra-Fast 6-Phase Elliptical Wave-Beam Solver (v13)
// Captures 16 frames spaced 200ms apart (3.0s of 30s clock, C-memcpy ROI slices).
// Uses stride-2 relative frame sets (8 frames per trace, all 16 frames covered across phases!)
// + fast NN peak-find recenter + 7 steering angles => ~3.5x faster (~100-140ms per trace in QuickJS!).
// Runs four base phases, then tries additional phases with a stronger motion constraint.
// Forward and reverse traces have separate time budgets. Zero skeleton, zero OpenCV, $0 cost.

const ROI_Y0 = 78;
const ROI_Y1 = 447;
const RH = ROI_Y1 - ROI_Y0 + 1; // 370
const RX = 9.5;
const RY = 7.5;
const NUM_FRAMES = 16;
const SAMPLE_TIMES = [0, 200, 400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800, 3000];

// 8 evenly-spaced relative frames (stride 2) ordered maximally apart for instant rejection!
const N_CHECK = 8;
const T_OFF = [8, 4, 12, 2, 10, 6, 14, 0]; // actual offsets in 0..15
const SX_A = new Float32Array(N_CHECK);
const SX_B = new Float32Array(N_CHECK);
const SY_A = new Float32Array(N_CHECK);
const SY_B = new Float32Array(N_CHECK);
for (let k = 0; k < N_CHECK; k++) {
  const th = (2 * Math.PI * T_OFF[k]) / NUM_FRAMES;
  const s = Math.sin(th), c1 = Math.cos(th) - 1.0;
  SX_A[k] = RX * s;
  SX_B[k] = RX * c1;
  SY_A[k] = RY * c1;
  SY_B[k] = -RY * s;
}

// Primary 4 orthogonal base phases (use even & odd frames across 0, 1, 4, 9, 8, 12!)
// Using shifts [0, 9, 4, 13] hits ALL 16 unique frames AND all 4 quadrants!
const BASE_SHIFTS = [0, 9, 4, 13];
const EXTRA_SHIFTS = [2, 6, 11, 15];
const COSTLY_TRACE_SHIFTS = [6, 2, 15, 11];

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
const D_PEN_255 = 0.35 * 255.0;
const LOC_DA = [0];
const LOC_DB = [0];
const LOC_PENALTY = [0];
for (const [r, n] of [[0.12, 6], [0.26, 8], [0.44, 10]]) {
  for (let k = 0; k < n; k++) {
    const ang = (2 * Math.PI * k) / n;
    LOC_DA.push(r * Math.cos(ang));
    LOC_DB.push(r * Math.sin(ang));
    LOC_PENALTY.push(D_PEN_255 * r);
  }
}
const LOC_LEN = LOC_DA.length;

const REF_DA = [0, 0.08, -0.08, 0.04, -0.04, 0.04, -0.04];
const REF_DB = [0, 0, 0, 0.069, 0.069, -0.069, -0.069];
// 7 steering angles (smoothly covers tight 65° per 5px turns while 22% faster than 9)
const DTHS = [-1.12, -0.72, -0.36, 0.0, 0.36, 0.72, 1.12];
const STEER_COS = DTHS.map((angle) => Math.cos(angle));
const STEER_SIN = DTHS.map((angle) => Math.sin(angle));
const INV255 = 1.0 / 255.0;
const MAX_AB2 = 1.38 * 1.38;
const MAX_TRACE_COST = 200;
const ROUND_BUDGET_MS = 1260;
const MAX_REVERSE_RESERVE_MS = 230;
const MIN_REVERSE_MS = 90;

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

// Ultra-fast inlined NN alpha (0..255) over 8 evenly-spaced frames starting at `sh`
function minNN8(phaseFrames, W, px, py, a, b, cutoff) {
  const wm1 = W - 1, hm1 = RH - 1;
  let mn = 255.0;
  let rawMin = 389; // First integer color sum that saturates alpha.
  for (let k = 0; k < N_CHECK; k++) {
    const qx = (px + a * SX_A[k] + b * SX_B[k] + 0.5) | 0;
    const qy = (py + a * SY_A[k] + b * SY_B[k] + 0.5) | 0;
    if (qx < 0 || qy < 0 || qx > wm1 || qy > hm1) return 0;
    const c = phaseFrames[k][qy * W + qx];
    const g = (c >>> 8) & 255;
    if (g <= 75) return 0;
    const bch = (c >>> 16) & 255;
    if (bch <= g - 12) return 0;
    const r = c & 255;
    if (g <= r + 15) return 0;
    const raw = g + bch - 80;
    if (raw < rawMin) {
      rawMin = raw;
      mn = raw * 0.655527;
      if (mn <= cutoff) return mn;
    }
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
  c = arr[i]; g = (c >>> 8) & 255; if (g > 75) { bch = (c >>> 16) & 255; r = c & 255; if (bch > g - 12 && g > r + 15) { a00 = ((g - 32) + (bch - 48)) * 0.655527; if (a00 > 255) a00 = 255; } }
  c = arr[i + 1]; g = (c >>> 8) & 255; if (g > 75) { bch = (c >>> 16) & 255; r = c & 255; if (bch > g - 12 && g > r + 15) { a10 = ((g - 32) + (bch - 48)) * 0.655527; if (a10 > 255) a10 = 255; } }
  c = arr[i + W]; g = (c >>> 8) & 255; if (g > 75) { bch = (c >>> 16) & 255; r = c & 255; if (bch > g - 12 && g > r + 15) { a01 = ((g - 32) + (bch - 48)) * 0.655527; if (a01 > 255) a01 = 255; } }
  c = arr[i + W + 1]; g = (c >>> 8) & 255; if (g > 75) { bch = (c >>> 16) & 255; r = c & 255; if (bch > g - 12 && g > r + 15) { a11 = ((g - 32) + (bch - 48)) * 0.655527; if (a11 > 255) a11 = 255; } }
  const v0 = a00 + (a10 - a00) * fx;
  const v1 = a01 + (a11 - a01) * fx;
  return v0 + (v1 - v0) * fy;
}

function minBilin8(phaseFrames, W, px, py, a, b, cutoff) {
  let mn = 255.0;
  for (let k = 0; k < N_CHECK; k++) {
    const v = sampBilin(phaseFrames[k], W, px + a * SX_A[k] + b * SX_B[k], py + a * SY_A[k] + b * SY_B[k]);
    if (v < mn) {
      mn = v;
      if (mn <= cutoff) return mn;
    }
  }
  return mn;
}

// Fast NN single-pixel alpha for peak search in recenter
function sampNN(arr, W, x, y) {
  const qx = (x + 0.5) | 0, qy = (y + 0.5) | 0;
  if (qx < 0 || qy < 0 || qx >= W || qy >= RH) return 0;
  const c = arr[qy * W + qx];
  const g = (c >>> 8) & 255;
  if (g <= 75) return 0;
  const bch = (c >>> 16) & 255;
  if (bch <= g - 12) return 0;
  const r = c & 255;
  if (g <= r + 15) return 0;
  const v = ((g - 32) + (bch - 48)) * 0.655527;
  return v > 255 ? 255 : v;
}

function initAB(phaseFrames, W, px, py) {
  let bestMn = -1, bestA = 0, bestB = 0;
  for (let k = 0; k < INIT_LEN; k++) {
    const a = INIT_A[k], b = INIT_B[k];
    const mn = minNN8(phaseFrames, W, px, py, a, b, bestMn);
    if (mn > bestMn) { bestMn = mn; bestA = a; bestB = b; }
  }
  if (bestMn < 120) {
    for (let k = 0; k < INIT_LEN; k++) {
      const a = INIT_A[k], b = INIT_B[k];
      const mn = minBilin8(phaseFrames, W, px, py, a, b, bestMn);
      if (mn > bestMn) { bestMn = mn; bestA = a; bestB = b; }
    }
  }
  let rMn = minBilin8(phaseFrames, W, px, py, bestA, bestB, -1), rA = bestA, rB = bestB;
  for (let k = 1; k < REF_DA.length; k++) {
    const a = bestA + REF_DA[k], b = bestB + REF_DB[k];
    const mn = minBilin8(phaseFrames, W, px, py, a, b, rMn);
    if (mn > rMn) { rMn = mn; rA = a; rB = b; }
  }
  return { a: rA, b: rB, mn: rMn * INV255 };
}

const LOC_RES = { a: 0, b: 0, mn: 0 };

function localAB(phaseFrames, W, px, py, a0, b0) {
  let bestSc = -1e9, bestA = a0, bestB = b0, bestMn = 0;
  if (a0 * a0 + b0 * b0 <= MAX_AB2) {
    const mn0 = minNN8(phaseFrames, W, px, py, a0, b0, 0);
    bestSc = mn0; bestMn = mn0;
    if (mn0 >= 225) {
      LOC_RES.a = a0; LOC_RES.b = b0; LOC_RES.mn = mn0 * INV255;
      return;
    }
  }
  for (let k = 1; k < LOC_LEN; k++) {
    if (k === 7 && bestMn >= 208) break;
    if (k === 15 && bestMn >= 188) break;
    const a = a0 + LOC_DA[k];
    const b = b0 + LOC_DB[k];
    if (a * a + b * b > MAX_AB2) continue;
    const pen = LOC_PENALTY[k];
    const mn = minNN8(phaseFrames, W, px, py, a, b, bestSc + pen);
    const sc = mn - pen;
    if (sc > bestSc) {
      bestSc = sc; bestA = a; bestB = b; bestMn = mn;
    }
  }
  if (bestMn < 215) {
    bestMn = minBilin8(phaseFrames, W, px, py, bestA, bestB, 0);
  }
  LOC_RES.a = bestA;
  LOC_RES.b = bestB;
  LOC_RES.mn = bestMn * INV255;
}

const RC_RES = { x: 0, y: 0 };

function recenter(img0, W, px, py, nx, ny) {
  let bestV = -1, bestO = 0;
  for (let k = -2; k <= 2; k++) {
    const o = k * 1.1;
    const v = sampNN(img0, W, px + nx * o, py + ny * o);
    if (v > bestV) { bestV = v; bestO = o; }
  }
  if (bestV < 76.5) return false;
  let wsum = 0, osum = 0;
  for (let k = -1; k <= 1; k++) {
    const o = bestO + k * 0.9;
    const v = sampBilin(img0, W, px + nx * o, py + ny * o);
    if (v > 51.0) { wsum += v; osum += v * o; }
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

function traceBase(frames, sh, W, startIdx, dir, beamW, deadline, followMotion = false) {
  if (Date.now() >= deadline) return [];
  const ds = 5;
  const wTan = followMotion ? 3 : 5;
  const wJmp = followMotion ? 40 : 14;
  const phaseFrames = T_OFF.map((offset) => frames[(sh + offset) & 15]);
  const img0 = phaseFrames[N_CHECK - 1];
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
  let beam = [{ c: 0, x, y, th, a: init.a, b: init.b, da: 0, db: 0, st: 0, key: 0 }];
  const bestDest = new Float32Array(12);
  for (let i = 0; i < 12; i++) bestDest[i] = 1e9;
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
      const done = dir === 1 ? (cy >= RH - 14) : (cy <= 14);
      if (done) {
        const oidx = ((cx - 29.5) / 60.0 + 0.5) | 0;
        if (oidx >= 0 && oidx < 12 && Math.abs(cx - (29.5 + 60.0 * oidx)) < 22) {
          if (s.c < bestDest[oidx]) {
            bestDest[oidx] = s.c;
            if (s.c < minDestCost) minDestCost = s.c;
          }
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
          const dx = rx - sxArr[q], dy = ry - syArr[q];
          if (dx * dx + dy * dy < 4.0) { dup = true; break; }
        }
        if (dup) continue;
        sxArr[seen] = rx;
        syArr[seen++] = ry;
        const ath = Math.atan2(ry - cy, rx - cx);
        const adth = normAng(ath - cth);
        if (Math.abs(adth) > 1.45) continue;

        localAB(phaseFrames, W, rx, ry, pa, pb);
        const na = LOC_RES.a, nb = LOC_RES.b, mn = LOC_RES.mn;
        const nearEnd = dir === 1 ? (ry > RH - 42) : (ry < 42);
        let dc;
        if (nearEnd) {
          dc = (mn < 0.55 ? (0.55 - mn) * 2.0 : 0) + adth * adth * 0.4;
        } else {
          const mx = 0.5 * (cx + rx), my = 0.5 * (cy + ry);
          const ma = 0.5 * (ca + na), mb = 0.5 * (cb + nb);
          let mmn = minNN8(phaseFrames, W, mx, my, ma, mb, 0) * INV255;
          if (mmn < 0.72) {
            mmn = minBilin8(phaseFrames, W, mx, my, ma, mb, 0) * INV255;
          }
          // The extra phases penalize changes away from the predicted motion at a crossing.
          const da = na - (followMotion ? pa : ca);
          const db = nb - (followMotion ? pb : cb);
          const jmp2 = da * da + db * db;
          dc = (mn < 0.80 ? (0.80 - mn) * 14.0 : 0) +
               (mmn < 0.72 ? (0.72 - mmn) * 10.0 : 0) +
               (jmp2 > 0.14 * 0.14 ? (Math.sqrt(jmp2) - 0.14) * wJmp : 0) +
               adth * adth * wTan;
        }
        const nc = s.c + dc;
        if (nc > MAX_TRACE_COST || nc > minDestCost + 20.0) continue;
        let nda = na - ca; if (nda > 0.20) nda = 0.20; else if (nda < -0.20) nda = -0.20;
        let ndb = nb - cb; if (ndb > 0.20) ndb = 0.20; else if (ndb < -0.20) ndb = -0.20;
        nxt.push({
          c: nc, x: rx, y: ry, th: ath, a: na, b: nb,
          da: 0.5 * cda + 0.5 * nda, db: 0.5 * cdb + 0.5 * ndb, st: st + 1,
          key: 0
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
      // Pack the five bins into one key for the duplicate check.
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
  for (let i = 0; i < 12; i++) if (bestDest[i] < 1e8) out.push({ p: i, c: bestDest[i] });
  out.sort((u, v) => u.c - v.c);
  return out;
}

function solveFromFrames(frames, W, bulb, captureMs) {
  const t0 = Date.now();
  const hardEnd = t0 + Math.max(0, ROUND_BUDGET_MS - captureMs);
  let baseTraceMs = 0;
  const scores = new Float64Array(12);
  const votes = new Int32Array(12);
  const phaseLogs = [];
  let ran = 0;
  let bestBaseCost = Infinity;

  function addRes(tag, res) {
    ran++;
    if (res.length > 0) {
      votes[res[0].p]++;
      const c0 = res[0].c;
      for (let j = 0; j < res.length; j++) {
        // Robust vote + soft exponential quality (prevents 1 lucky shortcut overriding 3/4 consensus!)
        const wVote = j === 0 ? 1.0 : 0.0;
        const wRel = Math.exp(-(res[j].c - c0) * 0.14);
        const wQual = Math.exp(-res[j].c * 0.025); // gentle: 0.37 at c=40, 0.22 at c=60
        scores[res[j].p] += wQual * (0.65 * wVote + 0.35 * wRel);
      }
      phaseLogs.push(`${tag}:${res[0].p + 1}@${res[0].c.toFixed(0)}`);
    } else {
      phaseLogs.push(`${tag}:-`);
    }
  }

  // Try four base phases covering all 16 frames.
  for (let si = 0; si < BASE_SHIFTS.length; si++) {
    const start = Date.now();
    const phasesLeft = BASE_SHIFTS.length - si;
    // Give the remaining frame phases a share of the forward time on slow runners.
    const timeLeft = hardEnd - MIN_REVERSE_MS - start;
    if (timeLeft <= 0) break;
    const phaseBudget = Math.min(timeLeft, Math.ceil(timeLeft / phasesLeft) + 65);
    const beamWidth = si > 0 && baseTraceMs / si > 180 ? 7 : 10;
    const sh = BASE_SHIFTS[si];
    const result = traceBase(frames, sh, W, bulb, 1, beamWidth, start + phaseBudget);
    baseTraceMs += Date.now() - start;
    if (result.length > 0) bestBaseCost = Math.min(bestBaseCost, result[0].c);
    addRes(`F${sh}`, result);
  }

  const baseVotes = votes.slice();
  const typicalTraceMs = baseTraceMs / Math.max(1, ran);
  const reverseReserve = Math.min(MAX_REVERSE_RESERVE_MS, Math.max(MIN_REVERSE_MS, typicalTraceMs * 0.95));
  const forwardEnd = hardEnd - reverseReserve;
  const costlyBaseTraces = bestBaseCost > 75;
  // When all base traces are costly, try motion consistency earlier.
  const extraShifts = costlyBaseTraces ? COSTLY_TRACE_SHIFTS : EXTRA_SHIFTS;
  for (let ei = 0; ei < extraShifts.length; ei++) {
    let bp = 0;
    for (let p = 1; p < 12; p++) if (scores[p] > scores[bp]) bp = p;
    if (ei >= 1 && votes[bp] >= 4) break;
    if (Date.now() + Math.max(65, typicalTraceMs * 0.45) >= forwardEnd) break;
    const sh = extraShifts[ei];
    const followMotion = ei > 0 || costlyBaseTraces || baseVotes[bp] >= 3;
    addRes(`F${sh}`, traceBase(frames, sh, W, bulb, 1, 12, forwardEnd, followMotion));
  }

  const candidates = Array.from(scores.keys()).sort((a, b) => scores[b] - scores[a]);
  const [leader, runnerUp] = candidates;
  const bwdLogs = [];
  const reverseHits = new Uint8Array(12);
  const reverseMisses = new Uint8Array(12);

  function verify(plug, shift, deadline, followMotion = false) {
    if (Date.now() >= deadline) return;
    const rev = traceBase(frames, shift, W, plug, -1, 10, deadline, followMotion);
    const match = rev.find((result) => result.p === bulb);
    if (match) {
      if (rev[0] === match) reverseHits[plug] = 1;
      scores[plug] += Math.exp(-match.c * 0.025) * (rev[0] === match ? 1.0 : 0.4);
    } else if (rev.length > 0) {
      // An unfinished trace provides no evidence against the candidate.
      reverseMisses[plug] = 1;
    }
    bwdLogs.push(`${plug + 1}@${shift}${followMotion ? 'm' : ''}:${match ? match.c.toFixed(0) : '-'}`);
  }

  const leaderHasMajority = baseVotes[leader] >= 3;
  const hasRunnerUp = scores[runnerUp] > 0;
  const reverseStart = Date.now();
  const reverseTime = hardEnd - reverseStart;
  const canCheckBoth = hasRunnerUp && reverseTime >= 1.65 * typicalTraceMs;
  if (scores[leader] > 0 && reverseTime >= Math.min(MIN_REVERSE_MS, typicalTraceMs)) {
    // Give a single trace the full slot when two partial traces would fit poorly.
    const leaderEnd = canCheckBoth ? hardEnd - Math.max(MIN_REVERSE_MS, typicalTraceMs) : hardEnd;
    verify(leader, 0, leaderEnd);
    if (canCheckBoth) verify(runnerUp, 0, hardEnd);

    if (hardEnd - Date.now() >= Math.max(MIN_REVERSE_MS, typicalTraceMs) && !reverseHits[leader]) {
      if (reverseHits[runnerUp] || leaderHasMajority || !hasRunnerUp) {
        verify(leader, 9, hardEnd);
      } else {
        verify(runnerUp, 0, hardEnd, true);
      }
    }
  }

  // Keep a base-phase majority protected from the single-reverse score penalty.
  if (reverseMisses[leader] && !reverseHits[leader] && reverseHits[runnerUp] && !leaderHasMajority) {
    scores[leader] *= 0.5;
  }
  let bestP = leader;
  for (let p = 0; p < 12; p++) if (scores[p] > scores[bestP]) bestP = p;

  return { plug: bestP, ran, ms: Date.now() - t0, phaseLogs, bwdLogs };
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
