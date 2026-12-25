import os, numpy as np
from PIL import Image

scratch = r'C:\Users\lucca\.gemini\antigravity\brain\818f9dab-9631-43db-8efb-95c458260ebb\scratch'
out_dir = os.path.join(scratch, 'viz_2586')

def load_cube(folder):
    frames = []
    for k in range(16):
        im = np.array(Image.open(os.path.join(folder, f'ms{k*200}.png')).convert('RGB'), dtype=np.float32)
        r, g, b = im[..., 0], im[..., 1], im[..., 2]
        wire = (b > g - 12) & (g > r + 15)
        alpha = np.clip(((g - 32.0) + (b - 48.0)) / 389.0, 0.0, 1.0) * wire
        frames.append(alpha[78:448, :])
    return np.stack(frames, axis=0)

def sample_bilin(img, x, y):
    H, W = img.shape
    x0 = np.floor(x).astype(np.int32); y0 = np.floor(y).astype(np.int32)
    fx = x - x0; fy = y - y0
    valid = (x0 >= 0) & (x0 + 1 < W) & (y0 >= 0) & (y0 + 1 < H)
    x0c = np.clip(x0, 0, W - 2); y0c = np.clip(y0, 0, H - 2)
    v = (img[y0c, x0c]*(1-fx)*(1-fy) + img[y0c, x0c+1]*fx*(1-fy) +
         img[y0c+1, x0c]*(1-fx)*fy + img[y0c+1, x0c+1]*fx*fy)
    return np.where(valid, v, 0.0)

def track_normal_line(A, x0, y0_img, nx, ny):
    """Track wire peak along normal (nx, ny) from (x0, y0_img) across t=0..15."""
    y0 = y0_img - 78.0
    # Find initial peak near 0
    offs = np.arange(-12, 12.1, 0.5)
    vals = sample_bilin(A[0], x0 + nx*offs, y0 + ny*offs)
    bi = int(np.argmax(vals))
    if vals[bi] < 0.5:
        return None
    # Track 0..15
    n = np.zeros(16, dtype=np.float32)
    def peak(t, c):
        oo = np.arange(c - 4.5, c + 4.51, 0.5)
        vv = sample_bilin(A[t], x0 + nx*oo, y0 + ny*oo)
        j = int(np.argmax(vv))
        if vv[j] < 0.4: return c, 99.0
        l = j
        while l > 0 and vv[l-1] > 0.25: l -= 1
        r = j
        while r < len(vv)-1 and vv[r+1] > 0.25: r += 1
        sl = vv[l:r+1]; osl = oo[l:r+1]
        return float((sl*osl).sum()/sl.sum()), float(sl.sum())*0.5
    n[0], _ = peak(0, offs[bi])
    ws = [0.0]
    for t in range(1, 16):
        pred = n[t-1] if t == 1 else n[t-1] + 0.5*(n[t-1]-n[t-2])
        n[t], w = peak(t, pred)
        ws.append(w)
    th = 2*np.pi*np.arange(16)/16.0
    X = np.stack([np.ones(16), np.cos(th), np.sin(th)], axis=1)
    ok = np.array([w < 6.5 for w in ws])
    if ok.sum() < 8: return None
    beta = np.linalg.lstsq(X[ok], n[ok], rcond=None)[0]
    rms = float(np.sqrt(np.mean((n[ok] - X[ok]@beta)**2)))
    amp = float(np.hypot(beta[1], beta[2]))
    phi_n = np.degrees(np.arctan2(beta[1], beta[2]))
    ang_n = np.degrees(np.arctan2(ny, nx))
    psi = ((phi_n - ang_n + 180) % 360) - 180
    return amp, phi_n, ang_n, psi, rms, int(ok.sum()), n

A = load_cube(os.path.join(scratch, 'verified', '2586cbb300eeb1f7'))

# 1. Inspect the EXACT motion along B1 (top-left, had a HUGE black gap at y=115..140!)
print("=== B1 MOTION (from ms0, find centerline x(y) or y(x)) ===")
for y in range(88, 160, 6):
    # Find leftmost cyan run
    row = A[0, y-78, :120]
    xs = np.where(row > 0.5)[0]
    if len(xs) == 0: continue
    # Find end of first connected run
    e = 0
    while e+1 < len(xs) and xs[e+1] - xs[e] <= 2: e += 1
    cx = float(xs[:e+1].mean())
    r = track_normal_line(A, cx, y, 1.0, 0.0) # horizontal slice x(t)
    if r:
        amp, phi, angN, psi, rms, ncl, n = r
        print(f"  y={y:3d} x0={cx:5.1f} | x-slice: A={amp:5.2f} phi={phi:+6.1f} psi={psi:+6.1f} rms={rms:.2f} n={ncl}")
for x in range(40, 140, 10):
    col = A[0, 100-78:175-78, x]
    ys = np.where(col > 0.5)[0]
    if len(ys) == 0: continue
    e = 0
    while e+1 < len(ys) and ys[e+1] - ys[e] <= 2: e += 1
    cy = 100 + float(ys[:e+1].mean())
    r = track_normal_line(A, x, cy, 0.0, 1.0) # vertical slice y(t)
    if r:
        amp, phi, angN, psi, rms, ncl, n = r
        print(f"  x={x:3d} y0={cy:5.1f} | y-slice: A={amp:5.2f} phi={phi:+6.1f} psi={psi:+6.1f} rms={rms:.2f} n={ncl}")

# 2. Same for P12 (bottom-right, black gap at y=380..410)!
print("\n=== P12 MOTION (bottom-right) ===")
for x in range(600, 695, 10):
    col = A[0, 340-78:435-78, x]
    ys = np.where(col > 0.5)[0]
    if len(ys) == 0: continue
    # Take bottommost connected run
    s = len(ys) - 1
    while s > 0 and ys[s] - ys[s-1] <= 2: s -= 1
    cy = 340 + float(ys[s:].mean())
    r = track_normal_line(A, x, cy, 0.0, 1.0)
    if r:
        amp, phi, angN, psi, rms, ncl, n = r
        print(f"  x={x:3d} y0={cy:5.1f} | y-slice: A={amp:5.2f} phi={phi:+6.1f} psi={psi:+6.1f} rms={rms:.2f} n={ncl}")

# 3. Check 2D ellipse: optimize (Rx, Ry, phi_offset) on subsampled grid (fast!)
print("\n=== FINE SWEEP (Rx, Ry) WITH 8 FRAMES, 15 deg STEP (2x2 subsample) ===")
T, H, W = A.shape
ys_g, xs_g = np.meshgrid(np.arange(0, H, 2, dtype=np.float32), np.arange(0, W, 2, dtype=np.float32), indexing='ij')
hs, ws = ys_g.shape
for rx, ry in [(8.0,8.0),(8.5,8.0),(9.0,8.0),(9.5,8.0),(10.0,8.0),(9.0,7.5),(9.5,7.5),(10.0,7.5),(10.5,8.0),(10.0,7.0),(9.0,7.0),(11.0,8.0),(9.5,8.5),(10.0,8.5),(10.5,7.5),(11.0,7.0)]:
    bm = np.zeros((hs, ws), dtype=np.float32)
    for psi_deg in range(-180, 180, 15):
        psi = np.radians(psi_deg)
        mn = np.ones((hs, ws), dtype=np.float32)
        for t in range(0, 16, 2):
            th = 2*np.pi*t/16.0
            mn = np.minimum(mn, sample_bilin(A[t], xs_g + rx*np.sin(th+psi), ys_g + ry*np.cos(th+psi)))
        bm = np.maximum(bm, mn)
    print(f"  (Rx={rx:4.1f}, Ry={ry:4.1f}): px>0.5={(bm>0.5).sum():5d}  px>0.7={(bm>0.7).sum():5d}  px>0.85={(bm>0.85).sum():5d}")

# 4. Also check PHASE offset delta between x and y! dx = Rx*sin(th+psi+delta), dy = Ry*cos(th+psi)
print("\n=== CHECK PHASE OFFSET delta BETWEEN X AND Y ===")
for rx, ry in [(8.0, 8.0), (9.0, 8.0), (10.0, 7.5)]:
    for ddeg in [-20, -10, 0, 10, 20]:
        dd = np.radians(ddeg)
        bm = np.zeros((hs, ws), dtype=np.float32)
        for psi_deg in range(-180, 180, 15):
            psi = np.radians(psi_deg)
            mn = np.ones((hs, ws), dtype=np.float32)
            for t in range(0, 16, 2):
                th = 2*np.pi*t/16.0
                mn = np.minimum(mn, sample_bilin(A[t], xs_g + rx*np.sin(th+psi+dd), ys_g + ry*np.cos(th+psi)))
            bm = np.maximum(bm, mn)
        print(f"  ({rx:.1f},{ry:.1f}) d={ddeg:+3d}°: px>0.7={(bm>0.7).sum():5d}  px>0.85={(bm>0.85).sum():5d}")
