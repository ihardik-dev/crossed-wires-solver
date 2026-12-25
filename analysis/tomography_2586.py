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

def check_radius(A):
    """Find best circle radius R at every pixel using psi in 36 bins (10 deg step) and R in [6, 7, 8, 9, 10]."""
    T, H, W = A.shape
    ys_g, xs_g = np.meshgrid(np.arange(H, dtype=np.float32), np.arange(W, dtype=np.float32), indexing='ij')
    for R in [6.0, 7.0, 7.5, 8.0, 8.5, 9.0, 10.0]:
        best_mn = np.zeros((H, W), dtype=np.float32)
        for psi_deg in range(-180, 180, 15):
            psi = np.radians(psi_deg)
            mn = np.ones((H, W), dtype=np.float32)
            for t in range(0, 16, 2): # 8 frames
                th = 2 * np.pi * t / 16.0
                dx = R * np.sin(th + psi)
                dy = R * np.cos(th + psi)
                mn = np.minimum(mn, sample_bilin(A[t], xs_g + dx, ys_g + dy))
            best_mn = np.maximum(best_mn, mn)
        print(f"R={R:4.1f}: px>0.5={(best_mn>0.5).sum():6d}  px>0.7={(best_mn>0.7).sum():6d}  px>0.85={(best_mn>0.85).sum():6d}  sum(mn>0.5)={(best_mn*(best_mn>0.5)).sum():8.1f}")

def build_psi_map(A, R=8.0, step_deg=5, n_frames=8):
    T, H, W = A.shape
    ys_g, xs_g = np.meshgrid(np.arange(H, dtype=np.float32), np.arange(W, dtype=np.float32), indexing='ij')
    best_mn = np.zeros((H, W), dtype=np.float32)
    best_psi = np.zeros((H, W), dtype=np.float32)
    ts = list(range(0, 16, 16 // n_frames))
    for psi_deg in range(-180, 180, step_deg):
        psi = np.radians(psi_deg)
        mn = np.ones((H, W), dtype=np.float32)
        for t in ts:
            th = 2 * np.pi * t / 16.0
            dx = R * np.sin(th + psi)
            dy = R * np.cos(th + psi)
            mn = np.minimum(mn, sample_bilin(A[t], xs_g + dx, ys_g + dy))
        better = mn > best_mn
        best_mn[better] = mn[better]
        best_psi[better] = psi_deg
    return best_mn, best_psi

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
print("=== SWEEP CIRCLE RADIUS R (2586) ===")
check_radius(A)

print("\n=== BUILD HIGH-RES PSI TOMOGRAPHY MAP (R=8.0, 5 deg, 8 frames) ===")
best_mn, best_psi = build_psi_map(A, R=8.0, step_deg=5, n_frames=8)
save_psi_map(best_mn, best_psi, os.path.join(out_dir, 'tomo_psi_R8.png'))
print(f"R=8.0: px>0.5={(best_mn>0.5).sum()}, px>0.7={(best_mn>0.7).sum()}, px>0.85={(best_mn>0.85).sum()}")

# Also check if R varies by testing best_mn across R in [7, 8, 9] with R_best saved!
T, H, W = A.shape
ys_g, xs_g = np.meshgrid(np.arange(H, dtype=np.float32), np.arange(W, dtype=np.float32), indexing='ij')
best_R_mn = np.zeros((H, W), dtype=np.float32)
best_R_psi = np.zeros((H, W), dtype=np.float32)
best_R = np.zeros((H, W), dtype=np.float32)
for R in [7.0, 8.0, 9.0, 10.0]:
    mn, psi = build_psi_map(A, R=R, step_deg=10, n_frames=8)
    b = mn > best_R_mn
    best_R_mn[b] = mn[b]; best_R_psi[b] = psi[b]; best_R[b] = R
print(f"Multi-R [7,8,9,10]: px>0.5={(best_R_mn>0.5).sum()}, px>0.7={(best_R_mn>0.7).sum()}, px>0.85={(best_R_mn>0.85).sum()}")
for R in [7.0, 8.0, 9.0, 10.0]:
    print(f"  R={R}: frac={(best_R[best_R_mn>0.7]==R).mean()*100:.1f}%")
save_psi_map(best_R_mn, best_R_psi, os.path.join(out_dir, 'tomo_psi_multiR.png'))

# Check R vs y (is R(y) constant 8.0 in the middle and ramping near top/bottom?)
print("\n=== BEST R BY ROW BAND (for pixels with min > 0.7) ===")
for y_lo in range(0, 370, 30):
    y_hi = min(370, y_lo + 30)
    m = best_R_mn[y_lo:y_hi] > 0.7
    if m.sum() > 20:
        rs = best_R[y_lo:y_hi][m]
        print(f"  y={78+y_lo:3d}..{78+y_hi:3d}: n={m.sum():5d} meanR={rs.mean():.2f} p50={np.median(rs):.1f} vals={[(r, int((rs==r).sum())) for r in [7,8,9,10]]}")

# Check exact radius R on B11 and B12 at y=150..165 using fine sweep R=7.0..9.0
print("\n=== ALSO CHECK IF MOTION IS EXACT CIRCLE OR ELLIPSE AT B12 (x=639, y=161) ===")
# Track (x, y) around a tiny straight vertical + horizontal pair!
# Better: test Rx != Ry ratio on whole image!
for rx, ry in [(8.0, 8.0), (8.0, 7.0), (7.0, 8.0), (8.0, 6.0), (8.0, 9.0), (9.0, 8.0)]:
    bm = np.zeros((H, W), dtype=np.float32)
    for psi_deg in range(-180, 180, 15):
        psi = np.radians(psi_deg)
        mn = np.ones((H, W), dtype=np.float32)
        for t in range(0, 16, 2):
            th = 2 * np.pi * t / 16.0
            mn = np.minimum(mn, sample_bilin(A[t], xs_g + rx * np.sin(th + psi), ys_g + ry * np.cos(th + psi)))
        bm = np.maximum(bm, mn)
    print(f"  ellipse ({rx:.1f}, {ry:.1f}): px>0.7={(bm>0.7).sum():6d}  px>0.85={(bm>0.85).sum():6d}")
