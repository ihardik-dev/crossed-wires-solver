import os, numpy as np
from PIL import Image

scratch = r'C:\Users\lucca\.gemini\antigravity\brain\818f9dab-9631-43db-8efb-95c458260ebb\scratch'
out_dir = os.path.join(scratch, 'viz_v10_fail')
ROI_Y0 = 78

def load_rgb_t(sid, x1, x2, y1, y2, out_name):
    folder = os.path.join(scratch, 'verified', sid)
    ch = []
    for k in (0, 4, 8):
        im = np.array(Image.open(os.path.join(folder, f'ms{k*200}.png')).convert('RGB'), dtype=np.float32)
        r, g, b = im[..., 0], im[..., 1], im[..., 2]
        wire = (b > g - 12) & (g > r + 15)
        alpha = np.clip(((g - 32.0) + (b - 48.0)) / 389.0, 0.0, 1.0) * wire
        ch.append(alpha[y1:y2, x1:x2])
    rgb = np.stack(ch, axis=-1)
    Image.fromarray(np.clip(rgb*255, 0, 255).astype(np.uint8)).resize(((x2-x1)*4, (y2-y1)*4), Image.NEAREST).save(os.path.join(out_dir, out_name))
    print('saved', out_name)

load_rgb_t('ef837a09fdb728cd', 480, 595, 210, 320, 'zoom_ef83_538_264.png')
load_rgb_t('f7b5e219f63b92cb', 200, 325, 145, 265, 'zoom_f7b5_263_204.png')
load_rgb_t('f7b5e219f63b92cb', 245, 365, 275, 385, 'zoom_f7b5_301_329.png')
load_rgb_t('f7b5e219f63b92cb', 395, 510, 315, 420, 'zoom_f7b5_449_363.png')
