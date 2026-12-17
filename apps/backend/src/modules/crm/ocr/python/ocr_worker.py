"""Long-lived OCR worker.

Loading the OCR models takes many seconds, so the API keeps one worker process running and sends it requests.
Protocol (one JSON object per line):
  worker -> API   {"ready": true}                                  once the models are loaded
  API -> worker   {"id": 1, "file": "<path>", "type": "auto"}
                  or {"id": 1, "name": "scan.jpg", "data": "<base64 of the file>", "type": "auto"}   (nothing is written to disk)
  worker -> API   {"id": 1, "result": {...}} | {"id": 1, "error": "<message>"}
  A password-protected PDF: options.password opens it in memory before it is read (the file on disk stays as it is);
  type "pdf_password" only checks the file: {"result": {"protected": bool, "opens": bool}} (opens: the password given opens it).
Anything the libraries print goes to stderr, so stdout carries the protocol only.
"""
import base64
import io
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import limits  # noqa: E402  (first: it sets the image pixel limits before OpenCV is imported)

PROTOCOL = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace", line_buffering=True)
sys.stdout = sys.stderr


def send(message: dict) -> None:
    PROTOCOL.write(json.dumps(message, ensure_ascii=False) + "\n")
    PROTOCOL.flush()


def _open_protected(file_path, data, password):
    """The PDF of a request with a password: (protected, opened bytes without the password or None when the password does not open it).
    Not a PDF, or a PDF without a password: (False, None)."""
    import pymupdf

    raw = data if data is not None else (open(file_path, "rb").read() if file_path else b"")
    if raw[:5] != b"%PDF-":
        return False, None
    try:
        pdf = pymupdf.open(stream=raw, filetype="pdf")
    except Exception:
        return False, None  # a broken file: the reader says it cannot be read
    try:
        if not pdf.needs_pass:
            return False, None
        if not password or not pdf.authenticate(password):
            return True, None
        return True, pdf.tobytes(encryption=pymupdf.PDF_ENCRYPT_NONE)
    finally:
        pdf.close()


def main() -> None:
    from app.services.ocr_engine import OCREngine
    from ocr_service import process_document

    import cv2
    import numpy as np

    engine = OCREngine.get_engine()  # load the models now, not on the first request
    # Warm up ONNX Runtime memory arena for both det and rec (b=6 & b=1) with actual text crops
    # so the very first user scan doesn't absorb cold graph/arena allocation latency.
    dummy = np.full((80, 360, 3), 255, dtype=np.uint8)
    cv2.putText(dummy, "NOMOR INDUK BERUSAHA 123", (12, 50), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 0), 2)
    OCREngine.process_image(dummy, use_cls=False, rec_batch_num=6)
    OCREngine.process_image(dummy, use_cls=False, rec_batch_num=1)
    # the threads this worker was given (OCR_THREADS) are reported back, so the API can show what really runs
    send({"ready": True, "threads": int(os.environ.get("OCR_THREADS", "0") or 0)})

    for line in io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8"):
        line = line.strip()
        if not line:
            continue
        request_id = None
        try:
            request = json.loads(line)
            if not isinstance(request, dict):
                raise ValueError("The request must be a JSON object.")
            request_id = request.get("id")
            data = base64.b64decode(request["data"]) if request.get("data") is not None else None
            options = dict(request.get("options") or {})
            password = options.pop("password", None)
            file_path = request.get("file")
            if request.get("type") == "pdf_password":
                protected, opened = _open_protected(file_path, data, password)
                send({"id": request_id, "result": {"protected": protected, "opens": opened is not None}})
                continue
            if password:
                # the password opens the PDF in memory only; a wrong one leaves it closed and the reader says so ("closed or encrypted")
                protected, opened = _open_protected(file_path, data, password)
                if opened is not None:
                    data, name = opened, request.get("name") or os.path.basename(file_path or "") or "document.pdf"
                    file_path = None
                    request["name"] = name
            send({"id": request_id, "result": process_document(file_path, request.get("type", "auto"), data=data, name=request.get("name"), options=options or None)})
        except Exception as error:
            # a bad line answers with an error for that line only; the worker keeps running (an unknown id cannot be matched, so it is only logged)
            message = limits.scrub_paths(str(error)) or error.__class__.__name__
            if request_id is None:
                sys.stderr.write(f"[ocr] bad request line ignored: {message}\n")
            else:
                send({"id": request_id, "error": message})


if __name__ == "__main__":
    main()
