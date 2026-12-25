import os, time, numpy as np
from PIL import Image

scratch = r'C:\Users\lucca\.gemini\antigravity\brain\818f9dab-9631-43db-8efb-95c458260ebb\scratch'
ROI_Y0 = 78

# ALL 30 SERVER-VERIFIED SAMPLES! (14 TRUE + 16 FALSE, answer is 0-indexed -> plug1 = answer + 1)
TRUE_SAMPLES = [
    ('2586cbb300eeb1f7', 10),
    ('73d2a9b2e612e62b', 7),
    ('fc49ba41b0bacd9a', 6),
    ('eaa1e6067ecf39bf', 4),
    ('bb95aeb16b49721e', 2),
    ('39d703e3c0fc124d', 5),
    ('e2ccdf5ebbd1fd41', 12),
    ('5737273a2fa2f1df', 2),
    ('216c5d72bfac8124', 7),
    ('4418b30fbcf6fea0', 11),
    ('6637c08f39f94d10', 1),
    ('68016141724b0c50', 4),
    ('4661fcf0f8040af7', 3),
    ('e2effc13147765b2', 7),
]
FALSE_SAMPLES = [
    ('a67251ce3a0af6a2', 2),
    ('82c9d352a2a19ca7', 8),
    ('7c79bf9ff49a17b1', 9),
    ('1e5b9defdc697f47', 12),
    ('b70c73c7a5e595e0', 11),
    ('f14545b131382f5e', 4),
    ('f7b5e219f63b92cb', 9),
    ('ef837a09fdb728cd', 10),
    ('68c44dd038ed765b', 4),
    ('f0dcda7702b6ab03', 10),
    ('612ba642848557aa', 3),
    ('c8c1913b825ef37f', 2),
    ('d1cf4fc04bd8e997', 2),
    ('7cd1d937fc4b15e2', 6),
    ('5b2bd046ac569d29', 11),
    ('468c450250a2fc51', 5),
]

def load_cube(sid):
    folder = os.path.join(scratch, 'verified', sid)
    frames = []
    for k in range(16):
        im = np.array(Image.open(os.path.join(folder, f'ms{k*200}.png')).convert('RGB'), dtype=np.float32)
        r, g, b = im[..., 0], im[..., 1], im[..., 2]
        wire = (b > g - 12) & (g > r + 15)
        alpha = np.clip(((g - 32.0) + (b - 48.0)) / 389.0, 0.0, 1.0) * wire
        frames.append(alpha[ROI_Y0:448, :])
    return np.stack(frames, axis=0)

def detect_bulb(sid):
    im = np.array(Image.open(os.path.join(scratch, 'verified', sid, 'ms0.png')).convert('RGB'), dtype=np.float32)
    r, g, b = im[:72,:,0], im[:72,:,1], im[:72,:,2]
    ys, xs = np.where((r > 180) & (g > 140) & (r - b > 60))
    scores = np.zeros(12)
    for x, y in zip(xs, ys):
        if y < 14: continue
        idx = int((x - 29.5)/60.0 + 0.5)
        if 0 <= idx < 12: scores[idx] += (r[y,x] - b[y,x]) + 0.5*(g[y,x] - b[y,x])
    return int(np.argmax(scores))

DATA = {sid: (load_cube(sid), detect_bulb(sid)) for sid, _ in TRUE_SAMPLES + FALSE_SAMPLES}
print(f"Preloaded {len(DATA)} verified samples (14 TRUE + 16 FALSE)!")

AB_INIT = [(0.0, 0.0)]
for r, n in [(0.30, 8), (0.60, 12), (0.85, 16), (1.02, 20), (1.18, 12)]:
    for k in range(n):
        ang = 2*np.pi*k/n; AB_INIT.append((r*np.cos(ang), r*np.sin(ang)))
AB_INIT = np.array(AB_INIT, dtype=np.float32)

OFFS = [(0.0, 0.0, 0.0)]
for r, n in [(0.12, 6), (0.26, 8), (0.44, 10)]:
    for k in range(n):
        ang = 2*np.pi*k/n; OFFS.append((r*np.cos(ang), r*np.sin(ang), r))
OFFS = np.array(OFFS, dtype=np.float32)

def sample_T(At, xs, ys):
    T, H, W = At.shape
    x0 = np.floor(xs).astype(np.int32); y0 = np.floor(ys).astype(np.int32)
    fx = xs - x0; fy = ys - y0
    valid = (x0>=0)&(x0+1<W)&(y0>=0)&(y0+1<H)
    x0c = np.clip(x0,0,W-2); y0c = np.clip(y0,0,H-2)
    tidx = np.arange(T)[None,:]
    v = (At[tidx,y0c,x0c]*(1-fx)*(1-fy) + At[tidx,y0c,x0c+1]*fx*(1-fy) +
         At[tidx,y0c+1,x0c]*(1-fx)*fy + At[tidx,y0c+1,x0c+1]*fx*fy)
    return np.where(valid, v, 0.0)

def sample_one(img, x, y):
    H, W = img.shape
    x0 = int(np.floor(x)); y0 = int(np.floor(y))
    if x0 < 0 or x0+1 >= W or y0 < 0 or y0+1 >= H: return 0.0
    fx = x - x0; fy = y - y0
    return float(img[y0,x0]*(1-fx)*(1-fy) + img[y0,x0+1]*fx*(1-fy) +
                 img[y0+1,x0]*(1-fx)*fy + img[y0+1,x0+1]*fx*fy)

def trace_base(A, start_idx, direction, base_shift=0, n_frames=16, rx=9.5, ry=7.5,
               beam_w=12, w_tan=5.0, w_jmp=14.0, ds=5.0, agg_mode='min'):
    # Circularly roll A so `base_shift` becomes frame 0!
    Ar = np.roll(A, -base_shift, axis=0)
    At = Ar if n_frames == 16 else Ar[::2]
    T, H, W = At.shape
    ts_ = np.arange(T, dtype=np.float32); th_ = 2*np.pi*ts_/T
    ST_ = np.sin(th_); CT1_ = np.cos(th_) - 1.0
    img0 = At[0]
    x = 29.5 + 60.0*start_idx; y = 0.0 if direction == 1 else float(H - 1)
    ang = np.pi/2 if direction == 1 else -np.pi/2
    def rc(px, py, a):
        nx, ny = -np.sin(a), np.cos(a)
        bv = -1; bo = 0
        for o in (-2.5, -1.5, -0.75, 0, 0.75, 1.5, 2.5):
            v = sample_one(img0, px+nx*o, py+ny*o)
            if v > bv: bv = v; bo = o
        if bv < 0.30: return None
        ws = os_ = 0.0
        for o in (bo-1.5, bo-0.75, bo, bo+0.75, bo+1.5):
            v = sample_one(img0, px+nx*o, py+ny*o)
            if v > 0.2: ws += v; os_ += v*o
        off = os_/ws if ws > 0 else bo
        return px+nx*off, py+ny*off
    for _ in range(12):
        if (y >= 35) if direction == 1 else (y <= H - 36): break
        r = rc(x+ds*np.cos(ang), y+ds*np.sin(ang), ang)
        if not r: break
        ang = np.arctan2(r[1]-y, r[0]-x); x, y = r
    vals0 = sample_T(At, x + rx*(AB_INIT[:,0:1]*ST_[None,:]+AB_INIT[:,1:2]*CT1_[None,:]),
                         y + ry*(AB_INIT[:,0:1]*CT1_[None,:]-AB_INIT[:,1:2]*ST_[None,:]))
    mn0 = vals0.min(axis=1)
    bi = int(np.argmax(mn0)); a0, b0 = float(AB_INIT[bi,0]), float(AB_INIT[bi,1])
    beam = [(0.0, x, y, ang, a0, b0, 0.0, 0.0, 0)]
    best_dest = {}
    dths = (-1.15, -0.78, -0.45, -0.20, 0.0, 0.20, 0.45, 0.78, 1.15)
    for step in range(210):
        if not beam: break
        nxt = []
        for cost, cx, cy, cth, ca, cb, cda, cdb, st in beam:
            done = (cy >= H - 14) if direction == 1 else (cy <= 14)
            if done:
                oi = int(round((cx - 29.5)/60.0))
                if 0 <= oi < 12 and abs(cx - (29.5 + 60.0*oi)) < 22:
                    if oi not in best_dest or cost < best_dest[oi]: best_dest[oi] = cost
                continue
            if st > 4 and (cy < 8 if direction == 1 else cy > H - 8): continue
            pa = ca + 0.5*cda; pb = cb + 0.5*cdb
            seen = []
            for dth in dths:
                nth = cth + dth
                px, py = cx + ds*np.cos(nth), cy + ds*np.sin(nth)
                if px < 4 or px >= W-4 or py < 2 or py >= H-2: continue
                if sample_one(img0, px, py) < 0.25: continue
                r = rc(px, py, nth)
                if not r: continue
                rx_, ry_ = r
                if any((rx_-sx)**2 + (ry_-sy)**2 < 4.0 for sx, sy in seen): continue
                seen.append((rx_, ry_))
                ath = np.arctan2(ry_-cy, rx_-cx)
                adth = ((ath - cth + np.pi) % (2*np.pi)) - np.pi
                if abs(adth) > 1.45: continue
                ga = pa + OFFS[:,0]; gb = pb + OFFS[:,1]; gd = OFFS[:,2]
                m = ga*ga + gb*gb <= 1.38*1.38
                ga, gb, gd = ga[m], gb[m], gd[m]
                vals = sample_T(At, rx_ + rx*(ga[:,None]*ST_[None,:]+gb[:,None]*CT1_[None,:]),
                                    ry_ + ry*(ga[:,None]*CT1_[None,:]-gb[:,None]*ST_[None,:]))
                agg = vals.min(axis=1) if agg_mode == 'min' else (0.5*vals.min(axis=1) + 0.5*vals.mean(axis=1))
                j = int(np.argmax(agg - 0.35*gd))
                na, nb, bmn = float(ga[j]), float(gb[j]), float(agg[j])
                near_end = (ry_ > H - 42) if direction == 1 else (ry_ < 42)
                if near_end:
                    dc = max(0.0, 0.55 - bmn)*2.0 + adth*adth*0.4
                else:
                    mx, my = 0.5*(cx+rx_), 0.5*(cy+ry_)
                    ma, mb = 0.5*(ca+na), 0.5*(cb+nb)
                    mv = sample_T(At, (mx + rx*(ma*ST_ + mb*CT1_))[None,:], (my + ry*(ma*CT1_ - mb*ST_))[None,:])[0]
                    mmn = float(mv.min()) if agg_mode == 'min' else float(0.5*mv.min() + 0.5*mv.mean())
                    jmp = float(np.hypot(na - ca, nb - cb))
                    dc = max(0.0, 0.80 - bmn)*14.0 + max(0.0, 0.72 - mmn)*10.0 + max(0.0, jmp - 0.14)*w_jmp + adth*adth*w_tan
                nc = cost + dc
                if best_dest and nc > min(best_dest.values()) + 20.0: continue
                nda = max(-0.20, min(0.20, na - ca)); ndb = max(-0.20, min(0.20, nb - cb))
                nxt.append((nc, rx_, ry_, ath, na, nb, 0.5*cda+0.5*nda, 0.5*cdb+0.5*ndb, st+1))
        nxt.sort(key=lambda z: z[0])
        bks = set(); beam = []
        for s in nxt:
            bk = (int(s[1]//5), int(s[2]//5), int(round(s[3]*2)), int(round(s[4]*3.57)), int(round(s[5]*3.57)))
            if bk in bks: continue
            bks.add(bk); beam.append(s)
            if len(beam) >= beam_w: break
        if best_dest and beam and beam[0][0] > min(best_dest.values()) + 18.0: break
    return sorted([(c, p) for p, c in best_dest.items()])

# Precompute ALL 4 orthogonal base-frame FWD results for ALL 30 samples ONCE (super fast comparison!)
t0 = time.time()
RES = {} # sid -> {shift: [(c, p), ...]}
SHIFTS = [0, 4, 8, 12]
for sid, _ in TRUE_SAMPLES + FALSE_SAMPLES:
    A, b = DATA[sid]
    RES[sid] = {}
    for sh in SHIFTS:
        RES[sid][sh] = trace_base(A, b, 1, base_shift=sh, n_frames=16, beam_w=12, w_tan=5.0, w_jmp=14.0, ds=5.0, agg_mode='min')
print(f"Precomputed 4-phase FWD on 30 samples in {time.time()-t0:.1f}s!\n")

def score_pred(label, pred_fn):
    th = 0; fa = 0; miss = []
    for sid, tp in TRUE_SAMPLES:
        p = pred_fn(sid)
        if p == tp: th += 1
        else: miss.append(f"T:{sid[:4]}->{p}!={tp}")
    for sid, bp in FALSE_SAMPLES:
        p = pred_fn(sid)
        if p != bp: fa += 1
        else: miss.append(f"F:{sid[:4]}=={bp}")
    print(f"{label:32s}: TRUE={th:2d}/14 ({100*th/14:4.0f}%)  FALSE_av={fa:2d}/16 ({100*fa/16:4.0f}%)  tot={th+fa:2d}/30 ({100*(th+fa)/30:4.0f}%)")
    if len(miss) <= 6: print("   miss:", miss)

# 1. Single base frames
for sh in SHIFTS:
    score_pred(f"single base={sh*200}ms", lambda s, sh=sh: (RES[s][sh][0][1]+1 if RES[s][sh] else -1))

# 2. 2-phase (0, 8) soft-score & min-cost
def fuse(sid, shifts, mode='exp', temp=6.0):
    sc = np.zeros(12, dtype=np.float64)
    minc = np.full(12, 1e9, dtype=np.float64)
    for sh in shifts:
        r = RES[sid][sh]
        if not r: continue
        c0 = r[0][0]
        if mode == 'vote':
            sc[r[0][1]] += 1.0
        elif mode == 'exp':
            for c, p in r:
                sc[p] += np.exp(-(c - c0) / temp)
        elif mode == 'exp_abs':
            for c, p in r:
                sc[p] += np.exp(-c / temp)
        elif mode == 'min':
            for c, p in r:
                if c < minc[p]: minc[p] = c
        elif mode == 'sum_pen':
            seen = set()
            for c, p in r:
                sc[p] -= min(c, 50.0); seen.add(p)
            for p in range(12):
                if p not in seen: sc[p] -= 55.0
    if mode == 'min':
        return int(np.argmin(minc)) + 1 if minc.min() < 1e8 else -1
    return int(np.argmax(sc)) + 1 if (sc != 0).any() else -1

score_pred("2-phase (0,8)   exp(T=6)",  lambda s: fuse(s, [0, 8], 'exp', 6.0))
score_pred("2-phase (0,8)   exp_abs(T=8)", lambda s: fuse(s, [0, 8], 'exp_abs', 8.0))
score_pred("2-phase (0,8)   min",       lambda s: fuse(s, [0, 8], 'min'))
score_pred("2-phase (0,8)   sum_pen",   lambda s: fuse(s, [0, 8], 'sum_pen'))
score_pred("4-phase (0,4,8,12) vote",   lambda s: fuse(s, [0, 4, 8, 12], 'vote'))
score_pred("4-phase (0,4,8,12) exp(T=6)", lambda s: fuse(s, [0, 4, 8, 12], 'exp', 6.0))
score_pred("4-phase (0,4,8,12) exp_abs(8)", lambda s: fuse(s, [0, 4, 8, 12], 'exp_abs', 8.0))
score_pred("4-phase (0,4,8,12) min",    lambda s: fuse(s, [0, 4, 8, 12], 'min'))
score_pred("4-phase (0,4,8,12) sum_pen",lambda s: fuse(s, [0, 4, 8, 12], 'sum_pen'))

# Check unanimous vs split accuracy on 4-phase!
agree_t = 0; agree_t_ok = 0; split_t = 0; split_t_ok = 0
for sid, tp in TRUE_SAMPLES:
    ps = [RES[sid][sh][0][1]+1 if RES[sid][sh] else -1 for sh in SHIFTS]
    top_cnt = max(ps.count(x) for x in set(ps) if x > 0)
    pred = fuse(sid, SHIFTS, 'exp_abs', 8.0)
    if top_cnt >= 3:
        agree_t += 1; agree_t_ok += (pred == tp)
    else:
        split_t += 1; split_t_ok += (pred == tp)
print(f"\nTRUE breakdown: >=3/4 agree = {agree_t_ok}/{agree_t} | split = {split_t_ok}/{split_t}")

# Print exact 4-phase predictions on ALL 6 missed TRUE cases?
print("\n=== ALL 14 TRUE (4-phase predictions) ===")
for sid, tp in TRUE_SAMPLES:
    ps = [f"{RES[sid][sh][0][1]+1}:{RES[sid][sh][0][0]:.0f}" if RES[sid][sh] else "-" for sh in SHIFTS]
    fp = fuse(sid, SHIFTS, 'exp_abs', 8.0)
    print(f"  {sid[:6]} true=P{tp:2d} fuse=P{fp:2d} {'OK' if fp==tp else 'MISS'} | {'  '.join(ps)}")
print("=== ALL 16 FALSE (4-phase predictions) ===")
for sid, bp in FALSE_SAMPLES:
    ps = [f"{RES[sid][sh][0][1]+1}:{RES[sid][sh][0][0]:.0f}" if RES[sid][sh] else "-" for sh in SHIFTS]
    fp = fuse(sid, SHIFTS, 'exp_abs', 8.0)
    print(f"  {sid[:6]} bad =P{bp:2d} fuse=P{fp:2d} {'OK' if fp!=bp else 'SAME'} | {'  '.join(ps)}")
