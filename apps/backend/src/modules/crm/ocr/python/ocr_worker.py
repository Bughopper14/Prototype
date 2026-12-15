"""Long-lived OCR worker.

Loading the OCR models takes many seconds, so the API keeps one worker process running and sends it requests.
Protocol (one JSON object per line):
  worker -> API   {"ready": true}                                  once the models are loaded
  API -> worker   {"id": 1, "file": "<path>", "type": "auto"}
                  or {"id": 1, "name": "scan.jpg", "data": "<base64 of the file>", "type": "auto"}   (nothing is written to disk)
  worker -> API   {"id": 1, "result": {...}} | {"id": 1, "error": "<message>"}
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
            send({"id": request_id, "result": process_document(request.get("file"), request.get("type", "auto"), data=data, name=request.get("name"), options=request.get("options"))})
        except Exception as error:
            # a bad line answers with an error for that line only; the worker keeps running (an unknown id cannot be matched, so it is only logged)
            message = limits.scrub_paths(str(error)) or error.__class__.__name__
            if request_id is None:
                sys.stderr.write(f"[ocr] bad request line ignored: {message}\n")
            else:
                send({"id": request_id, "error": message})


if __name__ == "__main__":
    main()
