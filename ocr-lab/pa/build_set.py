"""Degraded variants of the printed Pre-analysis PDFs (md/preanalysis/test-set/doc_<S|M|L|XL>.pdf): python build_set.py"""
import json, os, sys
import cv2, numpy as np, pymupdf

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'md', 'preanalysis', 'test-set')
OUT = os.path.abspath(OUT)
rng = np.random.default_rng(5)

def render(pdf, i, dpi):
    pix = pdf[i].get_pixmap(matrix=pymupdf.Matrix(dpi / 72, dpi / 72), alpha=False)
    return cv2.cvtColor(np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, 3), cv2.COLOR_RGB2BGR)

def tilt(im, deg):
    h, w = im.shape[:2]
    return cv2.warpAffine(im, cv2.getRotationMatrix2D((w / 2, h / 2), deg, 1.0), (w, h), borderValue=(255, 255, 255))

def photo(im, k):
    h, w = im.shape[:2]
    s = np.float32([[0, 0], [w, 0], [w, h], [0, h]]); d = 0.015 + 0.004 * (k % 3)
    t = np.float32([[w * d, h * d * .5], [w * (1 - d * .5), 0], [w * (1 - d), h * (1 - d * .6)], [w * d * .3, h * (1 - d * .2)]])
    im = cv2.warpPerspective(im, cv2.getPerspectiveTransform(s, t), (w, h), borderValue=(205, 205, 205))
    shade = np.tile(np.linspace(0.72, 1.0, w, dtype=np.float32), (h, 1))[:, :, None]
    im = np.clip(im.astype(np.float32) * shade, 0, 255).astype(np.uint8)
    im = cv2.GaussianBlur(im, (3, 3), 0)
    return np.clip(im.astype(np.int16) + rng.normal(0, 7, im.shape), 0, 255).astype(np.uint8)

def noise(im, s=12): return np.clip(im.astype(np.int16) + rng.normal(0, s, im.shape), 0, 255).astype(np.uint8)
def lowc(im): return cv2.GaussianBlur(np.clip(im.astype(np.float32) * 0.6 + 90, 0, 255).astype(np.uint8), (3, 3), 0)
def stretch(im, fx, fy):
    h, w = im.shape[:2]
    r = cv2.resize(im, (int(w * fx), int(h * fy)), interpolation=cv2.INTER_AREA)
    return cv2.resize(r, (w, h), interpolation=cv2.INTER_AREA)  # squeezed back to the page: the text is stretched in one direction

# name -> (dpi, jpeg quality, function(image, page index), sizes it is made for)
V = {
    'scan100': (100, 80, lambda im, k: im, 'SML'),
    'scan150': (150, 80, lambda im, k: im, 'SML'),
    'scan200': (200, 85, lambda im, k: im, 'SMLX'),
    'scan300': (300, 85, lambda im, k: im, 'SM'),
    'tilt_p1_5': (200, 75, lambda im, k: tilt(im, 1.5), 'SMLX'),
    'tilt_m3': (200, 75, lambda im, k: noise(tilt(im, -3.0), 8), 'SMLX'),
    'tilt_p5': (150, 75, lambda im, k: tilt(im, 5.0), 'SML'),
    'tilt_mixed': (200, 75, lambda im, k: tilt(im, [-4, 2, 0, 6, -2][k % 5]), 'SML'),
    'photo': (200, 55, lambda im, k: photo(im, k), 'SMLX'),
    'lowcontrast': (200, 60, lambda im, k: lowc(im), 'SML'),
    'stretched_x': (200, 80, lambda im, k: stretch(im, 1.18, 0.9), 'SML'),
    'rot180': (150, 80, lambda im, k: cv2.rotate(im, cv2.ROTATE_180), 'SM'),
    'rot90': (150, 80, lambda im, k: cv2.rotate(im, cv2.ROTATE_90_CLOCKWISE), 'S'),
}
manifest = []
for size in ['S', 'M', 'L', 'XL']:
    src = os.path.join(OUT, f'doc_{size}.pdf')
    pdf = pymupdf.open(src)
    manifest.append({'file': f'doc_{size}.pdf', 'size': size, 'pages': len(pdf), 'variant': 'digital', 'bytes': os.path.getsize(src)})
    for name, (dpi, q, fn, sizes) in V.items():
        if size[0] not in sizes and not (size == 'XL' and 'X' in sizes):
            continue
        doc = pymupdf.open()
        for i in range(len(pdf)):
            im = fn(render(pdf, i, dpi), i)
            ok, buf = cv2.imencode('.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, q])
            h, w = im.shape[:2]
            pg = doc.new_page(width=w * 72 / dpi, height=h * 72 / dpi); pg.insert_image(pg.rect, stream=buf.tobytes())
        path = os.path.join(OUT, f'{size}_{name}.pdf'); doc.save(path, deflate=True); doc.close()
        manifest.append({'file': f'{size}_{name}.pdf', 'size': size, 'pages': len(pdf), 'variant': name, 'dpi': dpi, 'jpeg': q, 'bytes': os.path.getsize(path)})
        print(size, name, round(os.path.getsize(path) / 1e6, 1), 'MB', flush=True)
    if size in ('S', 'M'):  # single page images (first page) as a photo of the document
        for ext, dpi, params in (('jpg', 150, [cv2.IMWRITE_JPEG_QUALITY, 80]), ('png', 200, [])):
            path = os.path.join(OUT, f'{size}_page1_{dpi}dpi.{ext}'); cv2.imwrite(path, render(pdf, 0, dpi), params)
            manifest.append({'file': os.path.basename(path), 'size': size, 'pages': 1, 'variant': f'image_{ext}', 'dpi': dpi, 'bytes': os.path.getsize(path)})
json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
print('files', len(manifest), 'total MB', round(sum(m['bytes'] for m in manifest) / 1e6, 1))
