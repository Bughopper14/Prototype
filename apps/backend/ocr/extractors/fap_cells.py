"""
Whole-form FAP reader. It does not use fixed positions: on every page it finds the table cells drawn on the form, finds the
printed labels (PDF text, or OCR for a scan) and reads the cell that belongs to each label. A stretched row, a long note or a
moved page break therefore does not shift any value.

The result is one value per cell of the on-screen FAP sheet, keyed by the sheet cell id (fap-cell-*). A cell that could not be
located is left out and listed in `unread`; a located empty cell is ''.
"""
from __future__ import annotations

import re
import sys
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Dict, List, Optional

import cv2
import numpy as np

from app.services.ocr_engine import OCREngine
from limits import check_pixels

DPI = 220
PAGE_WIDTH = 1818  # an A4 page rendered at DPI
MAX_PAGES = 8
MIN_FOUND = 90  # fewer located cells than this means the picture is not a readable FAP form


def _log(message: str) -> None:
    sys.stderr.write(f"[fap-cells] {message}\n")


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


class Box:
    __slots__ = ("x0", "y0", "x1", "y1", "page", "text", "cell")

    def __init__(self, x0, y0, x1, y1, page=0, text="", cell=None):
        self.x0, self.y0, self.x1, self.y1 = float(x0), float(y0), float(x1), float(y1)
        self.page, self.text, self.cell = page, text, cell

    @property
    def cx(self):
        return (self.x0 + self.x1) / 2

    @property
    def cy(self):
        return (self.y0 + self.y1) / 2

    def holds(self, x, y):
        return self.x0 <= x <= self.x1 and self.y0 <= y <= self.y1


# ---------- pages ----------

def _deskew(image: np.ndarray) -> np.ndarray:
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(gray, 60, 180)
    lines = cv2.HoughLinesP(edges, 1, np.pi / 900, 200, minLineLength=image.shape[1] // 5, maxLineGap=8)
    if lines is None:
        return image
    angles = [np.degrees(np.arctan2(y2 - y1, x2 - x1)) for x1, y1, x2, y2 in lines.reshape(-1, 4)]
    angles = [a for a in angles if abs(a) < 15]
    if not angles:
        return image
    angle = float(np.median(angles))
    if abs(angle) < 0.1:
        return image
    h, w = image.shape[:2]
    matrix = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(image, matrix, (w, h), flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))


def _fit_width(image: np.ndarray) -> np.ndarray:
    scale = PAGE_WIDTH / image.shape[1]
    if 0.97 < scale < 1.03:
        return image
    return cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)


def _even_light(image: np.ndarray) -> np.ndarray:
    """Divides out the paper's own brightness, so shadows and warm or uneven light of a phone picture disappear."""
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    paper = cv2.medianBlur(cv2.dilate(gray, np.ones((7, 7), np.uint8)), 31)
    return cv2.cvtColor(cv2.divide(gray, paper, scale=255), cv2.COLOR_GRAY2BGR)


def _onto_master(pages: List[np.ndarray]) -> List[np.ndarray]:
    """Each picture laid onto the empty form's page, which undoes tilt, perspective and an upside-down scan."""
    from extractors.fap_template_align import _align_to_master

    out = []
    for index, image in enumerate(pages):
        aligned = _align_to_master(image, index + 1) if index < 2 else None
        out.append(_fit_width(aligned[0]) if aligned is not None else image)
    return out


def _load(path: Optional[Path], data: Optional[bytes], filename: str):
    """Pages as BGR pictures, and for each page its selectable words (empty for a scan)."""
    suffix = (path.suffix if path else Path(filename).suffix).lower()
    pages, words = [], []
    if suffix == ".pdf":
        import pymupdf

        doc = pymupdf.open(stream=data, filetype="pdf") if data is not None else pymupdf.open(str(path))
        try:
            for index in range(min(MAX_PAGES, len(doc))):
                page = doc[index]
                scale = PAGE_WIDTH / page.rect.width
                check_pixels(page.rect.width, page.rect.height, scale)
                pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale))
                arr = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width, pix.n)
                image = cv2.cvtColor(arr[:, :, :3].copy(), cv2.COLOR_RGB2BGR)
                raw = [w for w in page.get_text("words") if str(w[4]).strip()]
                if len(raw) >= 25:
                    words.append([Box(w[0] * scale, w[1] * scale, w[2] * scale, w[3] * scale, index, str(w[4])) for w in raw])
                else:
                    image = _deskew(image)
                    words.append([])
                pages.append(image)
        finally:
            doc.close()
        return pages, words
    buffer = np.frombuffer(data, np.uint8) if data is not None else np.fromfile(str(path), np.uint8)
    image = cv2.imdecode(buffer, cv2.IMREAD_COLOR)
    if image is None:
        return [], []
    return [_deskew(_fit_width(image))], [[]]


def _ink(gray: np.ndarray) -> np.ndarray:
    return cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 41, 18)


def _content_rows(image: np.ndarray):
    """First and last row of the page that carry print (the white page margins are cut off)."""
    dark = (cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) < 170).sum(axis=1)
    rows = np.where(dark > 2)[0]
    return (int(rows[0]), int(rows[-1]) + 1) if rows.size else (0, image.shape[0])


def _find_cells(image: np.ndarray) -> List[Box]:
    """Every closed rectangle of the form's table lines."""
    binary = _ink(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY))
    horizontal = cv2.morphologyEx(binary, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (31, 1)))
    vertical = cv2.morphologyEx(binary, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, 25)))
    # close the hairline left where two pages are joined
    vertical = cv2.morphologyEx(vertical, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (1, 15)))
    grid = cv2.dilate(horizontal | vertical, np.ones((3, 3), np.uint8))
    count, _, stats, _ = cv2.connectedComponentsWithStats(255 - grid, connectivity=4)
    cells = []
    for x, y, w, h, area in stats[1:count]:
        if 20 < w < image.shape[1] * 0.9 and h > 14 and area > 0.8 * w * h:
            cells.append(Box(x, y, x + w, y + h))
    return cells


def _ocr_words(image: np.ndarray) -> List[Box]:
    """OCR in overlapping bands: a whole page at once is shrunk by the engine and loses the small print."""
    band, overlap, out = 900, 80, []
    height = image.shape[0]
    for top in range(0, height, band):
        start, end = max(0, top - overlap), min(height, top + band + overlap)
        for b in OCREngine.process_image(image[start:end], use_cls=False):
            text = str(b.get("text") or "").strip()
            middle = start + (b["y_min"] + b["y_max"]) / 2
            if text and top <= middle < top + band:  # each line is kept by the band that holds its middle
                out.append(Box(b["x_min"], start + b["y_min"], b["x_max"], start + b["y_max"], 0, text))
    return out


# ---------- the document ----------

class Form:
    """All pages joined into one long picture, so a row or box cut by a page break is whole again."""

    def __init__(self, pages: List[np.ndarray], words: List[List[Box]]):
        self.scanned = not any(words)
        self.words: List[Box] = []
        parts, top = [], 0
        width = max(image.shape[1] for image in pages)
        for index, image in enumerate(pages):
            first, last = _content_rows(image)
            part = image[first:last]
            part = cv2.copyMakeBorder(part, 0, 0, 0, width - part.shape[1], cv2.BORDER_CONSTANT, value=(255, 255, 255))
            found = words[index] or _ocr_words(part)
            for box in found:
                shift = top - (first if words[index] else 0)
                box.y0 += shift
                box.y1 += shift
            self.words += found
            parts.append(part)
            top += part.shape[0]
        self.image = np.vstack(parts)
        self.cells = _find_cells(self.image)
        for word in self.words:
            inside = [c for c in self.cells if c.holds(word.cx, word.cy)]
            word.cell = min(inside, key=lambda c: (c.x1 - c.x0) * (c.y1 - c.y0)) if inside else None
        self.segments = self._segments()

    def _segments(self) -> List[Box]:
        """Words of one printed line that belong together (same cell, no wide gap)."""
        segments: List[Box] = []
        open_by_cell: Dict[int, List[Box]] = {}
        for word in sorted(self.words, key=lambda w: (w.cy, w.x0)):
            row = open_by_cell.setdefault(id(word.cell), [])
            height = word.y1 - word.y0
            for seg in row:
                if abs(seg.cy - word.cy) < height * 0.5 and -height < word.x0 - seg.x1 < height * 0.9:
                    seg.text += " " + word.text
                    seg.x1 = max(seg.x1, word.x1)
                    break
            else:
                seg = Box(word.x0, word.y0, word.x1, word.y1, 0, word.text, word.cell)
                row.append(seg)
                segments.append(seg)
        return sorted(segments, key=lambda s: (s.cy, s.x0))

    # ----- finding -----

    def label(self, key: str, nth: int = 0, exact: bool = False) -> Optional[Box]:
        hits = [s for s in self.segments if (_norm(s.text) == key if exact else _norm(s.text).startswith(key))]
        if not hits and self.scanned and len(key) >= 6:  # a scan may misread a letter or two of a label
            close = lambda s: SequenceMatcher(None, _norm(s.text)[:len(key)], key).ratio() >= 0.8
            hits = [s for s in self.segments if close(s)]
        return hits[nth] if len(hits) > nth else None

    def right_of(self, label: Optional[Box], reach: float = 700) -> Optional[Box]:
        if label is None:
            return None
        hits = [c for c in self.cells if c is not label.cell and c.x0 >= label.x1 - 8 and c.x0 - label.x1 < reach
                and c.y0 - 4 <= label.cy <= c.y1 + 4]
        return min(hits, key=lambda c: c.x0) if hits else None

    def left_of(self, label: Optional[Box], reach: float = 90) -> Optional[Box]:
        if label is None:
            return None
        hits = [c for c in self.cells if c is not label.cell and c.x1 <= label.x0 + 8 and label.x0 - c.x1 < reach
                and c.y0 - 4 <= label.cy <= c.y1 + 4]
        return max(hits, key=lambda c: c.x1) if hits else None

    def below(self, top: Optional[Box], count: int) -> List[Box]:
        """The cells of the same column under `top`, nearest first."""
        if top is None:
            return []
        hits = [c for c in self.cells if abs(c.x0 - top.x0) < 10 and abs(c.x1 - top.x1) < 10 and c.y0 >= top.y1 - 6]
        return sorted(hits, key=lambda c: c.y0)[:count]

    def row_right(self, first: Optional[Box], count: int) -> List[Box]:
        if first is None:
            return []
        hits = [c for c in self.cells if c.x0 >= first.x1 - 6 and c.y0 - 4 <= first.cy <= c.y1 + 4]
        return sorted(hits, key=lambda c: c.x0)[:count]

    # ----- reading -----

    def _picture(self, box: Box, inset: int = 3) -> np.ndarray:
        return self.image[max(0, int(box.y0) + inset):int(box.y1) - inset, max(0, int(box.x0) + inset):int(box.x1) - inset]

    def ink(self, box: Box) -> float:
        crop = self._picture(box, 6)
        if crop.size == 0:
            return 0.0
        return float((cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY) < 170).mean())

    def ticked(self, box: Box) -> bool:
        return self.ink(box) > 0.004

    def text(self, box: Box, lines: bool = False) -> str:
        if self.scanned:
            return self._scan_text(box, lines)
        words = sorted((w for w in self.words if box.holds(w.cx, w.cy)), key=lambda w: (w.cy, w.x0))
        rows: List[List[Box]] = []
        for word in words:
            if rows and abs(rows[-1][0].cy - word.cy) < (word.y1 - word.y0) * 0.5:
                rows[-1].append(word)
            else:
                rows.append([word])
        joined = [" ".join(w.text for w in sorted(row, key=lambda w: w.x0)) for row in rows]
        return ("\n" if lines else " ").join(joined).strip()

    def _scan_text(self, box: Box, lines: bool) -> str:
        """A box of a scan, read one printed line at a time."""
        crop = self._picture(box)
        if crop.size == 0:
            return ""
        dark = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY) < 170
        if dark.sum() < 8:
            return ""
        inked = np.where(dark.sum(axis=1) > 0)[0]
        runs: List[List[int]] = []
        for row in inked:
            if runs and row - runs[-1][1] <= 2:
                runs[-1][1] = int(row)
            else:
                runs.append([int(row), int(row)])
        out = []
        for top, bottom in runs:
            if bottom - top < 4:  # a speck or a piece of a table line
                continue
            columns = np.where(dark[top:bottom + 1].any(axis=0))[0]
            line = crop[max(0, top - 3):bottom + 4, max(0, columns[0] - 4):columns[-1] + 5]
            text = self._line(line)
            if text:
                out.append(text)
        return ("\n" if lines else " ").join(out).strip()

    @staticmethod
    def _line(picture: np.ndarray) -> str:
        picture = cv2.copyMakeBorder(picture, 8, 8, 12, 12, cv2.BORDER_CONSTANT, value=(255, 255, 255))
        # widened more than heightened, then sharpened: repeated characters (6.300.000) are not merged into one
        picture = cv2.resize(picture, None, fx=3, fy=2, interpolation=cv2.INTER_CUBIC)
        picture = cv2.addWeighted(picture, 1.6, cv2.GaussianBlur(picture, (0, 0), 1.5), -0.6, 0)
        # a very long line is read in pieces: the recogniser shrinks a wide picture until the letters are lost
        width, piece = picture.shape[1], picture.shape[0] * 14
        cuts, start = [], 0
        blank = ~(cv2.cvtColor(picture, cv2.COLOR_BGR2GRAY) < 170).any(axis=0)
        while width - start > piece:
            gaps = np.where(blank[start + piece // 2:start + piece])[0]
            end = start + piece // 2 + int(gaps[-1]) if gaps.size else start + piece
            cuts.append((start, end))
            start = end
        cuts.append((start, width))
        found = []
        for left, right in cuts:
            found += OCREngine.process_image(picture[:, left:right], use_cls=False, use_det=False)
        return " ".join(str(b["text"]).strip() for b in found if b.get("text")).strip()

    def beside(self, label: Optional[Box], right: float) -> Optional[str]:
        """The text printed to the right of a label that has no cell of its own (financing method, value, source)."""
        if label is None:
            return None
        height = label.y1 - label.y0
        words = [w for w in self.words if label.x1 + 4 < w.cx < right and label.y0 - height * 0.4 < w.cy < label.y0 + height * 2.4]
        return " ".join(w.text for w in sorted(words, key=lambda w: w.x0)).strip()

    def strike(self, word: Box) -> float:
        """How far the longest dark row through the middle of a word runs across it (1.0 = a line from end to end)."""
        crop = self._picture(word, 0)
        if crop.size == 0:
            return 0.0
        dark = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY) < 170
        h = dark.shape[0]
        return float(dark[int(h * 0.3):int(h * 0.75)].mean(axis=1).max(initial=0))


# ---------- the cells of the sheet ----------

# the rows of the document checklist, top to bottom (the sheet cells fap-cell-doc-*)
DOCUMENT_ROWS = ("company-profile", "legality", "deed", "decree", "copy-id", "audited-financial", "bank-statements",
                 "bank-facility", "production-report", "fixed-assets", "project-contracts")


def _currency_kept(form: Form, words: List[Box]) -> Optional[str]:
    """The printed "IDR / USD": the currency that is not crossed out; '' when neither is; None when the two are not found."""
    places = {}
    for word in words:
        text = word.text.upper()
        for code in ("IDR", "USD"):
            at = text.find(code)
            if at >= 0:  # a scan may give "(IDR / USD)" as one piece: take the part of it that holds the code
                step = (word.x1 - word.x0) / max(len(text), 1)
                places[code] = Box(word.x0 + at * step, word.y0, word.x0 + (at + len(code)) * step, word.y1)
    if len(places) != 2:
        return None
    lines = {code: form.strike(box) for code, box in places.items()}
    crossed, kept = sorted(lines, key=lines.get, reverse=True)
    return kept if lines[crossed] > 0.6 and lines[crossed] - lines[kept] > 0.15 else ""


def _read_form(form: Form, extra_checkboxes: Optional[List[Dict[str, Any]]] = None) -> Dict[str, str]:
    out: Dict[str, str] = {}

    def put(key: str, box: Optional[Box], lines: bool = False) -> None:
        if box is not None:
            out[f"fap-cell-{key}"] = form.text(box, lines)

    def tick(key: str, box: Optional[Box]) -> None:
        if box is not None:
            out[f"fap-cell-{key}"] = "✓" if form.ticked(box) else ""

    label, right_of = form.label, form.right_of

    register = label("noregister")
    if register is not None:
        value = [w for w in form.words if w.x0 > register.x1 and abs(w.cy - register.cy) < 14]
        out["fap-cell-fapNumber"] = " ".join(w.text for w in sorted(value, key=lambda w: w.x0)).strip(": ")

    for key, name in (("applicationDate", "tanggaldate"), ("branchCode", "cabangbranch"), ("companyName", "namaperusahaan"),
                      ("companyAddress", "alamatperusahaan"), ("city", "kotacity"), ("province", "provinsiprovince"),
                      ("postalCode", "postalcode"), ("mainBusiness", "bisnisutama"), ("establishmentActNo", "noaktapendirian"),
                      ("establishmentDate", "tanggalpendirian"), ("experienceYears", "pengalaman"),
                      ("latestDeedNo", "noaktaperubahan"), ("latestDeedDate", "tanggalperubahan"), ("nib", "nib"),
                      ("npwp", "npwp"), ("phoneFax", "phonefax"), ("website", "website"), ("repaymentSource", "sumberpembayaran"),
                      ("locationStatus", "statustempat"), ("picName", "penanggung"), ("phone", "teleponphone"),
                      ("position", "jabatan"), ("currentAddress", "alamattempat")):
        found = label(name)
        # a label of two or three lines: its cell may be level with a later line of it
        box = right_of(found)
        if box is None and found is not None:
            box = right_of(Box(found.x0, found.y0 + 40, found.x1, found.y1 + 40, found.page))
        put(key, box)

    emails = [s for s in form.segments if _norm(s.text) == "email"]
    position = label("jabatan")
    for seg in emails:
        if position is not None and seg.x0 > position.x1 and abs(seg.cy - position.cy) < 90:
            put("picEmail", right_of(seg))
        else:
            put("email", right_of(seg))
    pic_city = label("kotakabupaten")
    put("picCity", right_of(pic_city))
    if pic_city is not None:
        province = next((s for s in form.segments if _norm(s.text).startswith("provinsiprovince") and abs(s.x0 - pic_city.x0) < 60), None)
        put("picProvince", right_of(province))
    put("picPostalCode", right_of(label("kodepost")))
    put("experienceMonths", right_of(label("years", exact=True), 120))

    deed_ref = label("berdasarkanakta")
    if deed_ref is not None:
        lines = [sorted((w for w in form.words if w.page == deed_ref.page and abs(w.cy - deed_ref.cy) < 12 and w.x0 >= deed_ref.x0 - 4), key=lambda w: w.x0)]
        # a long deed number wraps the date onto the next line of the cell, which starts at the same left edge
        while lines[-1]:
            last, height = lines[-1][0], max(w.y1 - w.y0 for w in lines[-1])
            nxt = sorted((w for w in form.words if w.page == deed_ref.page and height * 0.6 < w.cy - last.cy < height * 1.6 and w.x0 >= deed_ref.x0 - 4), key=lambda w: w.x0)
            if not nxt or abs(nxt[0].x0 - deed_ref.x0) > 8 or len(lines) > 2:
                break
            lines.append(nxt)
        out["fap-cell-shareholderDeedRef"] = " ".join(w.text for line in lines for w in line)

    for key, name in (("custNew", "customerbaru"), ("custExisting", "customerlama"), ("corporate", "corporate"),
                      ("commercial", "commercial"), ("micro", "micro"), ("liugongUser", "liugonguser")):
        found = label(name)
        tick(key, right_of(found.cell if found is not None and found.cell is not None else found, 200)
             if found is None or found.cell is None else right_of(Box(found.x0, found.y0, found.cell.x1, found.y1, found.page), 200))

    for key, name in (("purpose-business", "aktivitasusaha"), ("purpose-rehab", "rehabilitasi"), ("purpose-expansion", "modernisasi"),
                      ("purpose-relocation", "relokasi"), ("purpose-working-cap", "memenuhi")):
        tick(key, form.left_of(label(name)))

    seg_hdr = label("segmentasisegmentation") or label("bisnisutamamainbusiness")
    seg_min_y = seg_hdr.y0 if seg_hdr is not None else 0.0

    def checkbox_left_of(s: Optional[Box]) -> Optional[Box]:
        box = form.left_of(s)
        if box is None or (box.x1 - box.x0) > 130:
            return None
        return box

    for key, name, exact in (("seg-mining", "pertambangan", False), ("seg-agriculture", "pertanian", False),
                             ("seg-forestry", "kehutanan", False), ("seg-construction", "konstruksi", False),
                             ("seg-oilgas", "oilgas", False), ("seg-other", "lainnya", False),
                             ("role-consowner", "consowner", False), ("role-contractors", "contractors", True),
                             ("role-subcont", "subcont", False), ("role-rental", "rental", True), ("role-other", "other", True)):
        # Only match the printed checkbox list inside Business Background (with a real checkbox square to its left),
        # so free-text values filled above (e.g. Main Business = "Konstruksi ...") do not match first with left_of=None.
        found = next((s for s in form.segments if s.x0 < PAGE_WIDTH * 0.45 and s.y0 > seg_min_y
                      and (_norm(s.text) == name if exact else _norm(s.text).startswith(name))
                      and checkbox_left_of(s) is not None), None)
        tick(key, checkbox_left_of(found))

    for opt in (extra_checkboxes or []):
        param_key = str(opt.get("param_key") or "").strip()
        if not param_key:
            continue
        cell_key = param_key[len("fap-cell-"):] if param_key.startswith("fap-cell-") else param_key
        full_key = f"fap-cell-{cell_key}"
        if full_key in out:
            continue
        label_text = str(opt.get("label") or "")
        parts = [p for p in re.split(r"[/()]", label_text) if p.strip()] + [label_text]
        candidates = [_norm(p) for p in parts if len(_norm(p)) >= 3]
        found = next(
            (
                s for s in form.segments
                if s.x0 < PAGE_WIDTH * 0.45 and s.y0 > seg_min_y
                and any((_norm(s.text) == c if len(c) <= 6 else _norm(s.text).startswith(c)) for c in candidates)
                and checkbox_left_of(s) is not None
            ),
            None,
        )
        tick(cell_key, checkbox_left_of(found))

    # shareholders: the "No" column, then name / position / shares / %
    header = label("no", exact=True)
    numbers = form.below(header.cell if header is not None else None, 8)
    for i, number in enumerate(numbers):
        for key, box in zip(("name", "pos", "shares", "pct"), form.row_right(number, 4)):
            put(f"sh-{i}-{key}", box)

    # list of fixed assets (first "Brand") and unit realization plan (second "Brand")
    brand = label("brand", 0, exact=True)
    for prefix, row in zip(("lg", "nlg", "tot"), form.below(brand.cell if brand else None, 3)):
        for key, box in zip(("he", "truck", "unit", "pct"), form.row_right(row, 4)):
            put(f"asset-{prefix}-{key}", box)
    plan = label("brand", 1, exact=True)
    plan_rows = form.below(plan.cell if plan else None, 2)
    for prefix, row in zip(("lg", "nlg"), plan_rows):
        for key, box in zip(("he", "truck", "unit"), form.row_right(row, 3)):
            put(f"prop-asset-{prefix}-{key}", box)
    if len(plan_rows) == 2:
        columns = form.row_right(plan_rows[1], 3)
        total = form.below(columns[2], 1) if len(columns) == 3 else []
        put("prop-asset-tot-unit", total[0] if total else None)

    owner = label("pemilikproyek")
    for i, first in enumerate(form.below(owner.cell if owner else None, 7)):
        for key, box in zip(("owner", "loc", "role", "status"), [first] + form.row_right(first, 3)):
            put(f"proj-{i}-{key}", box)

    bank = label("bankfin")
    ref_header = bank.cell if bank is not None else None
    for i, first in enumerate(form.below(ref_header, 5)):
        for key, box in zip(("bank", "currency", "credit", "installment", "year", "rate", "record", "status"),
                            [first] + form.row_right(first, 7)):
            put(f"ref-{i}-{key}", box)
    put("ref-total-installment", right_of(label("total", exact=True) if bank is None else next(
        (s for s in form.segments if _norm(s.text) == "total" and s.cy > bank.cy), None)))
    put("ref-comments", right_of(label("comments")), lines=True)

    # facility proposed: text beside the labels
    method_label = label("carapembiayaan")
    # the text ends where the Terms & Conditions block starts (its vertical title sits left of the first box)
    first_tenor = min((s for s in form.segments if _norm(s.text).startswith("jkwaktu")), key=lambda s: s.x0, default=None)
    terms_box = form.left_of(first_tenor)
    limit = terms_box.x0 - 55 if terms_box is not None else (method_label.x0 + 460 if method_label is not None else 0)
    for key, name in (("prop-method", "carapembiayaan"), ("prop-val", "nilaipembiayaan"), ("prop-app-source", "applicationsource")):
        found = label(name)
        value = form.beside(found, limit)
        if value is None:
            continue
        if key == "prop-val":
            money = [w for w in form.words if found.x1 < w.cx < limit and found.y0 - 8 < w.cy < found.y1 + 40]
            kept = _currency_kept(form, money)
            if kept is not None:
                out["fap-cell-prop-curr-choice"] = kept
            value = re.sub(r"[^\d.,]", "", re.sub(r"\(?\s*IDR\s*/\s*USD\s*\)?", "", value, flags=re.I))
        out[f"fap-cell-{key}"] = value.strip(" :：")

    # terms and conditions: three columns of six boxes, found from the three "Tenor" labels
    tenors = sorted((s for s in form.segments if _norm(s.text).startswith("jkwaktu")), key=lambda s: s.x0)
    if len(tenors) == 3:
        for column, found in zip(("fl", "slb", "if"), tenors):
            tenor = form.left_of(found)
            if tenor is None:
                continue
            stack = sorted((c for c in form.cells if abs(c.x0 - tenor.x0) < 10 and abs(c.x1 - tenor.x1) < 10
                            and abs(c.y0 - tenor.y0) < 600), key=lambda c: c.y0)
            at = stack.index(tenor)
            names = ("purpose", "curr", "dp" if column == "if" else "deposit", "rate", "tenor", "payment")
            for offset, key in zip(range(-4, 2), names):
                if 0 <= at + offset < len(stack):
                    put(f"tc-{column}-{key}", stack[at + offset])

    notes = label("notes", exact=True)
    if notes is not None:
        boxes = sorted((c for c in form.cells if abs(c.x0 - notes.x0) < 20 and c.y0 >= notes.y1 - 6
                        and c.x1 - c.x0 > 300), key=lambda c: c.y0)
        if boxes:
            out["fap-cell-prop-notes"] = form.text(boxes[0], lines=True)

    facility = label("facilityproposed")
    # the checklist starts a few lines above "Facility Proposed"
    proposal_top = facility.y0 - 200 if facility is not None else float("inf")
    # Document checklist: its names come from Master Data and may change, so the boxes are taken by their place - one column
    # of eleven boxes on the right, in the fixed order of the form.
    boxes = sorted((c for c in form.cells if c.x0 > PAGE_WIDTH * 0.6 and 40 < c.x1 - c.x0 < 140 and c.y0 >= proposal_top),
                   key=lambda c: c.y0)
    columns: List[List[Box]] = []
    for box in boxes:
        column = next((col for col in columns if abs(col[0].x0 - box.x0) < 10 and abs(col[0].x1 - box.x1) < 10), None)
        if column is None:
            columns.append([box])
        else:
            column.append(box)
    checklist = next((col for col in columns if len(col) >= len(DOCUMENT_ROWS)), None)
    if checklist is not None:
        for key, box in zip(DOCUMENT_ROWS, checklist):
            tick(f"doc-{key}", box)

    tick("fin-audited", form.left_of(label("auditedyesno")))

    remarks = [s for s in form.segments if _norm(s.text).startswith("keteranganremarks")]
    remarks.sort(key=lambda s: s.x0)
    for prefix, found in zip(("bs", "is"), remarks[:2]):
        for i, box in enumerate(form.row_right(found.cell, 3)):
            put(f"fin-{prefix}-yr-{i}", box)

    audited = label("auditedyesno")
    fin_top = audited.y0 if audited is not None else float("inf")
    labelled = [(c, _norm(" ".join(w.text for w in sorted((w for w in form.words if w.cell is c), key=lambda w: (round(w.cy / 12), w.x0)))))
                for c in {id(w.cell): w.cell for w in form.words if w.cell is not None}.values()]
    for key, needles in (("cur-asset", ("totalcurrentasset", "asetlancar")), ("noncur-asset", ("noncurrentasset", "asettetap")),
                         ("tot-asset", ("totalasettotal",)), ("cur-liab", ("jangkapendek",)), ("noncur-liab", ("jangkapanjang",)),
                         ("tot-liab-equity", ("liabilitasekuitas", "liabilitiesequity")),
                         ("tot-liab", ("totalliabilitastotal",)), ("equity", ("ekuitasequity",)), ("revenue", ("pendapatan",)),
                         ("gross-profit", ("labakotor",)), ("op-profit", ("labausaha",)), ("tax", ("pajaktax",)),
                         ("net-income", ("lababersih",))):
        hit = next((c for c, text in labelled if c.y0 > fin_top and any(n in text for n in needles)
                    and (key == "noncur-asset" or not (key == "cur-asset" and "noncurrent" in text))), None)
        for i, box in enumerate(form.row_right(hit, 3)):
            put(f"fin-{key}-{i}", box)

    signed = label("ditandatanganidebitur")
    under = form.below(signed.cell if signed else None, 2)
    put("sign-debtor-company", under[-1] if len(under) == 2 else None)
    return out


def expected_cells(extra_checkboxes: Optional[List[Dict[str, Any]]] = None) -> List[str]:
    keys = ["fapNumber", "applicationDate", "branchCode", "companyName", "companyAddress", "city", "province", "postalCode",
            "mainBusiness", "establishmentActNo", "establishmentDate", "experienceYears", "experienceMonths", "latestDeedNo",
            "latestDeedDate", "nib", "npwp", "phoneFax", "website", "email", "repaymentSource", "locationStatus", "picName",
            "phone", "position", "picEmail", "currentAddress", "picCity", "picProvince", "picPostalCode", "shareholderDeedRef",
            "custNew", "custExisting", "corporate", "commercial", "micro", "liugongUser", "purpose-business", "purpose-rehab",
            "purpose-expansion", "purpose-relocation", "purpose-working-cap", "seg-mining", "seg-agriculture", "seg-forestry",
            "seg-construction", "seg-oilgas", "seg-other", "role-consowner", "role-contractors", "role-subcont", "role-rental",
            "role-other", "ref-total-installment", "ref-comments", "prop-method", "prop-val", "prop-curr-choice", "prop-app-source",
            "prop-asset-tot-unit", "prop-notes", "fin-audited", "sign-debtor-company"]
    keys += [f"sh-{i}-{k}" for i in range(8) for k in ("name", "pos", "shares", "pct")]
    keys += [f"asset-{p}-{k}" for p in ("lg", "nlg", "tot") for k in ("he", "truck", "unit", "pct")]
    keys += [f"prop-asset-{p}-{k}" for p in ("lg", "nlg") for k in ("he", "truck", "unit")]
    keys += [f"proj-{i}-{k}" for i in range(7) for k in ("owner", "loc", "role", "status")]
    keys += [f"ref-{i}-{k}" for i in range(5) for k in ("bank", "currency", "credit", "installment", "year", "rate", "record", "status")]
    keys += [f"tc-{c}-{k}" for c in ("fl", "slb", "if") for k in ("purpose", "curr", "rate", "tenor", "payment", "dp" if c == "if" else "deposit")]
    keys += [f"doc-{k}" for k in DOCUMENT_ROWS]
    keys += [f"fin-{p}-yr-{i}" for p in ("bs", "is") for i in range(3)]
    keys += [f"fin-{k}-{i}" for i in range(3) for k in ("cur-asset", "noncur-asset", "tot-asset", "cur-liab", "noncur-liab",
                                                       "tot-liab", "equity", "tot-liab-equity", "revenue", "gross-profit",
                                                       "op-profit", "tax", "net-income")]
    base = [f"fap-cell-{k}" for k in keys]
    seen = set(base)
    for opt in (extra_checkboxes or []):
        pk = str(opt.get("param_key") or "").strip()
        if pk and pk not in seen:
            base.append(pk)
            seen.add(pk)
    return base


def read_fap_cells(path: Optional[Path], data: Optional[bytes] = None, filename: str = "", extra_checkboxes: Optional[List[Dict[str, Any]]] = None) -> Optional[Dict[str, Any]]:
    """{'cells': {cell id: value}, 'unread': [cell id], 'pages': n, 'scanned': bool}, or None when this is not a readable form."""
    pages, words = _load(path, data, filename)
    if not pages:
        return None
    scanned = not any(words)

    def attempt(pictures: List[np.ndarray]):
        found = Form([_even_light(p) for p in pictures] if scanned else pictures, [list(w) for w in words])
        read = _read_form(found, extra_checkboxes=extra_checkboxes)
        _log(f"pages={len(pictures)} scanned={found.scanned} cells={len(read)}/{len(expected_cells(extra_checkboxes))}")
        return found, read, len(read) >= MIN_FOUND and "fap-cell-companyName" in read

    form, cells, readable = attempt(pages)
    if not readable and scanned:  # upside down or strongly distorted: straighten with the empty form and read again
        form, cells, readable = attempt(_onto_master(pages))
    if not readable:
        return None
    unread = [key for key in expected_cells(extra_checkboxes) if key not in cells]
    return {"cells": cells, "unread": unread, "pages": len(pages), "scanned": form.scanned}
