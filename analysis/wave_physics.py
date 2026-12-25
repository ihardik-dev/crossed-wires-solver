import os, numpy as np
from PIL import Image
import colorsys

base = r'C:\Users\lucca\.gemini\antigravity\brain\818f9dab-9631-43db-8efb-95c458260ebb\scratch\verified\2586cbb300eeb1f7'
out_dir = r'C:\Users\lucca\.gemini\antigravity\brain\818f9dab-9631-43db-8efb-95c458260ebb\scratch\viz_2586'
os.makedirs(out_dir, exist_ok=True)

frames = []
for k in range(16):
    im = np.array(Image.open(os.path.join(base, f'ms{k*200}.png')).convert('RGB'), dtype=np.float32)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    wire = (b > g - 12) & (g > r + 15)
    alpha = np.clip(((g - 32.0) + (b - 48.0)) / 389.0, 0.0, 1.0) * wire
    frames.append(alpha[78:448, :]) # RH=370, W=720

A = np.stack(frames, axis=0) # (16, 370, 720)
T, H, W = A.shape

# Exact temporal 1st harmonic of alpha
t = np.arange(T, dtype=np.float32)
cos1 = np.cos(2 * np.pi * t / T)[:, None, None]
sin1 = np.sin(2 * np.pi * t / T)[:, None, None]
re1 = (A * cos1).mean(axis=0)
im1 = (A * sin1).mean(axis=0)
amp1 = np.hypot(re1, im1)
phi1 = np.arctan2(im1, re1) # [-pi, pi]
maxA = A.max(axis=0)
minA = A.min(axis=0)
meanA = A.mean(axis=0)

# Create HSV phase map: Hue = phase of oscillation, Sat = 1, Val = scaled maxA*(1 - minA*0.5)
# Wait: for a pixel strictly on one side of a moving wire, alpha peaks when wire moves to that side!
# For the centerline, alpha peaks TWICE per period (so 2nd harmonic is strong!).
re2 = (A * np.cos(4 * np.pi * t / T)[:, None, None]).mean(axis=0)
im2 = (A * np.sin(4 * np.pi * t / T)[:, None, None]).mean(axis=0)
amp2 = np.hypot(re2, im2)

# Save 1st-harmonic phase map (brighter where wire sweeps once per period!)
hue = (phi1 + np.pi) / (2 * np.pi)
val = np.clip(amp1 * 3.0, 0, 1)
# vectorized HSV->RGB
hi = np.floor(hue * 6).astype(np.int32) % 6
f = hue * 6 - np.floor(hue * 6)
q = val * (1 - f)
tt = val * f
rgb = np.zeros((H, W, 3), dtype=np.float32)
for i, (rc, gc, bc) in enumerate([(val,tt,0),(q,val,0),(0,val,tt),(0,q,val),(tt,0,val),(val,0,q)]):
    m = (hi == i)
    rgb[m, 0] = rc[m] if isinstance(rc, np.ndarray) else rc
    rgb[m, 1] = gc[m] if isinstance(gc, np.ndarray) else gc
    rgb[m, 2] = bc[m] if isinstance(bc, np.ndarray) else bc
# Overlay ms0 skeleton/wire dimly in white where maxA>0.5 & amp1 low
Image.fromarray((rgb * 255).astype(np.uint8)).save(os.path.join(out_dir, 'phase1_rainbow.png'))

# Print top 12 & bottom 12 horizontal slices (y=100, y=428) peak time / phase of x-centroid!
print('=== TOP ANCHORS (y=98) x(t) ===')
for i in range(12):
    cx0 = 29.5 + 60 * i
    xs = np.arange(max(0, int(cx0-22)), min(W, int(cx0+23)))
    w = A[:, 98-78, xs]
    xc = (w * xs[None, :]).sum(axis=1) / np.maximum(w.sum(axis=1), 1e-6)
    xc0 = xc - xc.mean()
    # Fit a*sin(wt) + b*cos(wt)
    s_ = (xc0 * np.sin(2*np.pi*t/T)).mean() * 2
    c_ = (xc0 * np.cos(2*np.pi*t/T)).mean() * 2
    amp = np.hypot(s_, c_)
    ph = np.degrees(np.arctan2(c_, s_)) # xc0 ~ amp * sin(wt + ph)
    pred = amp * np.sin(2*np.pi*t/T + np.radians(ph))
    rmse = np.sqrt(((xc0 - pred)**2).mean())
    print(f'B{i+1:2d}: x0={xc.mean():6.2f} A={amp:5.2f} phi={ph:7.2f} rmse={rmse:.3f}')

print('=== BOTTOM ANCHORS (y=428) x(t) ===')
for i in range(12):
    cx0 = 29.5 + 60 * i
    xs = np.arange(max(0, int(cx0-22)), min(W, int(cx0+23)))
    w = A[:, 428-78, xs]
    xc = (w * xs[None, :]).sum(axis=1) / np.maximum(w.sum(axis=1), 1e-6)
    xc0 = xc - xc.mean()
    s_ = (xc0 * np.sin(2*np.pi*t/T)).mean() * 2
    c_ = (xc0 * np.cos(2*np.pi*t/T)).mean() * 2
    amp = np.hypot(s_, c_)
    ph = np.degrees(np.arctan2(c_, s_))
    pred = amp * np.sin(2*np.pi*t/T + np.radians(ph))
    rmse = np.sqrt(((xc0 - pred)**2).mean())
    print(f'P{i+1:2d}: x0={xc.mean():6.2f} A={amp:5.2f} phi={ph:7.2f} rmse={rmse:.3f}')

# Also measure motion near top-right cluster (x=470..680, y=90..260) by saving a zoomed phase+ms0 overlay
crop = np.zeros((180, 220, 3), dtype=np.uint8)
sub_p = (rgb[90-78:270-78, 460:680] * 255).astype(np.uint8)
sub_a = (A[0, 90-78:270-78, 460:680] > 0.5)
crop = sub_p.copy()
crop[sub_a] = (crop[sub_a] * 0.4 + np.array([255, 255, 255]) * 0.6).astype(np.uint8)
Image.fromarray(crop).resize((660, 540), Image.NEAREST).save(os.path.join(out_dir, 'zoom_topright_phase.png'))
print('Saved phase1_rainbow.png and zoom_topright_phase.png')

# Check temporal frequency spectrum of x(t) along a clean wire near top-right (B11, B12, B10)
print('=== HARMONIC POWER (B11 y=100, 108, 116) ===')
for y in [88, 96, 104, 112, 120]:
    xs = np.arange(590, 660)
    w = A[:, y-78, xs]
    xc = (w * xs[None, :]).sum(axis=1) / np.maximum(w.sum(axis=1), 1e-6)
    F = np.abs(np.fft.rfft(xc - xc.mean())) / (T/2)
    print(f'y={y}: x0={xc.mean():6.2f} h1={F[1]:.3f} h2={F[2]:.3f} h3={F[3]:.3f} h4={F[4]:.3f}')
