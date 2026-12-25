import os, time, numpy as np
from PIL import Image

scratch = r'C:\Users\lucca\.gemini\antigravity\brain\818f9dab-9631-43db-8efb-95c458260ebb\scratch'
ROI_Y0 = 78

TRUE_SAMPLES = [
    ('2586cbb300eeb1f7', 10),
    ('73d2a9b2e612e62b', 7),
    ('fc49ba41b0bacd9a', 6),
    ('eaa1e6067ecf39bf', 4),
    ('bb95aeb16b49721e', 2),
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

def trace_cfg(A, start_idx, direction, rx=9.5, ry=7.5, beam_w=16, w_tan=4.0, w_jmp=14.0, ds=4.5, agg_mode='min', n_frames=16):
    At = A if n_frames == 16 else A[::2]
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
    for _ in range(7):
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
    for step in range(230):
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
                if agg_mode == 'min': agg = vals.min(axis=1)
                elif agg_mode == 'q10': agg = np.partition(vals, 1, axis=1)[:, 1] # 2nd smallest!
                else: agg = 0.5*vals.min(axis=1) + 0.5*vals.mean(axis=1)
                j = int(np.argmax(agg - 0.35*gd))
                na, nb, bmn = float(ga[j]), float(gb[j]), float(agg[j])
                near_end = (ry_ > H - 42) if direction == 1 else (ry_ < 42)
                if near_end:
                    dc = max(0.0, 0.55 - bmn)*2.0 + adth*adth*0.4
                else:
                    mx, my = 0.5*(cx+rx_), 0.5*(cy+ry_)
                    ma, mb = 0.5*(ca+na), 0.5*(cb+nb)
                    mv = sample_T(At, (mx + rx*(ma*ST_ + mb*CT1_))[None,:], (my + ry*(ma*CT1_ - mb*ST_))[None,:])[0]
                    mmn = float(mv.min()) if agg_mode == 'min' else float(np.partition(mv, 1)[1])
                    jmp = float(np.hypot(na - ca, nb - cb))
                    dc = max(0.0, 0.80 - bmn)*14.0 + max(0.0, 0.72 - mmn)*10.0 + max(0.0, jmp - 0.14)*w_jmp + adth*adth*w_tan
                nc = cost + dc
                if best_dest and nc > min(best_dest.values()) + 22.0: continue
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

def eval_cfg(label, use_bwd=False, verbose=False, **kw):
    t0 = time.time()
    thit = 0; favoid = 0
    bad_list = []
    for is_true, samples in [(True, TRUE_SAMPLES), (False, FALSE_SAMPLES)]:
        for sid, tp in samples:
            A, b = DATA[sid]
            fwd = trace_cfg(A, b, 1, **kw)
            if not fwd:
                p = -1
            elif use_bwd:
                bp, bt = fwd[0][1], 1e9
                for fc, fp in fwd[:3]:
                    if fc > fwd[0][0] + 18.0: break
                    rev = trace_cfg(A, fp, -1, **kw)
                    rc = next((c for c, rb in rev if rb == b), 45.0)
                    if fc + rc < bt: bt = fc + rc; bp = fp
                p = bp + 1
            else:
                p = fwd[0][1] + 1
            if is_true:
                if p == tp: thit += 1
                else: bad_list.append(f"T:{sid[:4]}->{p}(!={tp})")
            else:
                if p != tp: favoid += 1
                else: bad_list.append(f"F:{sid[:4]}=={tp}")
    print(f"{label:30s} ({time.time()-t0:4.1f}s): TRUE={thit}/5  FALSE_av={favoid}/10  tot={thit+favoid}/15  miss={bad_list}")

eval_cfg("16f b16 t4.0 j14 ds5 min",    n_frames=16, beam_w=16, w_tan=4.0, w_jmp=14.0, ds=5.0, agg_mode='min')
eval_cfg("16f b16 t6.0 j14 ds5 min",    n_frames=16, beam_w=16, w_tan=6.0, w_jmp=14.0, ds=5.0, agg_mode='min')
eval_cfg("16f b16 t4.0 j14 ds5 q10",    n_frames=16, beam_w=16, w_tan=4.0, w_jmp=14.0, ds=5.0, agg_mode='q10')
eval_cfg("16f b16 t4.0 j14 ds5 mix",    n_frames=16, beam_w=16, w_tan=4.0, w_jmp=14.0, ds=5.0, agg_mode='mix')
eval_cfg("16f b16 t4.0 j14 ds4 min",    n_frames=16, beam_w=16, w_tan=4.0, w_jmp=14.0, ds=4.0, agg_mode='min')
eval_cfg("16f b16 t4.0 j14 ds5 BIDIR",  n_frames=16, beam_w=16, w_tan=4.0, w_jmp=14.0, ds=5.0, agg_mode='min', use_bwd=True)
eval_cfg("16f b16 t6.0 j14 ds4 BIDIR",  n_frames=16, beam_w=16, w_tan=6.0, w_jmp=14.0, ds=4.0, agg_mode='min', use_bwd=True)
