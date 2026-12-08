import re
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
from limits import check_image_bytes, check_pdf_document, check_pixels
import cv2
import pymupdf as fitz
import numpy as np
from PIL import Image
from pathlib import Path
from typing import Tuple, List, Optional, Dict, Any, Callable

class DocumentPreprocessor:
    """Preprocesses documents (PDF or images) for optimal OCR quality."""

    @staticmethod
    def load_document(file_path: Optional[Path], data: Optional[bytes] = None, name: Optional[str] = None) -> Tuple[np.ndarray, int]:
        """
        Loads document from a path, or from its bytes (`data`, then `name` gives the extension). If PDF, renders first page at 300 DPI.
        Returns: (numpy image in BGR format, total page count)
        """
        file_ext = Path(name).suffix.lower() if name else file_path.suffix.lower()
        if file_ext == ".pdf":
            doc = fitz.open(stream=data, filetype="pdf") if data is not None else fitz.open(str(file_path))
            try:
                check_pdf_document(doc)
            except Exception:
                doc.close()
                raise
            page_count = len(doc)
            if page_count == 0:
                doc.close()
                raise ValueError("PDF document contains no pages.")
            
            # Render page 1 at 300 DPI (zoom 300/72 = 4.1667)
            page = doc[0]
            zoom = 300 / 72.0
            try:
                check_pixels(page.rect.width, page.rect.height, zoom)  # before the pixmap is allocated
            except Exception:
                doc.close()
                raise
            mat = fitz.Matrix(zoom, zoom)
            pix = page.get_pixmap(matrix=mat, alpha=False)
            
            # Convert pixmap to numpy array (RGB -> BGR for OpenCV)
            img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)
            img_bgr = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
            doc.close()
            return img_bgr, page_count
        else:
            # Standard image load: the size is read from the header first (lazy), the pixels are decoded only when it is small enough
            import io as _io
            check_image_bytes(_io.BytesIO(data) if data is not None else str(file_path))
            img = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR) if data is not None else cv2.imread(str(file_path))
            if img is None:
                # Fallback to PIL in case of special format
                import io as _io
                pil_img = Image.open(_io.BytesIO(data) if data is not None else str(file_path)).convert("RGB")
                img = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
            return img, 1

    @classmethod
    def auto_orient_image(cls, img: np.ndarray) -> Tuple[np.ndarray, int]:
        """
        Automatically detects if an image is sideways or upside-down
        (0°, 90° CW, 180°, 270° CW) and orients it upright for accurate OCR.
        Returns: (upright_image, angle_rotated)
        """
        from app.services.ocr_engine import OCREngine

        h, w = img.shape[:2]
        # Fast downscale for orientation detection
        scale = 640.0 / max(h, w)
        small = cv2.resize(img, (0, 0), fx=scale, fy=scale) if scale < 1.0 else img.copy()

        boxes0 = OCREngine.process_image(small, use_cls=False)
        horiz0 = sum(1 for b in boxes0 if (b['x_max'] - b['x_min']) > (b['y_max'] - b['y_min']) * 1.3)

        # If already upright with clear horizontal text, return immediately (0ms extra work)
        if len(boxes0) > 0 and (horiz0 / len(boxes0) >= 0.75 and horiz0 >= 8):
            return img, 0

        # Test remaining 3 angles
        angles = [
            (None, 0, horiz0),
            (cv2.ROTATE_90_CLOCKWISE, 90, 0),
            (cv2.ROTATE_180, 180, 0),
            (cv2.ROTATE_90_COUNTERCLOCKWISE, 270, 0)
        ]

        scored_rotations = []
        for code, deg, initial_h in angles:
            if code is None:
                test_boxes = boxes0
                cur_test = small
            else:
                cur_test = cv2.rotate(small, code)
                test_boxes = OCREngine.process_image(cur_test, use_cls=False)

            cur_h, cur_w = cur_test.shape[:2]
            h_count = 0
            header_score = 0
            for b in test_boxes:
                bw = b['x_max'] - b['x_min']
                bh = b['y_max'] - b['y_min']
                if bw > bh * 1.3:
                    h_count += 1
                txt = b['text'].upper()
                if b['y_min'] < 0.35 * cur_h and any(k in txt for k in ['PROVINSI', 'KABUPATEN', 'KOTA', 'REPUBLIK', 'INVOICE', 'FAKTUR', 'SURAT', 'LAMPIRAN']):
                    header_score += 10

            score = h_count + header_score
            scored_rotations.append((score, deg, code))

        best = max(scored_rotations, key=lambda x: x[0])
        best_score, best_deg, best_code = best

        if best_code is not None and best_score > horiz0 + 3:
            rotated_img = cv2.rotate(img, best_code)
            return rotated_img, best_deg

        return img, 0

    @staticmethod
    def _ktp_upright_score(img: np.ndarray, boxes: List[Dict[str, Any]]) -> float:
        if not boxes:
            return -1e9
        top_keys_re = re.compile(r'(?:PROVINSI|KABUPATEN|KOTA\b|NIK\b|NAMA\b|TEMPAT)', re.I)
        bot_keys_re = re.compile(r'(?:AGAMA|PERKAWINAN|PEKERJAAN|KEWARGANEGARAAN|BERLAKU)', re.I)
        label_keys_re = re.compile(
            r'^(?:NIK|Nama|Tempat|Jenis|Alamat|RT|Kel|Kec|Agama|Status|Peker|Kewarg|Berlaku)',
            re.I,
        )
        ih, iw = img.shape[:2]
        horiz = sum(1 for b in boxes if (b['x_max'] - b['x_min']) >= (b['y_max'] - b['y_min']))
        vert = len(boxes) - horiz
        top_ys = [((b['y_min'] + b['y_max']) / 2) / ih for b in boxes if top_keys_re.search(b.get('text', ''))]
        bot_ys = [((b['y_min'] + b['y_max']) / 2) / ih for b in boxes if bot_keys_re.search(b.get('text', ''))]
        label_xs = [
            ((b['x_min'] + b['x_max']) / 2) / iw
            for b in boxes
            if label_keys_re.search((b.get('text') or '').strip())
        ]
        order_bonus = 0.0
        if top_ys and bot_ys:
            order_bonus = 10.0 if (sum(top_ys) / len(top_ys)) < (sum(bot_ys) / len(bot_ys)) else -10.0
        elif top_ys:
            order_bonus = 5.0 if (sum(top_ys) / len(top_ys)) < 0.55 else -5.0
        left_bonus = 0.0
        if label_xs:
            left_bonus = 8.0 if (sum(label_xs) / len(label_xs)) < 0.45 else -8.0
        avg_c = sum(float(b.get('confidence', 0.0)) for b in boxes) / len(boxes)
        return (horiz - vert) * 2.0 + order_bonus + left_bonus + avg_c

    @classmethod
    def is_ktp_upright(cls, img: np.ndarray, boxes: List[Dict[str, Any]]) -> bool:
        if not boxes:
            return False
        vert = sum(1 for b in boxes if (b['y_max'] - b['y_min']) > (b['x_max'] - b['x_min']) * 1.15)
        horiz = len(boxes) - vert
        return vert <= horiz and cls._ktp_upright_score(img, boxes) >= 5.0

    @classmethod
    def orient_ktp_image(
        cls,
        img: np.ndarray,
        ocr_fn: Callable[[np.ndarray], List[Dict[str, Any]]],
    ) -> Tuple[np.ndarray, int]:
        """Detects 90/180/270-degree rotated or upside-down e-KTP cards using box geometry and top/bottom label layout."""
        ih, iw = img.shape[:2]
        scale = 720.0 / max(ih, iw)
        probe = cv2.resize(img, (0, 0), fx=scale, fy=scale, interpolation=cv2.INTER_AREA) if scale < 1.0 else img

        boxes0 = ocr_fn(probe)
        s0 = cls._ktp_upright_score(probe, boxes0)
        vert0 = sum(1 for b in boxes0 if (b['y_max'] - b['y_min']) > (b['x_max'] - b['x_min']) * 1.15)
        horiz0 = len(boxes0) - vert0
        if boxes0 and vert0 <= horiz0 and s0 >= 5.0:
            return img, 0

        best_code, best_s, best_deg = None, s0, 0
        for deg, code in [
            (90, cv2.ROTATE_90_CLOCKWISE),
            (270, cv2.ROTATE_90_COUNTERCLOCKWISE),
            (180, cv2.ROTATE_180),
        ]:
            rot = cv2.rotate(probe, code)
            rs = cls._ktp_upright_score(rot, ocr_fn(rot))
            if rs > best_s:
                best_s, best_code, best_deg = rs, code, deg
        return (cv2.rotate(img, best_code), best_deg) if best_code is not None else (img, 0)

    @staticmethod
    def enhance_ktp_for_ocr(img: np.ndarray) -> Tuple[np.ndarray, np.ndarray, int]:
        """Upscales small e-KTP crops and suppresses blue guilloche horizontal stripes without eroding black ink."""
        h, w = img.shape[:2]
        scale = 4 if min(h, w) < 250 else (2 if max(h, w) < 1000 else 1)
        work = (
            cv2.resize(img, (w * scale, h * scale), interpolation=cv2.INTER_LANCZOS4)
            if scale > 1
            else img.copy()
        )
        # Black e-KTP ink is dark across B, G, R; cyan background stripes stay bright in max(B, G, R).
        max_bgr = np.max(work, axis=2)
        kw = max(15, int(7 * scale) | 1)
        k_dil = cv2.getStructuringElement(cv2.MORPH_RECT, (kw, 1))
        bg = cv2.GaussianBlur(
            cv2.dilate(max_bgr, k_dil).astype(np.float32),
            (max(41, (kw * 3) | 1), 1),
            0,
        )
        diff = np.maximum(0.0, bg - max_bgr.astype(np.float32))
        clean_gray = np.clip(255.0 - diff * 2.0, 0, 255).astype(np.uint8)
        return cv2.cvtColor(clean_gray, cv2.COLOR_GRAY2BGR), clean_gray, scale

    @staticmethod
    def refine_ktp_box_spacing(
        clean_gray: np.ndarray,
        boxes: List[Dict[str, Any]],
        ocr_engine: Any,
    ) -> List[Dict[str, Any]]:
        """Re-recognizes KTP text boxes whose spaces were collapsed by splitting at visual word gaps."""
        if not boxes or ocr_engine is None:
            return boxes

        h, w = clean_gray.shape[:2]
        for box in boxes:
            orig_text = str(box.get("text") or "").strip()
            orig_conf = float(box.get("confidence") or 0.0)
            if not orig_text or re.fullmatch(r'[\d/\-:.\s]+', orig_text):
                continue
            # Only split boxes missing spaces or containing long glued alphanumeric runs
            if ' ' in orig_text and not re.search(r'[A-Za-z0-9]{9,}', orig_text):
                continue

            import re as _re
            orig_t = str(box.get('text') or '').strip()
            if not _re.search(r'[a-z][A-Z]|:[A-Za-z]|[A-Za-z]{11,}', orig_t):
                continue
            x1, y1 = max(0, int(box['x_min']) - 2), max(0, int(box['y_min']) - 2)
            x2, y2 = min(w, int(box['x_max']) + 2), min(h, int(box['y_max']) + 2)
            roi = clean_gray[y1:y2, x1:x2]
            if roi.size == 0 or roi.shape[0] < 8 or roi.shape[1] < 16:
                continue

            roi_h, roi_w = roi.shape[:2]
            up_f = 2 if roi_h < 42 else 1
            work_roi = (
                cv2.resize(roi, (roi_w * up_f, roi_h * up_f), interpolation=cv2.INTER_LANCZOS4)
                if up_f > 1
                else roi
            )
            _, bw = cv2.threshold(work_roi, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
            row_ink = (bw > 0).sum(axis=1)
            nz_rows = np.where(row_ink >= 2)[0]
            if len(nz_rows) < 4:
                continue

            glyph_h = max(8, int(nz_rows[-1] - nz_rows[0] + 1))
            col_ink = (bw[nz_rows[0]:nz_rows[-1] + 1, :] > 0).sum(axis=0)
            min_gap = max(4, int(glyph_h * 0.24))

            spans: List[Tuple[int, int]] = []
            cur_s = None
            zero_run = 0
            for xi, cnt in enumerate(col_ink):
                if cnt >= 2:
                    if cur_s is None:
                        cur_s = xi
                    zero_run = 0
                elif cur_s is not None:
                    zero_run += 1
                    if zero_run >= min_gap:
                        spans.append((cur_s, xi - zero_run + 1))
                        cur_s = None
                        zero_run = 0
            if cur_s is not None:
                spans.append((cur_s, len(col_ink) - zero_run))

            spans = [(s, e) for s, e in spans if e - s >= 4]
            if len(spans) <= 1:
                continue

            word_crops = []
            for ws, we in spans:
                wcrop = work_roi[:, max(0, ws - 4):min(work_roi.shape[1], we + 4)]
                pad = cv2.copyMakeBorder(wcrop, 12, 12, 16, 16, cv2.BORDER_CONSTANT, value=255)
                word_crops.append(cv2.cvtColor(pad, cv2.COLOR_GRAY2BGR))
            # rapidocr-onnxruntime names the recognizer `text_rec` (1.4.x); older builds called it `text_recognizer`
            recognizer = getattr(ocr_engine, 'text_rec', None) or ocr_engine.text_recognizer
            prev_b = getattr(recognizer, 'rec_batch_num', 6)
            recognizer.rec_batch_num = 1
            try:
                rec_res, _ = recognizer(word_crops)
            finally:
                recognizer.rec_batch_num = prev_b
            words_out: List[str] = []
            confs: List[float] = []
            for item in rec_res or []:
                if item and item[0]:
                    words_out.append(str(item[0]).strip())
                    confs.append(float(item[1]))

            if len(words_out) >= 2 and confs:
                avg_c = sum(confs) / len(confs)
                if avg_c >= max(0.65, orig_conf - 0.14):
                    box["text"] = " ".join(w_tok for w_tok in words_out if w_tok)
                    box["confidence"] = round(avg_c, 4)

        return boxes
