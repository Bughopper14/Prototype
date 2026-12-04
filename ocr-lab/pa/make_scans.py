"""Scan / photo variants of a digital PDF (the text layer is the truth): python make_scans.py in.pdf outdir"""
import sys, os, cv2, numpy as np, pymupdf
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
pdf = pymupdf.open(src)
rng = np.random.default_rng(7)

def render(i, dpi):
    pix = pdf[i].get_pixmap(matrix=pymupdf.Matrix(dpi/72, dpi/72), alpha=False)
    return cv2.cvtColor(np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, 3), cv2.COLOR_RGB2BGR)

def tilt(im, deg):
    h, w = im.shape[:2]; m = cv2.getRotationMatrix2D((w/2, h/2), deg, 1.0)
    return cv2.warpAffine(im, m, (w, h), borderValue=(255, 255, 255))

def photo(im):
    h, w = im.shape[:2]
    src_pts = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    d = 0.02
    dst = np.float32([[w*d, h*d*0.5], [w*(1-d*0.5), 0], [w*(1-d), h*(1-d*0.6)], [w*d*0.3, h*(1-d*0.2)]])
    im = cv2.warpPerspective(im, cv2.getPerspectiveTransform(src_pts, dst), (w, h), borderValue=(200, 200, 200))
    shade = np.tile(np.linspace(0.78, 1.0, w, dtype=np.float32), (h, 1))[:, :, None]
    im = np.clip(im.astype(np.float32) * shade, 0, 255).astype(np.uint8)
    return cv2.GaussianBlur(im, (3, 3), 0)

def noise(im, s=12):
    return np.clip(im.astype(np.int16) + rng.normal(0, s, im.shape), 0, 255).astype(np.uint8)

def lowcontrast(im):
    return np.clip(im.astype(np.float32) * 0.6 + 90, 0, 255).astype(np.uint8)

VARIANTS = {
    'scan200': lambda im: im,
    'tilt2': lambda im: tilt(im, 2.0),
    'tilt_neg3_noise': lambda im: noise(tilt(im, -3.0)),
    'photo': photo,
    'lowcontrast_blur': lambda im: cv2.GaussianBlur(lowcontrast(im), (3, 3), 0),
}
for name, fn in VARIANTS.items():
    pages = []
    for i in range(len(pdf)):
        im = fn(render(i, 200))
        ok, buf = cv2.imencode('.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, 55 if name != 'scan200' else 85])
        pages.append(buf.tobytes())
    doc = pymupdf.open()
    for b in pages:
        pg = doc.new_page(width=595.2, height=841.68); pg.insert_image(pg.rect, stream=b)
    doc.save(os.path.join(out, f'{name}.pdf')); doc.close()
    print('made', name)
