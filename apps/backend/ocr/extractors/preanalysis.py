"""
Reader of the signed Pre-analysis document (doc type "preanalysis"). Runs locally only.

The printed Pre-analysis has no fixed layout (free text of any length, lists of any length, a chart picture, any number of pages), so there is no
template with boxes. The reader returns ONE clean stream of words in reading order and leaves the comparison to the backend:

  1. every page becomes visual cells (digital PDF: the text layer; scan / photo / image: RapidOCR, deskewed and upright),
  2. the running header/footer of each page, the printed labels (the left column of every row), the table headers and the section titles are
     removed from the stream (the section titles are kept as markers),
  3. what is left (the VALUES) is read page after page, top to bottom, left to right; the sign-off block column by column,
  4. pictures (the group chart) are cut out; the words inside a picture are read separately (`images[i].tokens`) and never enter the stream.

Output: {pages, tokens:[{t,n,c,p,b,l}], sections:[{id,title,start}], images:[...], labels:[...], quality}. `b` = [x1,y1,x2,y2] of the page in 0..1,
`l` = visual line number, `c` = confidence 0..1, `n` = the word normalised for alignment (lower case letters and digits only).
"""
from __future__ import annotations

import json
import math
import re
import sys
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from limits import DocumentTooLarge, check_pixels

MAX_BYTES = 20 * 1024 * 1024
MAX_PAGES = 30

# ---------------------------------------------------------------------------------------------------------------------------------------
# What the document prints but that is not a value: labels, table headers, fixed words, section titles.

SECTION_TITLES = {
    "1": ["GENERAL INFORMATION"],
    "2": ["PROJECT INFORMATION"],
    "3": ["CUSTOMER & GROUP BACKGROUND", "CUSTOMER AND GROUP BACKGROUND"],
    "4": ["EQUIPMENT POSSIBILITY OF SUCCESS"],
    "5": ["UNIT DELIVERY STATUS & QA CHECK"],
    "6": ["CROSS-CHECK WITH DEALER / LMI (quick)", "CROSS-CHECK WITH DEALER / LMI"],
    "7": ["PRELIMINARY ASSESSMENT", "EXPERT JUDGEMENT CONCLUSION"],
}

LABELS = [
    # 1
    "Customer / Project", "Tax ID (NPWP)", "Tax ID", "FAP No", "Lead Source", "Customer Area", "Dealer PIC", "LMI PIC", "LFI PIC",
    "Customer PIC", "Pre-Analysis Date", "Equity", "Paid up Capital", "Source of Repayment",
    # 2
    "Project Name", "Project Name & Location", "Project Location", "Project Address", "Existing Project", "History Project", "New Project",
    "Role of Customer", "Other Contractor work in the same bowheer", "Project Owner", "Main Business of Project Owner", "Bowheer Information",
    "Project Status", "Investment Plan", "Financing Scheme Requested", "Role of Customer / Other Contractor work in the same bowheer",
    # 3
    "UBO (Ultimate Beneficiary Owner)", "UBO (Ultimate Beneficial Owner)", "Date of Birth", "Company Background",
    "UBO Information (Group Shareholding Structure & Legal Profile)", "Group Shareholding Structure Chart:", "Company Milestones", "Existing Finco Backup",
    # 4
    "Equipment-to-Job Fit", "Utilization vs Project Duration", "Current Unit Composition", "Prior LiuGong Experience", "Have Service Agreement / FMC",
    # 5
    "Delivery Status", "Delivery Date", "QA Comment - iLink/GPS Performance Check", "QA Conclusion",
    # 6
    "Dealer Check", "TOP from Dealer to Customer", "TOP from LMI to Dealer", "LMI Internal AR Check", "SLIK/Bureau Highlight",
    # 7
    "Good Project?", "Good Customer?", "Brief Note:", "RECOMMENDATION:", "Suggestion:", "Competition Information",
]

# The document title block: dropped as a whole (the number after "No. :" is a value)
# only these may be dropped when they stand alone at the left edge of a cell; a long label must match as a whole
WORD = re.compile(r"\S+")


def norm(text: str) -> str:
    """Lower case letters and digits only (any script): how words are compared."""
    return "".join(ch for ch in text.lower() if ch.isalnum())


TITLE_N = [norm(x) for x in ("PRE-ANALYSIS - EXPERT JUDGEMENT", "Quick Screening, Interview Base")]


def ratio(a: str, b: str) -> float:
    return SequenceMatcher(None, a, b, autojunk=False).ratio() if a and b else 0.0


LABEL_N = sorted({norm(x) for x in LABELS if norm(x)}, key=len, reverse=True)
LABEL_WORDS = {norm(x): [norm(w) for w in x.split() if norm(w)] for x in LABELS}
SECTION_N = {k: [norm(t) for t in v] for k, v in SECTION_TITLES.items()}


# ---------------------------------------------------------------------------------------------------------------------------------------
# Pages -> cells

class Cell:
    __slots__ = ("text", "x1", "y1", "x2", "y2", "conf", "page", "line", "words", "drop", "role", "region")

    def __init__(self, text, x1, y1, x2, y2, conf, page):
        self.text, self.x1, self.y1, self.x2, self.y2, self.conf, self.page = text, x1, y1, x2, y2, conf, page
        self.line = -1
        self.words: List[Tuple[str, float, float]] = []  # (word, x1, x2) when known (digital text layer)
        self.drop = ""  # why it is not in the stream: header, footer, label, title, image
        self.role = ""
        self.region = None  # the bordered table cell the text sits in: (left, right, top, bottom) in 0..1, None outside a table

    @property
    def yc(self):
        return (self.y1 + self.y2) / 2

    @property
    def h(self):
        return max(1e-6, self.y2 - self.y1)


def digital_pages(pdf) -> Optional[List[Dict[str, Any]]]:
    """The text layer of a digital PDF as cells (words of a line merged when the gap is small), plus the picture boxes of every page."""
    pages = []
    total = 0
    for index, page in enumerate(pdf):
        w, h = page.rect.width, page.rect.height
        words = page.get_text("words")
        total += len(words)
        groups: Dict[Tuple[int, int], List[tuple]] = {}
        for x0, y0, x1, y1, word, block, line, _ in words:
            groups.setdefault((block, line), []).append((x0, y0, x1, y1, word))
        cells: List[Cell] = []
        for items in groups.values():
            items.sort(key=lambda i: i[0])
            run: List[tuple] = []
            for it in items:
                size = max(1.0, it[3] - it[1])
                if run and it[0] - run[-1][2] > size * 1.1:
                    cells.append(_cell_from_words(run, w, h, index + 1))
                    run = []
                run.append(it)
            if run:
                cells.append(_cell_from_words(run, w, h, index + 1))
        images = []
        for info in page.get_image_info():
            x0, y0, x1, y1 = info["bbox"]
            if (x1 - x0) * (y1 - y0) > 0.004 * w * h and (x1 - x0) > 0.12 * w:  # a picture, not an icon or a tick
                images.append([x0 / w, y0 / h, x1 / w, y1 / h])
        pages.append({"cells": cells, "images": images, "page": index + 1, "size": (w, h), "rules": rules_from_drawings(page, w, h)})
    return pages if total >= 40 else None


def rules_from_drawings(page, w: float, h: float):
    """The borders of the table cells: thin black rectangles. Returns (horizontal [(y, x1, x2)], vertical [(x, y1, y2)]) in 0..1."""
    hor, ver = [], []
    for d in page.get_drawings():
        fill = d.get("fill")
        if not fill or sum(fill) > 0.9:
            continue
        r = d["rect"]
        bw, bh = r.width, r.height
        if min(bw, bh) <= 1.6 and max(bw, bh) >= 6:
            if bh <= bw:
                hor.append(((r.y0 + r.y1) / 2 / h, r.x0 / w, r.x1 / w))
            else:
                ver.append(((r.x0 + r.x1) / 2 / w, r.y0 / h, r.y1 / h))
    return hor, ver


def rules_from_image(image: np.ndarray):
    """The same borders found in the picture of a page (scan or photo): long thin dark lines. In 0..1."""
    import cv2

    h, w = image.shape[:2]
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if image.ndim == 3 else image
    bw = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 31, 12)
    hor_img = cv2.morphologyEx(bw, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (max(30, int(w * 0.05)), 1)))
    ver_img = cv2.morphologyEx(bw, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, max(40, int(h * 0.035)))))
    hor, ver = [], []
    count, _, stats, _ = cv2.connectedComponentsWithStats(hor_img)
    for i in range(1, count):
        x, y, cw, ch, _ = stats[i]
        if ch <= max(6, h * 0.004):
            hor.append(((y + ch / 2) / h, x / w, (x + cw) / w))
    count, _, stats, _ = cv2.connectedComponentsWithStats(ver_img)
    for i in range(1, count):
        x, y, cw, ch, _ = stats[i]
        if cw <= max(6, w * 0.004):
            ver.append(((x + cw / 2) / w, y / h, (y + ch) / h))
    return hor, ver


def assign_regions(p: Dict[str, Any]) -> None:
    """Every text cell gets the bordered table cell around it (nearest border left, right, above and below that covers it), or None."""
    hor, ver = p.get("rules", ([], []))
    eps = 0.003
    for c in p["cells"]:
        cx, cy = (c.x1 + c.x2) / 2, c.yc
        left = max((x for x, y1, y2 in ver if x < cx - 0.0005 and y1 - eps <= cy <= y2 + eps), default=None)
        right = min((x for x, y1, y2 in ver if x > cx + 0.0005 and y1 - eps <= cy <= y2 + eps), default=None)
        top = max((y for y, x1, x2 in hor if y < cy - 0.0005 and x1 - eps <= cx <= x2 + eps), default=None)
        bottom = min((y for y, x1, x2 in hor if y > cy + 0.0005 and x1 - eps <= cx <= x2 + eps), default=None)
        c.region = (round(left, 3), round(right, 3), round(top, 3), round(bottom, 3)) if None not in (left, right, top, bottom) else None


def _cell_from_words(run, w, h, page) -> Cell:
    x0, y0 = min(r[0] for r in run), min(r[1] for r in run)
    x1, y1 = max(r[2] for r in run), max(r[3] for r in run)
    cell = Cell(" ".join(r[4] for r in run), x0 / w, y0 / h, x1 / w, y1 / h, 1.0, page)
    cell.words = [(r[4], r[0] / w, r[2] / w) for r in run]
    return cell


def _respace(strip: np.ndarray, boxes: List[Dict[str, Any]]) -> None:
    """The recognizer often returns a dense line without its spaces. The visible gaps between the words are found in the picture of the line and
    every word is read on its own (one batch per line); the new text is only taken when it has the same letters (nothing lost or changed)."""
    import cv2

    from app.services.ocr_engine import OCREngine

    gray = cv2.cvtColor(strip, cv2.COLOR_BGR2GRAY) if strip.ndim == 3 else strip
    engine = OCREngine.get_engine()
    recognizer = getattr(engine, "text_rec", None) or getattr(engine, "text_recognizer", None)
    if recognizer is None:
        return
    squash = lambda t: norm(t)
    H, W = gray.shape[:2]
    for box in boxes:
        text = str(box.get("text") or "")
        if len(text) < 9 or re.fullmatch(r"[\d/\-:.,\s]+", text):
            continue
        x1, y1, x2, y2 = max(0, int(box["x_min"]) - 2), max(0, int(box["y_min"]) - 2), min(W, int(box["x_max"]) + 2), min(H, int(box["y_max"]) + 2)
        roi = gray[y1:y2, x1:x2]
        if roi.shape[0] < 8 or roi.shape[1] < 24:
            continue
        up = 3 if roi.shape[0] < 30 else 2 if roi.shape[0] < 60 else 1
        work = cv2.resize(roi, (roi.shape[1] * up, roi.shape[0] * up), interpolation=cv2.INTER_CUBIC) if up > 1 else roi
        _, bw = cv2.threshold(work, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
        rows = np.where((bw > 0).sum(axis=1) >= 2)[0]
        if len(rows) < 4:
            continue
        glyph = max(8, int(rows[-1] - rows[0] + 1))
        cols = (bw[rows[0]:rows[-1] + 1] > 0).sum(axis=0)
        gap = max(2, int(glyph * 0.19))
        spans, start, zeros = [], None, 0
        for i, n in enumerate(cols):
            if n >= 1:
                start = i if start is None else start
                zeros = 0
            elif start is not None:
                zeros += 1
                if zeros >= gap:
                    spans.append((start, i - zeros + 1))
                    start, zeros = None, 0
        if start is not None:
            spans.append((start, len(cols) - zeros))
        spans = [(a, b) for a, b in spans if b - a >= 3]
        if len(spans) - 1 <= text.count(" "):  # nothing missing
            continue
        crops = []
        for a, b in spans:
            c = work[:, max(0, a - 4):min(work.shape[1], b + 4)]
            crops.append(cv2.cvtColor(cv2.copyMakeBorder(c, 12, 12, 16, 16, cv2.BORDER_CONSTANT, value=255), cv2.COLOR_GRAY2BGR))
        try:
            result, _ = recognizer(crops)
        except Exception:
            continue
        if not result or len(result) != len(crops):
            continue
        words = [str(r[0]).strip() for r in result]
        if sum(1 for w in words if len(norm(w)) <= 1 and not w.isdigit()) > 0.2 * len(words):  # a split inside words: not a word gap
            continue
        new = " ".join(w for w in words if w)
        if len(words) >= 2 and SequenceMatcher(None, squash(new), squash(text)).ratio() >= 0.93:
            box["text"] = new
            box["confidence"] = round(min(float(box.get("confidence") or 0.0), float(np.mean([float(r[1]) for r in result]))), 4)


STRIP_HEIGHT = 900   # pixels: a strip keeps the engine at full resolution (a whole dense page would be scaled down to about 2000 px)
STRIP_OVERLAP = 140


def _ocr_cells(image: np.ndarray, page: int) -> List[Cell]:
    """OCR of a page image in overlapping horizontal strips (small print stays readable). A line that is cut by a strip edge is taken from
    the strip that holds its centre."""
    from app.services.ocr_engine import OCREngine

    height, width = image.shape[:2]
    cells: List[Cell] = []
    if height <= STRIP_HEIGHT * 1.25:
        strips = [(0, height)]
    else:
        strips, y = [], 0
        while y < height:
            end = min(height, y + STRIP_HEIGHT)
            strips.append((y, end))
            if end >= height:
                break
            y = end - STRIP_OVERLAP
    for index, (y0, y1) in enumerate(strips):
        keep_from = y0 + (STRIP_OVERLAP // 2 if index else 0)
        keep_to = y1 - (STRIP_OVERLAP // 2 if index < len(strips) - 1 else 0)
        found = OCREngine.process_image(image[y0:y1], use_cls=False)
        _respace(image[y0:y1], found)
        for box in found:
            text = str(box.get("text") or "").strip()
            if not text:
                continue
            ycenter = y0 + (box["y_min"] + box["y_max"]) / 2
            if not (keep_from <= ycenter < keep_to or (index == 0 and ycenter < keep_to) or (index == len(strips) - 1 and ycenter >= keep_from)):
                continue
            cell = Cell(text, box["x_min"] / width, (y0 + box["y_min"]) / height, box["x_max"] / width, (y0 + box["y_max"]) / height,
                        float(box.get("confidence") or 0.0), page)
            if box.get("box"):
                cell.role = json.dumps([[float(q[0]) / width, (y0 + float(q[1])) / height] for q in box["box"]])
            cells.append(cell)
    return cells


def _skew_degrees(cells: List[Cell], width: int, height: int) -> float:
    angles = []
    for c in cells:
        if not c.role or len(c.text) < 12:
            continue
        pts = json.loads(c.role)
        if len(pts) < 2:
            continue
        (xa, ya), (xb, yb) = pts[0], pts[1]
        dx, dy = (xb - xa) * width, (yb - ya) * height
        if dx > 60:
            angles.append(math.degrees(math.atan2(dy, dx)))
    return float(np.median(angles)) if len(angles) >= 8 else 0.0


def _rotate(image: np.ndarray, degrees: float) -> np.ndarray:
    import cv2

    h, w = image.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), degrees, 1.0)
    return cv2.warpAffine(image, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def _picture_boxes(image: np.ndarray, cells: List[Cell]) -> List[List[float]]:
    """Pictures of a scanned page: large areas with ink where no text line sits (the group chart). Boxes in 0..1."""
    import cv2

    h, w = image.shape[:2]
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if image.ndim == 3 else image
    ink = (gray < 200).astype(np.uint8)
    for c in cells:  # text lines are not pictures
        ink[max(0, int(c.y1 * h) - 2):int(c.y2 * h) + 2, max(0, int(c.x1 * w) - 2):int(c.x2 * w) + 2] = 0
    ink = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    count, _, stats, _ = cv2.connectedComponentsWithStats(ink)
    boxes = []
    for i in range(1, count):
        x, y, bw, bh, area = stats[i]
        if bw > 0.2 * w and bh > 0.06 * h and area > 0.02 * w * h:
            boxes.append([x / w, y / h, (x + bw) / w, (y + bh) / h])
    return boxes


def _read_score(image: np.ndarray):
    """How well a page reads in this orientation, on a small copy: sum of confidence times the length of each text line, and the share of
    horizontal boxes. Text upside down or sideways is found as lines but reads as garbage with a low confidence."""
    import cv2
    from app.services.ocr_engine import OCREngine

    h, w = image.shape[:2]
    scale = 1100.0 / max(h, w)
    small = cv2.resize(image, (0, 0), fx=scale, fy=scale, interpolation=cv2.INTER_AREA) if scale < 1 else image
    boxes = OCREngine.process_image(small, use_cls=False)
    score = sum(float(b.get("confidence") or 0) ** 2 * min(len(str(b.get("text") or "")), 30) for b in boxes)
    horiz = sum(1 for b in boxes if (b["x_max"] - b["x_min"]) > (b["y_max"] - b["y_min"]) * 1.3)
    return score, (horiz / len(boxes) if boxes else 0.0)


def document_turn(images: List[np.ndarray]) -> int:
    """The turn (0, 90, 180, 270) that puts the whole document upright: the scores of up to four pages are added, so a page with little text cannot
    decide alone. Upside down is not told by box shapes, only by reading."""
    import cv2

    codes = {90: cv2.ROTATE_90_CLOCKWISE, 180: cv2.ROTATE_180, 270: cv2.ROTATE_90_COUNTERCLOCKWISE}
    pick = images if len(images) <= 4 else [images[round(i * (len(images) - 1) / 3)] for i in range(4)]
    # the engine also reads sideways lines, so the reading score alone is close: it is weighted by the share of horizontal text boxes
    def adjusted(image: np.ndarray) -> float:
        score, share = _read_score(image)
        return score * (0.15 + 0.85 * share)

    totals = {0: 0.0}
    horizontal = []
    for image in pick:
        score, share = _read_score(image)
        totals[0] += score * (0.15 + 0.85 * share)
        horizontal.append(share)
    family = [180] if sum(horizontal) / len(horizontal) >= 0.7 else [90, 270, 180]
    for deg in family:
        totals[deg] = sum(adjusted(cv2.rotate(image, codes[deg])) for image in pick)
    best = max(totals, key=lambda d: totals[d])
    return best if totals[best] > totals[0] * 1.15 else 0


def turn_image(image: np.ndarray, deg: int) -> np.ndarray:
    import cv2

    return {0: image, 90: cv2.rotate(image, cv2.ROTATE_90_CLOCKWISE), 180: cv2.rotate(image, cv2.ROTATE_180), 270: cv2.rotate(image, cv2.ROTATE_90_COUNTERCLOCKWISE)}[deg]


def _render_page(pdf, index: int, dpi: int) -> np.ndarray:
    """One PDF page as a BGR image. The pixel limit is checked on the page's own size at the render zoom, before it is rendered."""
    import cv2
    import pymupdf

    page = pdf[index]
    zoom = dpi / 72.0
    check_pixels(page.rect.width, page.rect.height, zoom)
    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)
    image = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    del rgb, pix
    return image


def _keep_image(image: np.ndarray) -> bytes:
    """The page image kept for the picture reading later, as a lossless PNG (a few hundred KB instead of ~19 MB per page)."""
    import cv2

    ok, buf = cv2.imencode(".png", image, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    return buf.tobytes() if ok else b""


def _kept_image(png: bytes) -> Optional[np.ndarray]:
    import cv2

    if not png:
        return None
    return cv2.imdecode(np.frombuffer(png, dtype=np.uint8), cv2.IMREAD_COLOR)


def _page_indexes_for_turn(count: int) -> List[int]:
    """The pages document_turn reads: all of them up to four, else four spread evenly (same choice as document_turn)."""
    return list(range(count)) if count <= 4 else [round(i * (count - 1) / 3) for i in range(4)]


def scanned_pages(path: Optional[Path], data: Optional[bytes], name: str, max_pages: int, dpi: int = 220, first_only: bool = False) -> Tuple[List[Dict[str, Any]], int]:
    """Reads a scanned PDF or a photo page by page: only the page being read is held at full size (a 30 page PDF at 220 dpi would be 400 MB or more)."""
    import cv2
    import pymupdf

    from app.services.preprocessor import DocumentPreprocessor

    ext = Path(name).suffix.lower()
    count = 1
    pdf = None
    single = None
    try:
        if ext == ".pdf":
            pdf = pymupdf.open(stream=data, filetype="pdf") if data is not None else pymupdf.open(str(path))
            count = len(pdf)
            total = min(count, max_pages)
            if first_only:
                # only page 1 is read now, but a page that is too large must still be refused before the file is stored
                for i in range(total):
                    check_pixels(pdf[i].rect.width, pdf[i].rect.height, dpi / 72.0)
                total = 1
            sample = [_render_page(pdf, i, dpi) for i in _page_indexes_for_turn(total)]
        else:
            single, _ = DocumentPreprocessor.load_document(path, data, name)
            total = 1
            sample = [single]
        try:
            turn = document_turn(sample)
        except Exception:
            turn = 0
        del sample

        pages = []
        for index in range(total):
            try:
                image = single if pdf is None else _render_page(pdf, index, dpi)
                longest = max(image.shape[:2])
                if longest > 3000:  # keep a photo readable but fast
                    scale = 3000 / longest
                    image = cv2.resize(image, (int(image.shape[1] * scale), int(image.shape[0] * scale)), interpolation=cv2.INTER_AREA)
                image = turn_image(image, turn)  # upright (0, 90, 180, 270)
                cells = _ocr_cells(image, index + 1)
                angle = _skew_degrees(cells, image.shape[1], image.shape[0])
                if abs(angle) > 0.6:
                    image = _rotate(image, angle)
                    cells = _ocr_cells(image, index + 1)
                pages.append({"cells": cells, "images": [], "page": index + 1, "size": image.shape[1::-1], "png": _keep_image(image), "rules": rules_from_image(image)})
                del image
            except DocumentTooLarge:
                raise
            except Exception as error:  # one failed page does not fail the document
                sys.stderr.write(f"[ocr] preanalysis page {index + 1} failed: {error.__class__.__name__}\n")
                pages.append({"cells": [], "images": [], "page": index + 1, "size": (1, 1), "rules": ([], []), "failed": True})
        return pages, count
    finally:
        if pdf is not None:
            pdf.close()


# ---------------------------------------------------------------------------------------------------------------------------------------
# Cleaning: header/footer, section titles, labels

def _lines(cells: List[Cell]) -> List[List[Cell]]:
    """Visual lines of one page: cells whose vertical centres are within half a line height, left to right."""
    out: List[List[Cell]] = []
    for c in sorted(cells, key=lambda c: (c.yc, c.x1)):
        for line in out[-3:]:
            ref = line[0]
            if abs(c.yc - ref.yc) < 0.55 * min(c.h, ref.h) + 0.0015:
                line.append(c)
                break
        else:
            out.append([c])
    for line in out:
        line.sort(key=lambda c: c.x1)
    out.sort(key=lambda line: min(c.y1 for c in line))
    return out


def mark_running_text(pages: List[Dict[str, Any]]) -> None:
    """The header and footer repeated on the pages (page numbers, the printed footer) are not part of the document. A line only counts as running
    text when it is a page number ("Page 2 of 5", "2 / 5") or when the same text (digits ignored) stands at the same height on several pages:
    a table row that happens to sit at the bottom of a page, or a lender name that comes back, is a value."""
    edge = lambda c: c.yc < 0.045 or c.yc > 0.95
    seen: Dict[Tuple[str, int], set] = {}
    for p in pages:
        for c in p["cells"]:
            key = norm(re.sub(r"\d+", "", c.text))
            if edge(c) and key:
                seen.setdefault((key, round(c.yc / 0.012)), set()).add(p["page"])
    for p in pages:
        for c in p["cells"]:
            if not edge(c):
                continue
            text = c.text.strip()
            number = re.fullmatch(r"(page|halaman|hal\.?)\s*\d{1,3}(\s*(/|of|dari)\s*\d{1,3})?", text, re.I) or re.fullmatch(r"\d{1,3}\s*(/|of|dari)\s*\d{1,3}", text, re.I)
            bare = c.yc > 0.95 and re.fullmatch(r"\d{1,3}", text) and len(pages) > 1
            key = norm(re.sub(r"\d+", "", c.text))
            repeated = len(pages) > 1 and key and len(seen.get((key, round(c.yc / 0.012)), ())) >= min(3, len(pages))
            if number or bare or repeated:
                c.drop = "footer" if c.yc > 0.5 else "header"


def _title_of(text: str) -> Optional[str]:
    m = re.match(r"\s*([1-7])\s*[.)]?\s*(.+)", text)
    if not m:
        return None
    rest = norm(m.group(2))
    for key, titles in SECTION_N.items():
        for t in titles:
            if key == m.group(1) and ratio(rest[:len(t) + 3], t) >= 0.8:
                return key
    # no number printed (OCR lost it): the title alone
    for key, titles in SECTION_N.items():
        for t in titles:
            if len(rest) >= 10 and ratio(rest[:len(t)], t) >= 0.88:
                return key
    return None


def label_prefix_chars(text: str) -> int:
    """How many leading letters/digits of `text` are a printed label (0 when none). Works on the letters only, so a label glued to its value
    ("LeadSource LMI", "ProjectName&Location") or read with small errors is still found. The longest label that fits wins."""
    cn = norm(text)
    best = 0
    for label in LABEL_N:
        k = len(label)
        if k > len(cn) or k < best:
            continue
        if ratio(cn[:k], label) >= (0.87 if k > 7 else 0.99):
            best = k
    return best


def split_label(text: str) -> Tuple[int, str]:
    """(letters of the label, the rest of the text after it)."""
    k = label_prefix_chars(text)
    if not k:
        return 0, text
    seen = 0
    for i, ch in enumerate(text):
        if ch.isalnum():
            seen += 1
            if seen == k:
                return k, text[i + 1:].lstrip(" :-–—")
    return k, ""


def clean(pages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    mark_running_text(pages)
    for p in pages:
        assign_regions(p)
        for c in p["cells"]:  # the title block of the first page: only the number after "No. :" is a value
            if c.drop == "" and p["page"] == 1 and c.yc < 0.2:
                n = norm(c.text)
                if any(ratio(n[:len(t)], t) >= 0.85 for t in TITLE_N):
                    c.drop = "title-block"
                else:
                    m = re.match(r"\s*No\s*[.:]+\s*(.*)$", c.text)
                    if m:
                        c.text = m.group(1)
                        if c.words:
                            c.words = [w for w in c.words if norm(w[0]) not in ("no", "")] if False else c.words[1:] if norm(c.words[0][0]) == "no" else c.words
    sections: List[Dict[str, Any]] = []
    # the left column: where the labels start (from the labels that are read with certainty)
    xs = []
    for p in pages:
        for c in p["cells"]:
            k, rest = split_label(c.text)
            if c.drop == "" and k and not norm(rest) and len(norm(c.text)) >= 6:
                xs.append(c.x1)
    left = float(np.median(xs)) if xs else min((c.x1 for p in pages for c in p["cells"]), default=0.06)
    band = (left - 0.045, left + 0.045)

    for p in pages:
        for c in p["cells"]:
            if c.drop:
                continue
            title = _title_of(c.text) if c.x1 < band[1] + 0.02 else None
            if title:
                c.drop, c.role = "title", title
                continue
            if band[0] <= c.x1 <= band[1]:
                k, rest = split_label(c.text)
                if k and not norm(rest):
                    c.drop = "label"
                elif k:  # "No. : 014/PREANA/..." or "Customer / Project PT Bumi ...": the label goes, the value stays
                    if c.words:  # text layer: cut whole words (a word is never part label, part value there)
                        left = k
                        while c.words and left > 0:
                            left -= len(norm(c.words[0][0]))
                            c.words = c.words[1:]
                        c.text = " ".join(w[0] for w in c.words)
                        if c.words:
                            c.x1 = c.words[0][1]
                    else:
                        c.text = rest
                        c.x1 = c.x1 + (c.x2 - c.x1) * (1 - len(rest) / max(1, len(rest) + k + 2))
        # a table cell in the first column that is a label as a whole (it may wrap over any number of lines)
        by_region: Dict[Any, List[Cell]] = {}
        for c in p["cells"]:
            if not c.drop and c.region and c.region[0] <= left + 0.03:
                by_region.setdefault(c.region, []).append(c)
        for group in by_region.values():
            joined = " ".join(c.text for c in sorted(group, key=lambda c: (c.y1, c.x1)))
            k3, rest3 = split_label(joined)
            if k3 and not norm(rest3):
                for c in group:
                    c.drop = "label"
        # a label that wraps over two or three lines of the left column ("Other Contractor work in the same bowheer")
        cells = [c for c in p["cells"] if not c.drop and band[0] <= c.x1 <= band[1] and c.x2 < left + 0.36]
        cells.sort(key=lambda c: c.y1)
        for i, c in enumerate(cells):
            if c.drop:
                continue
            for span in (3, 2):
                group = cells[i:i + span]
                if len(group) < span or any(g.drop for g in group):
                    continue
                if any(group[j + 1].y1 - group[j].y2 > 1.6 * group[j].h for j in range(span - 1)):
                    continue
                text = " ".join(g.text for g in group)
                k2, rest2 = split_label(text)
                if k2 and not norm(rest2):
                    for g in group:
                        g.drop = "label"
                    break
    return sections


CAPTION = "groupshareholdingstructurechart"


def locate_charts(pages: List[Dict[str, Any]]) -> None:
    """A scanned page has no picture list. The chart is printed under the caption 'Group Shareholding Structure Chart:' (only when a chart is
    attached): its box runs from the caption to the next label or title below it, on the same page."""
    for p in pages:
        if p["images"]:
            continue
        for c in p["cells"]:
            if c.drop == "label" and ratio(norm(c.text)[:len(CAPTION)], CAPTION) >= 0.85:
                below = [x for x in p["cells"] if x.drop in ("label", "title") and x.y1 > c.y2 + 0.01]
                bottom = min([x.y1 for x in below], default=0.97)
                if bottom - c.y2 > 0.05:
                    p["images"].append([0.04, c.y2 + 0.003, 0.96, bottom - 0.003])


def read_order(p: Dict[str, Any]) -> List[Tuple[str, Any]]:
    """The page as a list of ("title", cell) and ("line", [cells]) in reading order. A bordered table cell is one unit read top to bottom, the
    cells of a row left to right (so a wrapped cell never mixes with its neighbour); text outside a table is read line by line. Units are ordered
    by their top edge. Cells inside a picture are not part of the flow."""
    live = [c for c in p["cells"] if not c.drop or c.drop == "title"]
    for c in live:
        for x1, y1, x2, y2 in p["images"]:
            if x1 - 0.01 <= (c.x1 + c.x2) / 2 <= x2 + 0.01 and y1 - 0.01 <= c.yc <= y2 + 0.01:
                c.drop = "image"
    live = [c for c in live if c.drop in ("", "title")]
    units: List[Tuple[float, float, List[Cell]]] = []
    in_region: Dict[Any, List[Cell]] = {}
    free: List[Cell] = []
    for c in live:
        (in_region.setdefault(c.region, []) if c.region else free).append(c)
    for region, cells in in_region.items():
        units.append((round(region[2] / 0.004) * 0.004, region[0], cells))
    for ln in _lines(free):
        units.append((round(min(c.y1 for c in ln) / 0.004) * 0.004, ln[0].x1, ln))
    units.sort(key=lambda u: (u[0], u[1]))
    out: List[Tuple[str, Any]] = []
    for _, _, cells in units:
        for ln in _lines(cells):
            for c in ln:
                if c.drop == "title":
                    out.append(("title", c))
            rest = [c for c in ln if c.drop != "title"]
            if rest:
                out.append(("line", rest))
    return out


def tokens_of(pages: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    tokens: List[Dict[str, Any]] = []
    sections: List[Dict[str, Any]] = []
    line_no = 0

    class _Keep(list):  # a word with no letter or digit (a bullet, a colon) is not a token, so the section starts count only real tokens
        def append(self, t):
            if t["n"]:
                super().append(t)

    tokens = _Keep()
    for p in pages:
        for kind, item in read_order(p):
            if kind == "title":
                sections.append({"id": item.role, "title": item.text, "start": len(tokens), "page": p["page"]})
                continue
            line_no += 1
            for c in item:
                if c.words:
                    for word, x1, x2 in c.words:
                        tokens.append({"t": word, "n": norm(word), "c": 1.0, "p": p["page"], "b": [round(x1, 4), round(c.y1, 4), round(x2, 4), round(c.y2, 4)], "l": line_no})
                else:
                    span = max(1, len(c.text))
                    for m in WORD.finditer(c.text):
                        fx1 = c.x1 + (c.x2 - c.x1) * m.start() / span
                        fx2 = c.x1 + (c.x2 - c.x1) * m.end() / span
                        tokens.append({"t": m.group(), "n": norm(m.group()), "c": round(c.conf, 3), "p": p["page"], "b": [round(fx1, 4), round(c.y1, 4), round(fx2, 4), round(c.y2, 4)], "l": line_no})
    return list(tokens), sections


def chart_text(pages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Every picture of the document with the words read inside it (the group chart). Digital PDFs carry the picture as pixels, so it is read by OCR."""
    out = []
    for p in pages:
        for box in p["images"]:
            entry = {"page": p["page"], "box": [round(v, 4) for v in box], "tokens": []}
            image = _kept_image(p["png"]) if p.get("png") else p.get("image")
            if image is None:
                image = p.get("render")
            if image is not None:
                h, w = image.shape[:2]
                crop = image[int(box[1] * h):int(box[3] * h), int(box[0] * w):int(box[2] * w)]
                if crop.size:
                    for c in _ocr_cells(crop, p["page"]):
                        entry["tokens"].append({"t": c.text, "c": round(c.conf, 3), "b": [round(box[0] + c.x1 * (box[2] - box[0]), 4), round(box[1] + c.y1 * (box[3] - box[1]), 4),
                                                                                         round(box[0] + c.x2 * (box[2] - box[0]), 4), round(box[1] + c.y2 * (box[3] - box[1]), 4)]})
            out.append(entry)
    return out


def read_document(path: Optional[str] = None, data: Optional[bytes] = None, name: Optional[str] = None, force_ocr: bool = False, max_pages: int = 30, first_only: bool = False) -> Dict[str, Any]:
    import pymupdf

    p = Path(path) if path else None
    name = name or (p.name if p else "document.pdf")
    pages = None
    count = 1
    source = "ocr"
    if Path(name).suffix.lower() == ".pdf" and not force_ocr:
        pdf = pymupdf.open(stream=data, filetype="pdf") if data is not None else pymupdf.open(str(p))
        try:
            count = len(pdf)
            if count > max_pages:
                raise DocumentTooLarge(f"The PDF has {count} pages. The most allowed is {max_pages}.")
            pages = digital_pages(pdf)
            if pages:
                source = "text-layer"
                # pictures are read by OCR: render the pages that have one
                import cv2
                for page in pages:
                    if page["images"]:
                        sheet = pdf[page["page"] - 1]
                        check_pixels(sheet.rect.width, sheet.rect.height, 170 / 72.0)
                        pix = sheet.get_pixmap(matrix=pymupdf.Matrix(170 / 72.0, 170 / 72.0), alpha=False)
                        rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)
                        page["render"] = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
        finally:
            pdf.close()
    if pages is None:
        pages, count = scanned_pages(p, data, name, max_pages, first_only=first_only)
        if first_only and count > max_pages:
            raise DocumentTooLarge(f"The PDF has {count} pages. The most allowed is {max_pages}.")
    failed = [pg["page"] for pg in pages if pg.get("failed")]
    clean(pages)
    locate_charts(pages)
    tokens, sections = tokens_of(pages)
    labels = [{"p": c.page, "y": round(c.y1, 4), "text": c.text} for pg in pages for c in pg["cells"] if c.drop == "label"]
    try:
        images = chart_text(pages)
    except Exception as error:
        sys.stderr.write(f"[ocr] preanalysis chart read failed: {error.__class__.__name__}\n")
        images = []
    conf = [t["c"] for t in tokens]
    return {
        "pages": count,
        "source": source,
        "tokens": tokens,
        "sections": sections,
        "images": images,
        "labels": labels,
        "quality": {"tokens": len(tokens), "avg_confidence": round(sum(conf) / len(conf), 4) if conf else None, "labels_found": len(labels), "images": len(images), "failed_pages": failed},
    }


def is_preanalysis(result: Dict[str, Any]) -> bool:
    """True when the section titles of the Pre-analysis form were found (at least 3 of the 7 distinct ones)."""
    return len({s["id"] for s in result.get("sections", [])}) >= 3


def is_preanalysis_first_page(result: Dict[str, Any]) -> bool:
    """The quick check on page 1 alone: it holds fewer section titles than the whole document, so the printed labels count too.
    Page 1 of every sample (photos, tilted, turned) has 1 or more titles and 18 or more labels; other document types have none of either."""
    return len({s["id"] for s in result.get("sections", [])}) >= 1 and len(result.get("labels", [])) >= 8


def text_of(result: Dict[str, Any]) -> str:
    """Human readable: the stream with a line break at each visual line and the section markers."""
    out, last, marks = [], None, {s["start"]: s for s in result["sections"]}
    for i, t in enumerate(result["tokens"]):
        if i in marks:
            out.append(f"\n##### {marks[i]['id']}. {marks[i]['title']}\n")
        if last is not None and t["l"] != last:
            out.append("\n")
        out.append(t["t"] + " ")
        last = t["l"]
    return "".join(out)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    result = read_document(args[0], force_ocr="--ocr" in sys.argv)
    if "--json" in sys.argv:
        sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False).encode("utf-8"))
    else:
        sys.stdout.buffer.write((json.dumps(result["quality"]) + "\n" + text_of(result)).encode("utf-8", "replace"))
