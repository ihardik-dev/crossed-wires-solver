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

def save_psi_map(best_mn, best_psi, path):
    H, W = best_mn.shape
    hue = ((best_psi + 180.0) % 360.0) / 360.0
    val = np.clip(best_mn * 1.1, 0, 1)
    hi = np.floor(hue * 6).astype(np.int32) % 6
    f = hue * 6 - np.floor(hue * 6)
    q = val * (1 - f); tt = val * f
    rgb = np.zeros((H, W, 3), dtype=np.float32)
    for i, (rc, gc, bc) in enumerate([(val,tt,0),(q,val,0),(0,val,tt),(0,q,val),(tt,0,val),(val,0,q)]):
        m = (hi == i)
        rgb[m, 0] = rc[m] if isinstance(rc, np.ndarray) else rc
        rgb[m, 1] = gc[m] if isinstance(gc, np.ndarray) else gc
        rgb[m, 2] = bc[m] if isinstance(bc, np.ndarray) else bc
    Image.fromarray((rgb * 255).astype(np.uint8)).save(path)

A = load_cube(os.path.join(scratch, 'verified', '2586cbb300eeb1f7'))
T, H, W = A.shape

# 1. Save RGB time-overlay crop of B1 (x=0..180, y=80..200) and P12 (x=540..720, y=320..448)
# R=ms0, G=ms800, B=ms1600
for name, x1, x2, y1, y2 in [('crop_B1', 0, 180, 80, 200), ('crop_P12', 540, 720, 320, 448), ('crop_B11_cluster', 460, 680, 90, 260)]:
    rgb = np.stack([A[0, y1-78:y2-78, x1:x2], A[4, y1-78:y2-78, x1:x2], A[8, y1-78:y2-78, x1:x2]], axis=-1)
    rgb = np.clip(rgb * 255, 0, 255).astype(np.uint8)
    Image.fromarray(rgb).resize(((x2-x1)*3, (y2-y1)*3), Image.NEAREST).save(os.path.join(out_dir, f'{name}.png'))

# 2. Measure EXACT ellipse (Rx, Ry) + phase at B1 (x=0..180, y=80..180) and P12 (x=560..720, y=340..440)
# Wait: also build (Rx=9.5, Ry=7.5) tomography over FULL 2586 and check how much cleaner it is!
ys_g, xs_g = np.meshgrid(np.arange(H, dtype=np.float32), np.arange(W, dtype=np.float32), indexing='ij')
best_mn = np.zeros((H, W), dtype=np.float32)
best_psi = np.zeros((H, W), dtype=np.float32)
for psi_deg in range(-180, 180, 5):
    psi = np.radians(psi_deg)
    mn = np.ones((H, W), dtype=np.float32)
    for t in range(0, 16, 2):
        th = 2 * np.pi * t / 16.0
        mn = np.minimum(mn, sample_bilin(A[t], xs_g + 9.5*np.sin(th+psi), ys_g + 7.5*np.cos(th+psi)))
    b = mn > best_mn
    best_mn[b] = mn[b]; best_psi[b] = psi_deg
save_psi_map(best_mn, best_psi, os.path.join(out_dir, 'tomo_psi_95_75.png'))
print(f"2586 (9.5, 7.5) 5deg: px>0.5={(best_mn>0.5).sum()}  px>0.7={(best_mn>0.7).sum()}  px>0.85={(best_mn>0.85).sum()}")

# 3. Also test SMALLER ellipse (3, 3) and (5, 5) and BIGGER (11, 9) at B1 (x=0..140, y=100..170) to see what fills the gap!
sub = A[:, 100-78:170-78, :140]
ys_s, xs_s = np.meshgrid(np.arange(70, dtype=np.float32), np.arange(140, dtype=np.float32), indexing='ij')
# Build RGB composite showing where B1 REALLY moves at x=30..100, y=110..160
# Test (Rx, Ry) grid with Rx in [0, 3, 6, 9, 10, 12], Ry in [0, 3, 6, 7.5, 9]
b1_mn = np.zeros((70, 140), dtype=np.float32)
b1_rx = np.zeros((70, 140), dtype=np.float32)
b1_ry = np.zeros((70, 140), dtype=np.float32)
b1_psi = np.zeros((70, 140), dtype=np.float32)
for rx, ry in [(3,3),(5,5),(8,8),(9.5,7.5),(10,4),(10,2),(4,8),(12,6),(9.5,3),(6,3)]:
    bm = np.zeros((70, 140), dtype=np.float32)
    bp = np.zeros((70, 140), dtype=np.float32)
    for pd in range(-180, 180, 10):
        psi = np.radians(pd)
        mn = np.ones((70, 140), dtype=np.float32)
        for t in range(0, 16, 2):
            th = 2*np.pi*t/16.0
            mn = np.minimum(mn, sample_bilin(sub[t], xs_s + rx*np.sin(th+psi), ys_s + ry*np.cos(th+psi)))
        b = mn > bm
        bm[b] = mn[b]; bp[b] = pd
    print(f"  B1 ({rx:4.1f}, {ry:4.1f}): px>0.7={(bm>0.7).sum():4d}")
    b = bm > b1_mn
    b1_mn[b] = bm[b]; b1_rx[b] = rx; b1_ry[b] = ry; b1_psi[b] = bp[b]

# Print mean (rx, ry, psi) for pixels on B1 arc (x=35..75, y=120..158 -> local y=20..58)
print("=== B1 GAP PIXELS (x=35..80, y=120..160) BEST (Rx, Ry, psi) ===")
for y in range(118, 162, 4):
    yl = y - 100
    xs = np.where(b1_mn[yl, 25:90] > 0.7)[0] + 25
    if len(xs) > 0:
        row = [(int(x), float(b1_rx[yl,x]), float(b1_ry[yl,x]), int(b1_psi[yl,x])) for x in xs[::max(1, len(xs)//4)]]
        print(f"  y={y}: {row}")

# 4. WAIT: Test FIXED (9.5, 7.5) vs (8, 8) on ALL 5 verified samples (just 2x2 subsample for speed)!
print("\n=== CHECK (Rx, Ry) CONSISTENCY ACROSS 5 VERIFIED SAMPLES (2x2 subsample, 15 deg, 8 frames) ===")
for sid in ['2586cbb300eeb1f7', 'a67251ce3a0af6a2', '82c9d352a2a19ca7', '7c79bf9ff49a17b1', '1e5b9defdc697f47']:
    Ak = load_cube(os.path.join(scratch, 'verified', sid))
    yss, xss = np.meshgrid(np.arange(0, H, 2, dtype=np.float32), np.arange(0, W, 2, dtype=np.float32), indexing='ij')
    res = []
    for rx, ry in [(8.0, 8.0), (9.5, 7.5), (10.0, 7.5), (9.0, 8.0)]:
        bm = np.zeros(yss.shape, dtype=np.float32)
        for pd in range(-180, 180, 15):
            psi = np.radians(pd)
            mn = np.ones(yss.shape, dtype=np.float32)
            for t in range(0, 16, 2):
                th = 2*np.pi*t/16.0
                mn = np.minimum(mn, sample_bilin(Ak[t], xss + rx*np.sin(th+psi), yss + ry*np.cos(th+psi)))
            bm = np.maximum(bm, mn)
        res.append(f"({rx},{ry}):{(bm>0.7).sum()}")
    print(f"  {sid[:6]}: " + "  ".join(res))
