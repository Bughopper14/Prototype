"""Document OCR pipeline, shared by the one-shot CLI (ocr_cli.py) and the long-lived worker (ocr_worker.py)."""
import json
import re
import sys
import time
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import limits  # first: it sets the image pixel limits that OpenCV reads when it is imported
from limits import DocumentTooLarge, check_pdf_document, check_pixels, scrub_paths

import cv2
import numpy as np

from extractors import (
    TesseractEngine,
    detect_document_type,
    extract_fap,
    extract_generic,
    extract_kitas,
    extract_ktp,
    extract_nib,
    extract_npwp,
    extract_passport,
)
from app.services.ocr_engine import OCREngine
from app.services.preprocessor import DocumentPreprocessor

Boxes = List[Dict[str, Any]]

DIGITAL_TEXT_MIN_LINES = 15  # a PDF with at least this many text lines is read directly, without OCR
MAX_IMAGE_SIDE = 1800  # larger images are scaled down: crisp enough for OCR and much faster
MAX_PDF_PAGES = {"nib": 2, "fap": 3}
DEFAULT_MAX_PDF_PAGES = 4
PDF_DPI = {"nib": 200.0, "fap": 160.0}
DEFAULT_PDF_DPI = 200.0


def _log(message: str) -> None:
    sys.stderr.write(f"[ocr] {message}\n")


# Milliseconds spent per stage of the document being read (reset for every document); process_document writes them as one line.
_TIMING: Dict[str, float] = {}
# what a refused scan read (boxes, markers, text), written with its [ocr-timing] line; cleared for every document
_REFUSED: Dict[str, Any] = {}
REFUSED_TEXT_MAX = 800


def _tick(stage: str, started: float) -> None:
    _TIMING[stage] = _TIMING.get(stage, 0.0) + (time.perf_counter() - started) * 1000


def _box_needs_spacing(text: str, min_alpha_run: int = 11) -> bool:
    """True only when a box shows glued words (camelCase boundary, colon without space, or long alpha run)."""
    s = str(text or "").strip()
    if not s:
        return False
    return bool(re.search(rf"[a-z][A-Z]|:[A-Za-z]|[A-Za-z]{{{min_alpha_run},}}", s))


def _respace_nib_boxes(gray: np.ndarray, boxes: Boxes) -> Boxes:
    """Splits NIB lines that came back without spaces at the visual word gaps; a line is only replaced when no character was lost or changed."""
    candidates = [(idx, dict(b)) for idx, b in enumerate(boxes) if _box_needs_spacing(b.get("text"), min_alpha_run=13)]
    if not candidates:
        return boxes
    squash = lambda text: re.sub(r"[\W_]", "", str(text or "")).lower()
    refined = DocumentPreprocessor.refine_ktp_box_spacing(gray, [b for _, b in candidates], OCREngine.get_engine())
    for (idx, _), new in zip(candidates, refined):
        box = boxes[idx]
        # the splitter also cuts numbers ("031 35571 81", "201 9"): digits are put back together
        text = re.sub(r"(?<=\d) (?=\d)", "", str(new.get("text") or ""))
        if " " in text and squash(text) == squash(box.get("text")):
            box["text"] = text
    return boxes


def _recover_nib_name(image: np.ndarray, boxes: Boxes) -> Boxes:
    """When the detector found the label "Nama Pelaku Usaha" but no text to its right, reads that strip of the page on its own."""
    label = next((b for b in boxes if re.search(r"nama\s*(?:pelaku\s*usaha|perusahaan|perseroan)", str(b.get("text") or ""), re.IGNORECASE)), None)
    if not label or re.search(r"nama\s*(?:pelaku\s*usaha|perusahaan|perseroan)\s*[:：]?\s*\S{4,}", str(label.get("text") or ""), re.IGNORECASE):
        return boxes
    h, w = image.shape[:2]
    yc = (label["y_min"] + label["y_max"]) / 2
    same_row = max(8, (label["y_max"] - label["y_min"]) * 0.5)
    if any(b is not label and abs((b["y_min"] + b["y_max"]) / 2 - yc) < same_row and b["x_min"] >= label["x_max"] - 20 for b in boxes):
        return boxes
    row_h = label["y_max"] - label["y_min"]
    # the detector is sensitive to how much of the neighbouring rows it sees: try a few windows until the row of the label gives text
    found: list = []
    for factor in (0.6, 1.0, 1.5, 0.3, 2.0):
        pad = int(max(6, row_h * factor))
        x1, y1, y2 = int(label["x_max"]) + 4, max(0, int(label["y_min"]) - pad), min(h, int(label["y_max"]) + pad)
        strip = image[y1:y2, x1:w]
        if strip.size == 0:
            continue
        row_y = yc - y1
        found = [b for b in OCREngine.process_image(strip, use_cls=False) if abs((b["y_min"] + b["y_max"]) / 2 - row_y) < row_h * 0.6]
        if found:
            break
    if not found:
        return boxes
    found.sort(key=lambda b: b["x_min"])
    text = " ".join(str(b.get("text") or "").strip() for b in found).strip()
    if len(text) < 4:
        return boxes
    boxes.append({**found[0], "text": text, "x_min": x1 + found[0]["x_min"], "x_max": x1 + found[-1]["x_max"], "y_min": label["y_min"], "y_max": label["y_max"], "confidence": float(found[0].get("confidence") or 0.5)})
    return boxes


def _has_nik_14_16(boxes: Boxes) -> bool:
    for b in boxes:
        raw_txt = str(b.get("text") or "").strip()
        # Require at least 12 actual digits and skip date/label prose so only real NIK candidates qualify
        if len(re.sub(r"\D", "", raw_txt)) < 12 or re.search(r"lahir|tempa|berlaku|tcunpa", raw_txt, re.IGNORECASE):
            continue
        txt = raw_txt.upper()
        for old, new in (("O", "0"), ("D", "0"), ("I", "1"), ("L", "1"), ("B", "8"), ("S", "5"), ("Z", "2")):
            txt = txt.replace(old, new)
        digits = re.sub(r"\D", "", txt)
        if 14 <= len(digits) <= 18:
            return True
    return False


def _respace_npwp_boxes(gray: np.ndarray, boxes: Boxes) -> Boxes:
    """Splits glued NPWP text lines (name/address) while leaving NPWP/NIK/date numbers untouched."""
    squash = lambda text: re.sub(r"[\W_]", "", str(text or "")).lower()
    engine = OCREngine.get_engine()
    recognizer = (getattr(engine, "text_rec", None) or getattr(engine, "text_recognizer", None)) if engine else None
    h, w = gray.shape[:2]

    crop_items: List[Tuple[int, str, np.ndarray]] = []
    targets = []
    indices = []
    for idx, b in enumerate(boxes):
        txt = str(b.get("text") or "").strip()
        if re.search(r"\d{2}[.\s]?\d{3}[.\s]?\d{3}|nik\b.*\d{10}|terdaftar|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}", txt, re.I):
            continue
        if re.search(r"^(?:kementerian\s+keuangan|direktorat\s+jenderal)", txt, re.I) and " " in txt:
            continue
        has_glued = (" " not in txt and len(re.sub(r"[^A-Za-z]", "", txt)) >= 10) or bool(re.search(r"[A-Za-z]{13,}", txt))
        if not has_glued:
            continue

        # Upscale low-res/small crops (Lanczos 2-3x + unsharp) so the line recognizer sees inter-word gaps naturally.
        if recognizer is not None:
            x1, y1 = max(0, int(b.get("x_min", 0)) - 2), max(0, int(b.get("y_min", 0)) - 2)
            x2, y2 = min(w, int(b.get("x_max", 0)) + 2), min(h, int(b.get("y_max", 0)) + 2)
            roi = gray[y1:y2, x1:x2]
            if roi.size > 0 and roi.shape[0] >= 5 and roi.shape[1] >= 16:
                scale = 3 if roi.shape[0] < 36 else 2
                up = cv2.resize(roi, (0, 0), fx=scale, fy=scale, interpolation=cv2.INTER_LANCZOS4)
                blur = cv2.GaussianBlur(up, (0, 0), 1.2)
                sharp = cv2.addWeighted(up, 1.5, blur, -0.5, 0)
                pad = cv2.copyMakeBorder(sharp, 12, 12, 16, 16, cv2.BORDER_CONSTANT, value=255)
                crop_items.append((idx, txt, cv2.cvtColor(pad, cv2.COLOR_GRAY2BGR)))
                continue

        if " " not in txt:
            targets.append(dict(b))
            indices.append(idx)

    if crop_items and recognizer is not None:
        prev_b = getattr(recognizer, "rec_batch_num", 6)
        recognizer.rec_batch_num = 1
        try:
            rec_res, _ = recognizer([item[2] for item in crop_items])
        finally:
            recognizer.rec_batch_num = prev_b
        for (idx, txt, _), rec in zip(crop_items, rec_res or []):
            cand_raw = rec[0] if rec else ""
            cand = re.sub(r"\s+", " ", str(cand_raw)).strip() if cand_raw else ""
            if cand and cand.count(" ") > txt.count(" ") and squash(cand) == squash(txt):
                boxes[idx]["text"] = cand
            elif " " not in txt:
                targets.append(dict(boxes[idx]))
                indices.append(idx)

    if not targets:
        return boxes
    refined = DocumentPreprocessor.refine_ktp_box_spacing(gray, targets, engine)
    for orig_idx, new in zip(indices, refined):
        text = re.sub(r"(?<=\d) (?=\d)", "", str(new.get("text") or ""))
        if " " in text and squash(text) == squash(boxes[orig_idx].get("text")):
            boxes[orig_idx]["text"] = text
    return boxes


def _ocr_image(image: np.ndarray, doc_type: str = "") -> Tuple[Boxes, np.ndarray]:
    started = time.perf_counter()
    try:
        return _ocr_image_untimed(image, doc_type)
    finally:
        _tick("ocr", started)


def _needs_orientation_retry(doc_type: str, boxes: Boxes) -> bool:
    if not boxes:
        return True
    confs = [float(b.get("confidence") or 0.0) for b in boxes if isinstance(b.get("confidence"), (int, float))]
    avg_c = (sum(confs) / len(confs)) if confs else 0.0
    if doc_type == "npwp":
        joined = " ".join(str(b.get("text") or "").upper() for b in boxes)
        if any(k in joined for k in ("NPWP", "PAJAK", "TERDAFTAR", "KEUANGAN")):
            return False
        return len(boxes) < 3 or avg_c < 0.78
    if doc_type in ("passport", "kitas"):
        return len(boxes) < 4 or avg_c < 0.72
    return False


# A KTP read well gives about 30 text boxes; a clean pass with fewer than this lost most of the card.
KTP_MIN_CLEAN_BOXES = 8


def _ocr_image_untimed(image: np.ndarray, doc_type: str = "") -> Tuple[Boxes, np.ndarray]:
    """RapidOCR with use_cls=False fast path; falls back to auto-orientation/clean/raw only when needed."""
    if doc_type == "ktp":
        ih, iw = image.shape[:2]
        fast_nocls = lambda im: OCREngine.process_image(im, use_cls=False)
        clean_bgr = None
        clean_gray = None
        boxes: Boxes = []
        # Fast single-pass path for already-upright landscape KTP images
        if iw >= ih * 1.1:
            clean_bgr, clean_gray, _ = DocumentPreprocessor.enhance_ktp_for_ocr(image)
            boxes = fast_nocls(clean_bgr)
            if boxes and len(boxes) >= KTP_MIN_CLEAN_BOXES and _has_nik_14_16(boxes) and DocumentPreprocessor.is_ktp_upright(clean_bgr, boxes):
                boxes = DocumentPreprocessor.refine_ktp_box_spacing(clean_gray, boxes, OCREngine.get_engine())
                return boxes, clean_bgr

        oriented, ang = DocumentPreprocessor.orient_ktp_image(image, fast_nocls)
        if ang == 0 and clean_bgr is not None and clean_gray is not None:
            work_bgr, work_gray = clean_bgr, clean_gray
        else:
            work_bgr, work_gray, _ = DocumentPreprocessor.enhance_ktp_for_ocr(oriented)
            boxes = fast_nocls(work_bgr)
        if boxes:
            boxes = DocumentPreprocessor.refine_ktp_box_spacing(
                work_gray, boxes, OCREngine.get_engine()
            )
        # B&W/CamScanner PDFs can lose thin digits under cyan stripe cleaning: fall back or inject raw NIK when clean pass misses it.
        # Small photos (a 250 px thumbnail) lose most words in the clean pass while the NIK survives: few boxes also try the raw read.
        if not boxes or not _has_nik_14_16(boxes) or len(boxes) < KTP_MIN_CLEAN_BOXES:
            raw_boxes = fast_nocls(oriented)
            if raw_boxes:
                raw_gray = cv2.cvtColor(oriented, cv2.COLOR_BGR2GRAY) if oriented.ndim == 3 else oriented
                raw_boxes = DocumentPreprocessor.refine_ktp_box_spacing(raw_gray, raw_boxes, OCREngine.get_engine())
                if not boxes or len(boxes) < 8 or len(raw_boxes) > len(boxes) + 4:
                    if not boxes or _has_nik_14_16(raw_boxes):
                        return raw_boxes, oriented
                elif _has_nik_14_16(raw_boxes):
                    nik_boxes = [rb for rb in raw_boxes if _has_nik_14_16([rb])]
                    for nb in nik_boxes:
                        nb_yc = (nb["y_min"] + nb["y_max"]) / 2
                        boxes = [
                            cb for cb in boxes
                            if not (abs((cb["y_min"] + cb["y_max"]) / 2 - nb_yc) < 25 and cb.get("x_min", 0) >= nb.get("x_min", 0) - 80 and not re.search(r"nik", str(cb.get("text") or ""), re.I))
                        ]
                        boxes.append(nb)
        if not boxes:
            boxes = TesseractEngine.process_image(work_bgr)
        return boxes, work_bgr

    rec_batch = 1 if doc_type == "nib" else 6
    boxes = OCREngine.process_image(image, use_cls=False, rec_batch_num=rec_batch)
    work_img = image
    if _needs_orientation_retry(doc_type, boxes):
        oriented, deg = DocumentPreprocessor.auto_orient_image(image)
        if deg != 0 or not boxes:
            re_boxes = OCREngine.process_image(oriented, use_cls=False, rec_batch_num=rec_batch)
            if re_boxes and (deg != 0 or not boxes):
                boxes = re_boxes
                work_img = oriented
    if doc_type == "nib" and boxes:
        # the recognizer often returns the lines of a scanned NIB without spaces: split them at the visual word gaps
        try:
            gray = cv2.cvtColor(work_img, cv2.COLOR_BGR2GRAY) if work_img.ndim == 3 else work_img
            boxes = _respace_nib_boxes(gray, boxes)
            boxes = _recover_nib_name(work_img, boxes)
        except Exception as error:
            _log(f"NIB spacing/name recovery skipped: {error}")
    elif doc_type == "npwp" and boxes:
        try:
            gray = cv2.cvtColor(work_img, cv2.COLOR_BGR2GRAY) if work_img.ndim == 3 else work_img
            boxes = _respace_npwp_boxes(gray, boxes)
        except Exception as error:
            _log(f"NPWP spacing recovery skipped: {error}")
    if not boxes:
        boxes = TesseractEngine.process_image(image)
        work_img = image
    return boxes, work_img


def _digital_text_boxes(pdf) -> Boxes:
    boxes: Boxes = []
    for index, page in enumerate(pdf):
        for block in page.get_text("blocks"):
            text = block[4].strip() if len(block) > 4 else ""
            for line in text.split("\n"):
                line = line.strip()
                if line:
                    boxes.append({
                        "text": line,
                        "confidence": 1.0,
                        "page": index + 1,
                        "page_width": int(page.rect.width),
                        "page_height": int(page.rect.height),
                        "box": [int(block[0]), int(block[1]), int(block[2]), int(block[3])],
                    })
    return boxes


def _read_pdf(path: Optional[Path], doc_type: str, data: Optional[bytes] = None, name: str = "") -> Tuple[Boxes, int]:
    import pymupdf

    name = name or (path.name if path else "")
    pdf = pymupdf.open(stream=data, filetype="pdf") if data is not None else pymupdf.open(str(path))
    try:
        check_pdf_document(pdf)  # before any text is walked or page rendered
        page_count = len(pdf)
        digital = _digital_text_boxes(pdf)
        if len(digital) >= DIGITAL_TEXT_MIN_LINES and doc_type != "ktp":
            return digital, page_count

        kind = "nib" if doc_type == "nib" or "nib" in name.lower() else (
            "fap" if doc_type == "fap" or "fap" in name.lower() else doc_type)
        zoom = PDF_DPI.get(kind, DEFAULT_PDF_DPI) / 72.0
        matrix = pymupdf.Matrix(zoom, zoom)
        boxes: Boxes = []
        for index in range(min(page_count, MAX_PDF_PAGES.get(kind, DEFAULT_MAX_PDF_PAGES))):
            page_rect = pdf[index].rect
            check_pixels(page_rect.width, page_rect.height, zoom)  # refuse before the pixmap is allocated
            rendered = time.perf_counter()
            pixmap = pdf[index].get_pixmap(matrix=matrix, alpha=False)
            rgb = np.frombuffer(pixmap.samples, dtype=np.uint8).reshape(pixmap.h, pixmap.w, pixmap.n)
            _tick("render", rendered)
            page_boxes, work_img = _ocr_image(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), doc_type=doc_type)
            wh, ww = work_img.shape[:2]
            for box in page_boxes:
                box.update(page=index + 1, page_width=ww, page_height=wh)
            boxes.extend(page_boxes)
            # NIB: the first page already carries the 13-digit number and the company identity
            if kind == "nib" and re.search(r"\b\d{13}\b", " ".join(b.get("text") or "" for b in page_boxes)):
                break
        return boxes, page_count
    finally:
        pdf.close()


def _precheck_pdf(path: Optional[Path], data: Optional[bytes]) -> None:
    import pymupdf

    try:
        pdf = pymupdf.open(stream=data, filetype="pdf") if data is not None else pymupdf.open(str(path))
    except Exception:
        return  # not readable as a PDF: the normal readers report it
    try:
        check_pdf_document(pdf)
    finally:
        pdf.close()


def _read_image(
    path: Optional[Path],
    doc_type: str = "",
    data: Optional[bytes] = None,
    name: Optional[str] = None,
    suppress_watermark: bool = False,
) -> Tuple[Boxes, int]:
    image, page_count = DocumentPreprocessor.load_document(path, data, name)
    height, width = image.shape[:2]
    if max(height, width) > MAX_IMAGE_SIDE:
        scale = MAX_IMAGE_SIDE / max(height, width)
        image = cv2.resize(image, (int(width * scale), int(height * scale)), interpolation=cv2.INTER_AREA)
        height, width = image.shape[:2]

    if suppress_watermark and len(image.shape) == 3 and image.shape[2] >= 3:
        # Red channel suppresses pink/red watermarks and stamps while keeping dark ink crisp;
        # normalizing width to ~1024px matches RapidOCR det's sweet spot for medium-bold card fonts.
        red_ch = image[:, :, 2]
        if max(height, width) > 1024:
            s2 = 1024.0 / max(height, width)
            red_ch = cv2.resize(red_ch, (int(width * s2), int(height * s2)), interpolation=cv2.INTER_AREA)
        image = cv2.cvtColor(red_ch, cv2.COLOR_GRAY2BGR)

    boxes, work_img = _ocr_image(image, doc_type=doc_type)
    height, width = work_img.shape[:2]
    for box in boxes:
        box.update(page=1, page_width=width, page_height=height)
    return boxes, page_count


def _resolve_type(doc_type: str, boxes: Boxes, filename: str) -> str:
    if doc_type not in ("auto", "none", ""):
        return doc_type
    text = " ".join(b.get("text") or "" for b in boxes)
    if "fap" in filename.lower() or re.search(
            r"financing\s+application\s+form|\bfap\b|tujuan\s+pembiayaan|fap\s+intake", text, re.IGNORECASE):
        return "fap"
    detected = detect_document_type(boxes, filename)
    return detected.value if hasattr(detected, "value") else str(detected).lower()


# OCR drops spaces and misreads letters ("ljin" for "Ijin"), so markers are matched on the text with
# everything but letters/digits removed. Only markers that cannot appear on the other document are used.
KITAS_MARKERS = ("KITAS", "KITAP", "TINGGALTERBATAS", "TINGGALTETAP", "NIORA", "LIMITEDSTAY", "STAYPERMIT")
PASSPORT_MARKERS = ("PASSPORT", "PASPOR", "PASSEPORT")
# Blurry photos garble the words ("Terbatex", "Penmit Card"): these count when most of the word survives
KITAS_FUZZY_MARKERS = (("TERBATAS", 6), ("PERMITCARD", 7))
# Passport MRZ line 1 ("P<CHN...<<"), also read with the first "<" as "O"/"0"
PASSPORT_MRZ = re.compile(r"P[<O0][A-Z]{3}[A-Z]*<<|<{6,}")


NPWP_NUMBER_RE = re.compile(r"\b\d{2}[.,]\d{3}[.,]\d{3}[.,]\d[-.]\d{3}[.,]\d{3}\b")


def _longest_common(text: str, word: str) -> int:
    return SequenceMatcher(None, text, word, autojunk=False).find_longest_match(0, len(text), 0, len(word)).size


COMPANY_NPWP_ENTITY_RE = re.compile(
    r"(?:^|[\s.,/\-(])(?:"
    r"P\.?\s*T\.?|C\.?\s*V\.?|U\.?\s*D\.?|F\.?\s*A\.?|P\.?\s*D\.?|P\.?\s*J\.?|"
    r"TBK|PERSERO|PERSERODA|PERUMDA|PERUM|YAYASAN|KOPERASI|FIRMA|PERSEKUTUAN|"
    r"BUMD|BUMN|BUMDES|BUT|"
    r"CORP(?:ORATION)?|INC(?:ORPORATED)?|LTD|LIMITED|LLC|LLP|PLC|GMBH|"
    r"PTE|SDN|BHD|HOLDINGS?|GROUP"
    r")(?:$|[\s.,/\-)])",
    re.IGNORECASE,
)


def _has_company_entity(name: Optional[str]) -> bool:
    s = str(name or "").strip()
    if not s:
        return False
    if not COMPANY_NPWP_ENTITY_RE.search(s):
        return False
    # Entity prefix/suffix (PT, CV, etc.) must be accompanied by a company name (reduces false positives).
    return len(re.findall(r"[A-Za-z]{2,}", s)) >= 2


def _wrong_document(
    kind: str, boxes: Boxes, sub_type: str = "", preextracted: Optional[Dict[str, Any]] = None
) -> str:
    """Returns a mismatch tag when the scan clearly is not or is the wrong document for the upload target.

    - NIB uploads must carry NIB wording ("Nomor Induk Berusaha").
    - Company NPWP ("NPWPUSAHA") uploads must carry NPWP wording, not be a NIB/FAP form, and carry a
      corporate/entity indicator (e.g. PT, CV, UD, Yayasan, Koperasi, Corp, Ltd, Tbk) without a personal NIK.
    - Stakeholder/personal NPWP uploads must carry NPWP wording without a corporate/entity indicator.
    - KTP uploads must carry a NIK label + 14-18 digit NIK number and not be NPWP/NIB/Passport/KITAS/FAP.
    - Passport uploads must carry PASSPORT/PASPOR/MRZ markers (and not be KITAS).
    - KITAS uploads must carry KITAS/Kartu Ijin|Izin Tinggal Terbatas/NIORA markers (and not be Passport/NIB/NPWP)."""
    m = _document_markers(boxes)
    is_nib, is_fap, has_npwp_marker, has_kitas, has_passport = m["nib"], m["fap"], m["npwp_words"], m["kitas"], m["passport"]

    if kind == "nib":
        return "" if is_nib else "not_nib"

    if kind == "ktp":
        if is_nib or is_fap or has_npwp_marker or has_kitas or has_passport:
            return "not_ktp"
        return "" if (m["nik_label"] and m["nik_number"]) else "not_ktp"

    return _wrong_document_rest(kind, boxes, sub_type, m, preextracted=preextracted)


def _document_markers(boxes: Boxes) -> Dict[str, bool]:
    """What the text of a scan carries, as the document checks see it (also written to the log when a scan is refused)."""
    text = " ".join(str(b.get("text") or "") for b in boxes).upper()
    squashed = re.sub(r"[^A-Z0-9<]", "", text)
    alpha_squashed = squashed.replace("0", "O")

    is_nib = (
        "NOMORINDUKBERUSAHA" in alpha_squashed
        or _longest_common(alpha_squashed, "NOMORINDUKBERUSAHA") >= 15
        or ("INDUKBERUSAHA" in alpha_squashed and "PERIZINAN" in alpha_squashed)
    )
    is_fap = "FORMULIRAPLIKASIPEMBIAYAAN" in alpha_squashed or "FINANCINGAPPLICATIONFORM" in alpha_squashed
    has_npwp_marker = (
        "NPWP" in alpha_squashed
        or "NOMORPOKOKWAJIBPAJAK" in alpha_squashed
        or "DIREKTORATJENDERALPAJAK" in alpha_squashed
        or "WAJIBPAJAK" in alpha_squashed
        # small or blurred cards: the word misread ("NPVP", "NPWF") or only the number in its NPWP form 99.999.999.9-999.999
        or bool(re.search(r"\bNP[WV][PF]\b", text))
        or bool(NPWP_NUMBER_RE.search(text))
    )
    # Guard KITAS fuzzy matches ("TERBATAS") against NIB ("Perseroan Terbatas") / NPWP / FAP documents
    has_kitas = (not is_nib and not is_fap and not has_npwp_marker) and (
        any(m in squashed for m in KITAS_MARKERS)
        or "TINGGALTERBATAS" in alpha_squashed
        or "KARTUIJINTINGGALTERBATAS" in alpha_squashed
        or "KARTUTJINTINGGALTERBATAS" in alpha_squashed
        or "KARTULINTINGGALTERBATAS" in alpha_squashed
        or any(_longest_common(squashed, word) >= need for word, need in KITAS_FUZZY_MARKERS)
    )
    has_passport = (
        any(m in squashed for m in PASSPORT_MARKERS)
        or bool(re.search(r"PASS?P[O0A][AR]T", squashed))
        or bool(PASSPORT_MRZ.search(squashed))
    )
    return {
        "nib": is_nib,
        "fap": is_fap,
        "npwp_words": has_npwp_marker,
        "kitas": has_kitas,
        "passport": has_passport,
        "nik_label": bool(re.search(r"(?<![A-Z])(?:N[I1LT!|]K|M[I1L]K)(?:\s*[:?.：\-]*\s*\d{6,}|\b)", text)),
        "nik_number": _has_nik_14_16(boxes),
    }


def _wrong_document_rest(
    kind: str,
    boxes: Boxes,
    sub_type: str,
    m: Dict[str, bool],
    preextracted: Optional[Dict[str, Any]] = None,
) -> str:
    """The checks of _wrong_document for NPWP, passport and KITAS."""
    is_nib, is_fap, has_npwp_marker, has_kitas, has_passport = m["nib"], m["fap"], m["npwp_words"], m["kitas"], m["passport"]
    if kind == "npwp":
        sub = sub_type.upper()
        is_company_target = sub == "NPWPUSAHA"
        is_personal_target = sub in ("NPWPSTAKEHOLDER", "NPWP", "NPWP_STAKEHOLDER", "NPWPPRIBADI")
        if not (has_npwp_marker and not is_nib and not is_fap):
            if is_company_target:
                return "not_npwp_usaha"
            if is_personal_target:
                return "not_npwp_stakeholder"
            return "not_npwp"
        if not (is_company_target or is_personal_target):
            return ""
        norm_boxes = []
        for idx, b in enumerate(boxes):
            nb = dict(b)
            if "y_min" not in nb and isinstance(nb.get("box"), (list, tuple)) and len(nb["box"]) == 4:
                nb.update(x_min=nb["box"][0], y_min=nb["box"][1], x_max=nb["box"][2], y_max=nb["box"][3])
            nb.setdefault("x_min", 0.0)
            nb.setdefault("y_min", float(idx))
            norm_boxes.append(nb)
        parsed_npwp, _ = extract_npwp(norm_boxes)
        if preextracted is not None:
            preextracted["npwp"] = parsed_npwp
        if is_company_target:
            if parsed_npwp.nik:
                return "personal_npwp"
            nama_val = (parsed_npwp.nama or "").strip()
            if not nama_val or re.match(r"^(?:NPWP|NITKU|\d)", nama_val, re.IGNORECASE):
                return "unreadable_npwp_name"
            if not _has_company_entity(nama_val):
                return "personal_npwp"
        if is_personal_target and _has_company_entity(parsed_npwp.nama):
            return "company_npwp"
        return ""

    if kind == "passport":
        if has_kitas:
            return "kitas"
        return "" if has_passport else "not_passport"

    if kind == "kitas":
        if has_passport and not has_kitas:
            return "passport"
        return "" if has_kitas else "not_kitas"

    return ""


def _dump(model: Any) -> Dict[str, Any]:
    return model.model_dump() if hasattr(model, "model_dump") else dict(model)


def _extract(
    kind: str, boxes: Boxes, path: Optional[Path], preextracted: Optional[Dict[str, Any]] = None
) -> Tuple[str, Dict[str, Any]]:
    if kind != "nib":
        # the text lines of a digital PDF only carry their block as "box": the extractors read x_min / y_max (a NIB uploaded as a KITAS used to crash on it)
        for i, b in enumerate(boxes):
            if "y_max" not in b and isinstance(b.get("box"), (list, tuple)) and len(b["box"]) == 4:
                b.update(x_min=b["box"][0], y_min=b["box"][1], x_max=b["box"][2], y_max=b["box"][3])
            b.setdefault("id", i)
    if kind == "fap":
        return "fap", {}
    if kind == "ktp":
        return "ktp", extract_ktp(boxes)[0]
    if kind == "nib":
        return "nib", extract_nib(boxes)[0]
    if kind == "npwp":
        npwp_model = preextracted.get("npwp") if preextracted else None
        data = _dump(npwp_model if npwp_model is not None else extract_npwp(boxes)[0])
        data.pop("raw_npwp", None)  # the digits of npwp_number again
        return "npwp", data
    if kind == "passport":
        return "passport", _dump(extract_passport(boxes)[0])
    if kind == "kitas":
        return "kitas", _dump(extract_kitas(boxes)[0])
    return "generic", _dump(extract_generic(boxes)[0])


def process_document(file_path: Optional[str], doc_type: str = "auto", data: Optional[bytes] = None, name: Optional[str] = None, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Reads one document and writes one `[ocr-timing]` line (JSON) to stderr: where the time went (render, OCR, the rest) and how it ended.
    The API forwards that line to its log."""
    _TIMING.clear()
    _REFUSED.clear()
    started = time.perf_counter()
    result: Dict[str, Any] = {}
    failure = ""
    try:
        result = _process_document(file_path, doc_type, data, name, options=options)
        return result
    except Exception as error:
        failure = scrub_paths(error)
        raise
    finally:
        total = (time.perf_counter() - started) * 1000
        ocr, render = _TIMING.get("ocr", 0.0), _TIMING.get("render", 0.0)
        sys.stderr.write("[ocr-timing] " + json.dumps({
            "type": result.get("doc_type") or doc_type,
            "file": Path(name or file_path or "").name,
            "status": result.get("status") or "error",
            "pages": result.get("page_count"),
            "boxes": (result.get("quality") or {}).get("box_count"),
            "total_ms": round(total),
            "ocr_ms": round(ocr),
            "render_ms": round(render),
            "other_ms": round(max(0.0, total - ocr - render)),
            "error": failure or result.get("error") or "",
            **({"refused": {"mismatch": result.get("type_mismatch"), **_REFUSED}} if _REFUSED else {}),
        }, ensure_ascii=False) + "\n")
        sys.stderr.flush()


# The messages of PyMuPDF and Pillow for a file that cannot be opened (the server maps them in toOcrProblem).
_UNREADABLE = re.compile(r"failed to open|cannot open broken|broken document|no objects found|filedataerror|cannot identify image|closed or encrypted|password", re.I)


def _process_preanalysis(path: Optional[Path], data: Optional[bytes], filename: str, quick: bool = False) -> Dict[str, Any]:
    """Pre-analysis document: one clean token stream (see extractors/preanalysis.py). Result {status:'ok', data:{pages,tokens,sections,images,labels,quality}}."""
    from extractors import preanalysis as pa

    size = len(data) if data is not None else path.stat().st_size
    if size > pa.MAX_BYTES:
        raise DocumentTooLarge(f"The file is {size / 1048576:.0f} MB. The most allowed is {pa.MAX_BYTES // 1048576} MB.")
    if Path(filename).suffix.lower() not in (".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp", ".webp"):
        raise ValueError("The file must be a PDF or an image (PNG, JPG, TIFF).")
    result = pa.read_document(str(path) if path else None, data=data, name=filename, max_pages=pa.MAX_PAGES, first_only=quick)
    # quick: a scanned file was only read on page 1 (a digital PDF is always read whole, its text costs nothing)
    # (a scanned file of one page was read whole: it gets the full check, so the upload refuses what the background read would refuse too)
    partial = quick and result["source"] == "ocr" and result.get("pages", 0) > 1
    if not (pa.is_preanalysis_first_page(result) if partial else pa.is_preanalysis(result)):
        return {"status": "wrong_document", "doc_type": "preanalysis", "type_mismatch": "not_preanalysis", "filename": filename,
                "page_count": result.get("pages", 0), "data": {},
                "error": "The uploaded document is not a Pre-analysis document. Upload the signed Pre-analysis document."}
    return {"status": "ok", "doc_type": "preanalysis", "filename": filename, "page_count": result["pages"], "data": {} if partial else result}


def _process_document(file_path: Optional[str], doc_type: str = "auto", data: Optional[bytes] = None, name: Optional[str] = None, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Reads one document, from a file (`file_path`) or from its bytes (`data` with its `name`: nothing is written to disk), and returns
    {status, doc_type, filename, page_count, data}. Raises on failure."""
    if data is not None:
        path = None
        filename = Path(name or "document").name
    else:
        path = Path(file_path)
        if not path.exists():
            raise FileNotFoundError("File not found")
        filename = path.name

    doc_type = (doc_type or "auto").strip().lower()

    if Path(filename).suffix.lower() == ".pdf":
        _precheck_pdf(path, data)  # the FAP path and the PDF path both read the pages: refuse a huge PDF once, up front
    else:
        import io as _io

        limits.check_image_bytes(_io.BytesIO(data) if data is not None else str(path))

    if doc_type == "preanalysis":
        return _process_preanalysis(path, data, filename, bool((options or {}).get("quick")))

    # For FAP forms, align to the master template and read each ROI cell.
    # If alignment fails, reject cleanly as wrong_document (not a standard FAP form).
    if doc_type == "fap":
        try:
            aligned = extract_fap(path, data=data, filename=filename, extra_checkboxes=(options or {}).get("checkboxes"))
            if aligned is not None:
                fap_data, aligned_pages = aligned
                return {
                    "status": "success",
                    "doc_type": "fap",
                    "filename": filename,
                    "page_count": aligned_pages,
                    "data": fap_data,
                }
        except DocumentTooLarge:
            raise
        except Exception as error:
            # a file that cannot be opened at all (cut off, broken, password-protected) is not "not a FAP": the server says it could not be read
            if _UNREADABLE.search(str(error)):
                raise
            _log(f"FAP template alignment error: {scrub_paths(error)}")
        return {
            "status": "wrong_document",
            "doc_type": "fap",
            "type_mismatch": "not_fap",
            "filename": filename,
            "page_count": 0,
            "error": "The uploaded document is not a FAP (Financing Application Form). Upload the correct FAP document.",
            "data": {},
        }

    boxes: Boxes = []
    page_count = 1
    is_pdf = Path(filename).suffix.lower() == ".pdf"
    if is_pdf:
        try:
            boxes, page_count = _read_pdf(path, doc_type, data, filename)
        except DocumentTooLarge:
            raise
        except Exception as error:
            if _UNREADABLE.search(str(error)):
                raise
            _log(f"PDF extraction note: {scrub_paths(error)}")
    elif not boxes:
        boxes, page_count = _read_image(path, doc_type, data, filename)

    sub_type = str((options or {}).get("sub_type") or "").strip().upper()
    preextracted: Dict[str, Any] = {}
    wrong = _wrong_document(doc_type, boxes, sub_type=sub_type, preextracted=preextracted)
    if (
        wrong in ("unreadable_npwp_name", "personal_npwp")
        and doc_type == "npwp"
        and Path(filename).suffix.lower() != ".pdf"
    ):
        try:
            retry_boxes, _ = _read_image(path, doc_type, data, filename, suppress_watermark=True)
            retry_preextracted: Dict[str, Any] = {}
            retry_wrong = _wrong_document(doc_type, retry_boxes, sub_type=sub_type, preextracted=retry_preextracted)
            if not retry_wrong:
                boxes = retry_boxes
                wrong = ""
                preextracted = retry_preextracted
        except Exception as error:
            _log(f"NPWP watermark-suppress retry note: {scrub_paths(error)}")
    if wrong:
        err_map = {
            "not_nib": "The uploaded file is not a valid NIB document. Please upload an official NIB document.",
            "not_npwp_usaha": "The uploaded file is not a valid Company NPWP document. Please upload the company NPWP document.",
            "personal_npwp": "This looks like a personal NPWP. Please upload the Company NPWP document.",
            "unreadable_npwp_name": "Could not read the taxpayer / company name clearly from the NPWP document. Please upload a clearer Company NPWP document.",
            "not_npwp_stakeholder": "The uploaded file is not a valid Personal NPWP document. Please upload a Personal NPWP document.",
            "not_npwp": "The uploaded file is not a valid NPWP document. Please upload an official NPWP document.",
            "company_npwp": "This looks like a Company NPWP. Please upload a Personal NPWP document.",
            "not_ktp": "The uploaded file is not a valid KTP document. Please upload an official KTP document.",
            "not_passport": "The uploaded file is not a valid Passport document. Please upload an official Passport document.",
            "not_kitas": "The uploaded file is not a valid KITAS document. Please upload an official KITAS document.",
        }
        err_msg = err_map.get(wrong)
        # for the log only (never sent to the screen): what was read and which markers the checks found, so a refusal can be explained
        _REFUSED.update(
            boxes=len(boxes),
            markers={k: v for k, v in _document_markers(boxes).items()},
            # " ~ " between the boxes: the log columns are split by "|"
            text=" ~ ".join(str(b.get("text") or "").replace("\n", " ").replace("|", "/") for b in boxes)[:REFUSED_TEXT_MAX],
        )
        return {
            "status": "wrong_document",
            "doc_type": doc_type,
            "type_mismatch": wrong,
            "filename": filename,
            "page_count": page_count,
            "data": {},
            **({"error": err_msg} if err_msg else {}),
        }

    detected, data = _extract(_resolve_type(doc_type, boxes, filename), boxes, path, preextracted=preextracted)
    confidences = [float(b["confidence"]) for b in boxes if isinstance(b.get("confidence"), (int, float))]
    avg_conf = round(sum(confidences) / len(confidences), 4) if confidences else None
    return {
        "status": "success",
        "doc_type": detected,
        "filename": filename,
        "page_count": page_count,
        "data": data,
        "quality": {
            "box_count": len(boxes),
            "avg_confidence": avg_conf,
        },
    }
