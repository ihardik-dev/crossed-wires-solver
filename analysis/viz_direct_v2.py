import os, numpy as np
from PIL import Image, ImageDraw

scratch = r'C:\Users\lucca\.gemini\antigravity\brain\818f9dab-9631-43db-8efb-95c458260ebb\scratch'
RX, RY, ROI_Y0 = 9.5, 7.5, 78

def load_cube(folder):
    frames = []
    for k in range(16):
        im = np.array(Image.open(os.path.join(folder, f'ms{k*200}.png')).convert('RGB'), dtype=np.float32)
        r, g, b = im[..., 0], im[..., 1], im[..., 2]
        wire = (b > g - 12) & (g > r + 15)
        alpha = np.clip(((g - 32.0) + (b - 48.0)) / 389.0, 0.0, 1.0) * wire
        frames.append(alpha[ROI_Y0:448, :])
    return np.stack(frames, axis=0)

ts = np.arange(0, 16, 2, dtype=np.float32); th = 2*np.pi*ts/16.0
ST = np.sin(th); CT1 = np.cos(th) - 1.0

OFFS_R = [(0.0, 0.0)]
for rad, n in [(0.10, 6), (0.20, 8), (0.32, 10), (0.46, 12)]:
    for k in range(n):
        ang = 2*np.pi*k/n; OFFS_R.append((rad*np.cos(ang), rad*np.sin(ang)))
OFFS_R = np.array(OFFS_R, dtype=np.float32)
OFFS_D = np.hypot(OFFS_R[:,0], OFFS_R[:,1])

ab_list = [(0.0, 0.0)]
for r, n_ang in [(0.25, 12), (0.50, 16), (0.75, 20), (1.00, 28), (1.15, 20)]:
    for k in range(n_ang):
        ang = 2*np.pi*k/n_ang; ab_list.append((r*np.cos(ang), r*np.sin(ang)))
AB_INIT = np.array(ab_list, dtype=np.float32)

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

def init_ab(At, px, py):
    mn = sample_8(At, px + RX*(AB_INIT[:,0:1]*ST[None,:]+AB_INIT[:,1:2]*CT1[None,:]),
                      py + RY*(AB_INIT[:,0:1]*CT1[None,:]-AB_INIT[:,1:2]*ST[None,:])).min(axis=1)
    bi = int(np.argmax(mn)); a0, b0 = float(AB_INIT[bi,0]), float(AB_INIT[bi,1])
    ga = a0 + OFFS_R[:7,0]; gb = b0 + OFFS_R[:7,1]
    fmn = sample_8(At, px + RX*(ga[:,None]*ST[None,:]+gb[:,None]*CT1[None,:]),
                       py + RY*(ga[:,None]*CT1[None,:]-gb[:,None]*ST[None,:])).min(axis=1)
    fi = int(np.argmax(fmn))
    return float(ga[fi]), float(gb[fi]), float(fmn[fi])

def local_ab(At, px, py, a0, b0):
    ga = a0 + OFFS_R[:,0]; gb = b0 + OFFS_R[:,1]
    m = ga*ga + gb*gb <= 1.38*1.38
    ga = ga[m]; gb = gb[m]; gd = OFFS_D[m]
    mn = sample_8(At, px + RX*(ga[:,None]*ST[None,:]+gb[:,None]*CT1[None,:]),
                      py + RY*(ga[:,None]*CT1[None,:]-gb[:,None]*ST[None,:])).min(axis=1)
    bi = int(np.argmax(mn - 0.35 * gd))
    return float(ga[bi]), float(gb[bi]), float(mn[bi]), float(gd[bi])

def recenter(img0, px, py, th_):
    nx, ny = -np.sin(th_), np.cos(th_)
    best_v = -1.0; best_o = 0.0
    for o in (-2.5, -1.5, -0.75, 0.0, 0.75, 1.5, 2.5):
        v = sample_one(img0, px + nx*o, py + ny*o)
        if v > best_v: best_v = v; best_o = o
    if best_v < 0.30: return None
    wsum = 0.0; osum = 0.0
    for o in (best_o-1.5, best_o-0.75, best_o, best_o+0.75, best_o+1.5):
        v = sample_one(img0, px + nx*o, py + ny*o)
        if v > 0.2: wsum += v; osum += v * o
    off = osum / wsum if wsum > 0 else best_o
    return px + nx*off, py + ny*off, best_v

def trace_path(At, bidx, beam_w=16, ds=5.0, max_steps=200):
    H, W = At.shape[1], At.shape[2]
    img0 = At[0]
    x = 29.5 + 60.0*bidx; y = 0.0; th_ = np.pi/2.0
    init_pts = [(x, y)]
    for _ in range(7):
        rc = recenter(img0, x + ds*np.cos(th_), y + ds*np.sin(th_), th_)
        if rc is None: break
        th_ = np.arctan2(rc[1]-y, rc[0]-x); x, y = rc[0], rc[1]
        init_pts.append((x, y))
    a0, b0, _ = init_ab(At, x, y)
    # state: (cost, x, y, th, a, b, da, db, st, path, costs_log)
    beam = [(0.0, x, y, th_, a0, b0, 0.0, 0.0, 0, init_pts, [])]
    plug_best = {}
    dths = (-1.15, -0.82, -0.52, -0.26, 0.0, 0.26, 0.52, 0.82, 1.15)
    for step in range(max_steps):
        if not beam: break
        nxt = []
        for cost, cx, cy, cth, ca, cb, cda, cdb, st, path, clog in beam:
            if cy >= H - 14:
                pidx = int(round((cx - 29.5)/60.0))
                if 0 <= pidx < 12 and abs(cx - (29.5 + 60.0*pidx)) < 22:
                    if pidx not in plug_best or cost < plug_best[pidx][0]:
                        plug_best[pidx] = (cost, path, clog)
                continue
            if st > 4 and cy < 8: continue
            pa = ca + 0.5*cda; pb = cb + 0.5*cdb
            seen_xy = []
            for dth in dths:
                nth = cth + dth
                px = cx + ds*np.cos(nth); py = cy + ds*np.sin(nth)
                if px < 4 or px >= W-4 or py < 2 or py >= H-2: continue
                if sample_one(img0, px, py) < 0.22: continue
                rc = recenter(img0, px, py, nth)
                if rc is None: continue
                rx, ry, v0 = rc
                if any((rx-sx)**2 + (ry-sy)**2 < 4.5 for sx, sy in seen_xy): continue
                seen_xy.append((rx, ry))
                ath = np.arctan2(ry-cy, rx-cx)
                adth = ((ath - cth + np.pi) % (2*np.pi)) - np.pi
                if abs(adth) > 1.45: continue
                na, nb, mn, gd = local_ab(At, rx, ry, pa, pb)
                jump = float(np.hypot(na - ca, nb - cb))
                if ry > H - 42:
                    dc = max(0.0, 0.55 - mn)*2.0 + (adth*adth)*0.4 + 0.03
                else:
                    dc = max(0.0, 0.80 - mn)*14.0 + max(0.0, jump - 0.16)*5.0 + (adth*adth)*0.45 + 0.03
                nda = 0.5*cda + 0.5*max(-0.20, min(0.20, na-ca))
                ndb = 0.5*cdb + 0.5*max(-0.20, min(0.20, nb-cb))
                nxt.append((cost+dc, rx, ry, ath, na, nb, nda, ndb, st+1, path+[(rx,ry)], clog+[(rx,ry,mn,jump,adth,dc,na,nb)]))
        nxt.sort(key=lambda z: z[0])
        buckets = set(); beam = []
        for s in nxt:
            bk = (int(s[1]//5), int(s[2]//5), int(round(s[3]/0.5)), int(round(s[4]/0.28)), int(round(s[5]/0.28)))
            if bk in buckets: continue
            buckets.add(bk); beam.append(s)
            if len(beam) >= beam_w: break
        if plug_best and beam and beam[0][0] > min(v[0] for v in plug_best.values()) + 18.0:
            break
    return sorted([(c, p, pt, cl) for p, (c, pt, cl) in plug_best.items()])

# Visualize 2586 B11 (and B1, B2, B3 which ALL went to P9!) on top of tomo_psi_95_75.png!
A = load_cube(os.path.join(scratch, 'verified', '2586cbb300eeb1f7'))
At = A[::2]
base = Image.open(os.path.join(scratch, 'viz_2586', 'tomo_psi_95_75.png')).convert('RGB')
base = base.point(lambda p: int(p * 0.45))
dr = ImageDraw.Draw(base)
colors = {0:(255,60,60), 1:(60,255,60), 2:(60,160,255), 10:(255,255,0)}
for b in [0, 1, 2, 10]:
    res = trace_path(At, b, beam_w=16, ds=5.0)
    if res:
        c, p, pts, clog = res[0]
        dr.line(pts, fill=colors[b], width=2)
        print(f"2586 B{b+1:2d} -> P{p+1:2d} (c={c:.2f}, steps={len(clog)})")
        # Print top 5 worst cost steps!
        worst = sorted(clog, key=lambda z: -z[5])[:5]
        for (x, y, mn, jmp, adth, dc, na, nb) in worst:
            print(f"   worst ({x:5.1f},{y+ROI_Y0:5.1f}): dc={dc:4.2f} mn={mn:.2f} jmp={jmp:.2f} dth={np.degrees(adth):+5.0f}° ab=({na:+.2f},{nb:+.2f})")
base.save(os.path.join(scratch, 'viz_2586', 'direct_v2_overlay.png'))

# Print B11's full route checkpoints on 2586 to verify visually!
res10 = trace_path(At, 10, beam_w=16, ds=5.0)
print("2586 B11 top3:", [(f"P{p+1}", round(c, 2)) for c, p, _, _ in res10[:3]])
# Draw B11's #2 runner-up (P6) in magenta on separate copy
if len(res10) >= 2:
    b2 = Image.open(os.path.join(scratch, 'viz_2586', 'tomo_psi_95_75.png')).convert('RGB').point(lambda p: int(p*0.45))
    d2 = ImageDraw.Draw(b2)
    d2.line(res10[1][2], fill=(255,0,255), width=2)
    d2.line(res10[0][2], fill=(255,255,0), width=2)
    b2.save(os.path.join(scratch, 'viz_2586', 'b11_p10_vs_p6.png'))
print("Saved direct_v2_overlay.png and b11_p10_vs_p6.png")
