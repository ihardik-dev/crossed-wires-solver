import os, numpy as np
from PIL import Image, ImageDraw

scratch = r'C:\Users\lucca\.gemini\antigravity\brain\818f9dab-9631-43db-8efb-95c458260ebb\scratch'
out_dir = os.path.join(scratch, 'viz_v10_fail')
os.makedirs(out_dir, exist_ok=True)
RX, RY, ROI_Y0 = 9.5, 7.5, 78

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
    m = (r > 180) & (g > 140) & (r - b > 60)
    ys, xs = np.where(m)
    scores = np.zeros(12)
    for x, y in zip(xs, ys):
        if y < 14: continue
        idx = int((x - 29.5)/60.0 + 0.5)
        if 0 <= idx < 12: scores[idx] += (r[y,x] - b[y,x]) + 0.5*(g[y,x] - b[y,x])
    return int(np.argmax(scores))

def sample_bilin(img, x, y):
    H, W = img.shape
    x0 = np.floor(x).astype(np.int32); y0 = np.floor(y).astype(np.int32)
    fx = x - x0; fy = y - y0
    valid = (x0>=0)&(x0+1<W)&(y0>=0)&(y0+1<H)
    x0c = np.clip(x0,0,W-2); y0c = np.clip(y0,0,H-2)
    v = (img[y0c,x0c]*(1-fx)*(1-fy) + img[y0c,x0c+1]*fx*(1-fy) +
         img[y0c+1,x0c]*(1-fx)*fy + img[y0c+1,x0c+1]*fx*fy)
    return np.where(valid, v, 0.0)

def save_psi_map(A, path):
    H, W = A.shape[1], A.shape[2]
    ys_g, xs_g = np.meshgrid(np.arange(H, dtype=np.float32), np.arange(W, dtype=np.float32), indexing='ij')
    best_mn = np.zeros((H, W), dtype=np.float32)
    best_psi = np.zeros((H, W), dtype=np.float32)
    for psi_deg in range(-180, 180, 12):
        psi = np.radians(psi_deg)
        mn = np.ones((H, W), dtype=np.float32)
        for t in range(0, 16, 2):
            th = 2*np.pi*t/16.0
            mn = np.minimum(mn, sample_bilin(A[t], xs_g + RX*np.sin(th+psi), ys_g + RY*np.cos(th+psi)))
        b = mn > best_mn; best_mn[b] = mn[b]; best_psi[b] = psi_deg
    hue = ((best_psi + 180.0) % 360.0) / 360.0
    val = np.clip(best_mn * 1.1, 0, 1)
    hi = np.floor(hue * 6).astype(np.int32) % 6
    f = hue * 6 - np.floor(hue * 6); q = val*(1-f); tt = val*f
    rgb = np.zeros((H, W, 3), dtype=np.float32)
    for i, (rc, gc, bc) in enumerate([(val,tt,0),(q,val,0),(0,val,tt),(0,q,val),(tt,0,val),(val,0,q)]):
        m = (hi == i)
        rgb[m,0] = rc[m] if isinstance(rc, np.ndarray) else rc
        rgb[m,1] = gc[m] if isinstance(gc, np.ndarray) else gc
        rgb[m,2] = bc[m] if isinstance(bc, np.ndarray) else bc
    return Image.fromarray((rgb * 255).astype(np.uint8))

# Exact mirror of v10.1 (using bilinear for diagnostic) tracing with path + worst steps!
ts = np.arange(0, 16, 2, dtype=np.float32); th = 2*np.pi*ts/16.0
ST = np.sin(th); CT1 = np.cos(th) - 1.0
OFFS = [(0.0, 0.0, 0.0)]
for r, n in [(0.12, 6), (0.26, 8), (0.44, 10)]:
    for k in range(n):
        ang = 2*np.pi*k/n; OFFS.append((r*np.cos(ang), r*np.sin(ang), r))
OFFS = np.array(OFFS, dtype=np.float32)
AB_INIT = [(0.0, 0.0)]
for r, n in [(0.30, 8), (0.60, 12), (0.85, 16), (1.02, 20), (1.18, 12)]:
    for k in range(n):
        ang = 2*np.pi*k/n; AB_INIT.append((r*np.cos(ang), r*np.sin(ang)))
AB_INIT = np.array(AB_INIT, dtype=np.float32)

def sample_8(At, xs, ys):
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

def trace_v10(At, start_idx, direction=1, beam_w=10, w_tan=1.8, w_jmp=12.0, ds=5.5, use_16=False):
    H, W = At.shape[1], At.shape[2]
    T = At.shape[0]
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
    pts0 = [(x, y)]
    for _ in range(6):
        r = rc(x+ds*np.cos(ang), y+ds*np.sin(ang), ang)
        if not r: break
        ang = np.arctan2(r[1]-y, r[0]-x); x, y = r; pts0.append((x, y))
    mn0 = sample_8(At, x + RX*(AB_INIT[:,0:1]*ST_[None,:]+AB_INIT[:,1:2]*CT1_[None,:]),
                       y + RY*(AB_INIT[:,0:1]*CT1_[None,:]-AB_INIT[:,1:2]*ST_[None,:])).min(axis=1)
    bi = int(np.argmax(mn0)); a0, b0 = float(AB_INIT[bi,0]), float(AB_INIT[bi,1])
    beam = [(0.0, x, y, ang, a0, b0, 0.0, 0.0, 0, pts0, [])]
    best_dest = {}
    dths = (-1.15, -0.78, -0.45, -0.20, 0.0, 0.20, 0.45, 0.78, 1.15)
    for step in range(190):
        if not beam: break
        nxt = []
        for cost, cx, cy, cth, ca, cb, cda, cdb, st, path, clog in beam:
            done = (cy >= H - 14) if direction == 1 else (cy <= 14)
            if done:
                oi = int(round((cx - 29.5)/60.0))
                if 0 <= oi < 12 and abs(cx - (29.5 + 60.0*oi)) < 22:
                    if oi not in best_dest or cost < best_dest[oi][0]:
                        best_dest[oi] = (cost, path, clog)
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
                rx, ry = r
                if any((rx-sx)**2 + (ry-sy)**2 < 4.5 for sx, sy in seen): continue
                seen.append((rx, ry))
                ath = np.arctan2(ry-cy, rx-cx)
                adth = ((ath - cth + np.pi) % (2*np.pi)) - np.pi
                if abs(adth) > 1.45: continue
                ga = pa + OFFS[:,0]; gb = pb + OFFS[:,1]; gd = OFFS[:,2]
                m = ga*ga + gb*gb <= 1.38*1.38
                ga, gb, gd = ga[m], gb[m], gd[m]
                mn = sample_8(At, rx + RX*(ga[:,None]*ST_[None,:]+gb[:,None]*CT1_[None,:]),
                                  ry + RY*(ga[:,None]*CT1_[None,:]-gb[:,None]*ST_[None,:])).min(axis=1)
                j = int(np.argmax(mn - 0.35*gd))
                na, nb, bmn = float(ga[j]), float(gb[j]), float(mn[j])
                near_end = (ry > H - 42) if direction == 1 else (ry < 42)
                if near_end:
                    dc = max(0.0, 0.55 - bmn)*2.0 + adth*adth*0.4
                    mmn = 1.0; jmp = 0.0
                else:
                    mx, my = 0.5*(cx+rx), 0.5*(cy+ry)
                    ma, mb = 0.5*(ca+na), 0.5*(cb+nb)
                    mmn = float(sample_8(At, (mx + RX*(ma*ST_ + mb*CT1_))[None,:], (my + RY*(ma*CT1_ - mb*ST_))[None,:]).min())
                    jmp = float(np.hypot(na - ca, nb - cb))
                    dc = max(0.0, 0.80 - bmn)*14.0 + max(0.0, 0.72 - mmn)*10.0 + max(0.0, jmp - 0.14)*w_jmp + adth*adth*w_tan
                nc = cost + dc
                nda = max(-0.20, min(0.20, na - ca)); ndb = max(-0.20, min(0.20, nb - cb))
                nxt.append((nc, rx, ry, ath, na, nb, 0.5*cda+0.5*nda, 0.5*cdb+0.5*ndb, st+1,
                            path+[(rx,ry)], clog+[(rx,ry+ROI_Y0,bmn,mmn,jmp,np.degrees(adth),dc,na,nb)]))
        nxt.sort(key=lambda z: z[0])
        bks = set(); beam = []
        for s in nxt:
            bk = (int(s[1]//5), int(s[2]//5), int(round(s[3]*2)), int(round(s[4]*3.57)), int(round(s[5]*3.57)))
            if bk in bks: continue
            bks.add(bk); beam.append(s)
            if len(beam) >= beam_w: break
        if best_dest and beam and beam[0][0] > min(v[0] for v in best_dest.values()) + 18.0: break
    return sorted([(c, p, pt, cl) for p, (c, pt, cl) in best_dest.items()])

# Inspect 3 failed cases: ef837a09fdb728cd (b=7, bad P10!), f7b5e219f63b92cb (b=6, bad P9!), 68c44dd038ed765b (b=1, bad P4!)
for sid, bad_p in [('ef837a09fdb728cd', 10), ('f7b5e219f63b92cb', 9), ('68c44dd038ed765b', 4)]:
    A = load_cube(sid)
    b = detect_bulb(sid)
    res = trace_v10(A[::2], b, 1, beam_w=10, w_tan=1.8, w_jmp=12.0, ds=5.5)
    print(f"\n=== {sid} (B{b+1}, != P{bad_p}) ===")
    print("  8-frame bilinear top3:", [(f"P{p+1}", round(c, 2)) for c, p, _, _ in res[:3]])
    if res:
        c, p, pts, clog = res[0]
        worst = sorted(clog, key=lambda z: -z[6])[:6]
        for (x, y, mn, mmn, jmp, dth, dc, na, nb) in worst:
            print(f"    ({x:5.1f},{y:5.1f}): dc={dc:5.2f} mn={mn:.2f} mmn={mmn:.2f} jmp={jmp:.2f} dth={dth:+5.0f}° ab=({na:+.2f},{nb:+.2f})")
        # Overlay on tomography!
        base = save_psi_map(A, None).point(lambda v: int(v * 0.45))
        dr = ImageDraw.Draw(base)
        dr.line(pts, fill=(255, 255, 0), width=2)
        for (x, y, mn, mmn, jmp, dth, dc, na, nb) in worst[:3]:
            dr.ellipse((x-5, y-ROI_Y0-5, x+5, y-ROI_Y0+5), outline=(255, 40, 40), width=2)
        base.save(os.path.join(out_dir, f'{sid}_tomo.png'))
    # Also test 16-frame + softer w_tan=0.8 + wider beam=18 on this EXACT failure!
    res16 = trace_v10(A, b, 1, beam_w=18, w_tan=0.8, w_jmp=12.0, ds=5.0)
    print("  16-frame b18 tan=0.8 top3:", [(f"P{p+1}", round(c, 2)) for c, p, _, _ in res16[:3]])
    # Also test w_tan=3.5 (stronger straightness)!
    res_t3 = trace_v10(A[::2], b, 1, beam_w=18, w_tan=3.5, w_jmp=16.0, ds=5.0)
    print("  8-frame  b18 tan=3.5 top3:", [(f"P{p+1}", round(c, 2)) for c, p, _, _ in res_t3[:3]])
