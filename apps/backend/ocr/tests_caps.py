"""Checks that oversized documents are refused fast: `python tests_caps.py` (plain asserts, no test framework)."""
import io
import os
import sys
import time

os.environ["OCR_MAX_PAGES"] = "30"
os.environ["OCR_MAX_PIXELS"] = "30000000"
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import limits  # noqa: E402
import pymupdf  # noqa: E402
from limits import DocumentTooLarge, scrub_paths  # noqa: E402

import ocr_service  # noqa: E402


def refused(call):
    started = time.perf_counter()
    try:
        call()
    except DocumentTooLarge as error:
        return str(error), time.perf_counter() - started
    raise AssertionError("the document was not refused")


def huge_mediabox_pdf() -> bytes:
    doc = pymupdf.open()
    page = doc.new_page(width=200, height=200)
    page.set_mediabox(pymupdf.Rect(0, 0, 14400, 14400))  # 207 megapixels at 72 dpi
    data = doc.tobytes()
    doc.close()
    return data


def many_pages_pdf(count: int) -> bytes:
    doc = pymupdf.open()
    for _ in range(count):
        doc.new_page()
    data = doc.tobytes()
    doc.close()
    return data


for doc_type in ("auto", "nib", "fap", "ktp"):
    message, seconds = refused(lambda: ocr_service.process_document(None, doc_type, data=huge_mediabox_pdf(), name="huge.pdf"))
    assert "megapixels" in message and seconds < 5, (doc_type, message, seconds)
    message, seconds = refused(lambda: ocr_service.process_document(None, doc_type, data=many_pages_pdf(31), name="many.pdf"))
    assert "31 pages" in message and seconds < 5, (doc_type, message, seconds)

# a PDF with exactly the limit passes the page check
limits.check_pdf_pages(30)

# a huge image is refused from its header, before it is decoded (a 1-bit PNG of 8000 x 8000 is tiny on disk)
from PIL import Image  # noqa: E402

buffer = io.BytesIO()
Image.new("1", (8000, 8000)).save(buffer, "PNG")
message, seconds = refused(lambda: ocr_service.process_document(None, "auto", data=buffer.getvalue(), name="huge.png"))
assert "too large" in message and seconds < 5, (message, seconds)

# error text carries no absolute path
assert "Users" not in scrub_paths(r"failed: C:\Users\me\data\file.pdf")
assert scrub_paths("failed: /var/app/uploads/file.pdf") == "failed: file.pdf"
assert scrub_paths("plain message") == "plain message"
assert "var" not in scrub_paths("File not found: /var/x/y.pdf")
# paths with spaces are scrubbed completely
assert scrub_paths(r"cannot open C:\Users\LFI_M\Documents\CRM-LIUGONG - restructure\apps\backend\storage\x.pdf") == "cannot open x.pdf"
assert scrub_paths("error '/var/app data/storage/a b.pdf'") == "error 'a b.pdf'"
assert scrub_paths(r"no such file: 'C:\Users\A B\My Docs\x y.png' (code 2)") == "no such file: 'x y.png' (code 2)"
assert scrub_paths("failed /var/app data/storage/a b.pdf.") == "failed a b.pdf."
assert scrub_paths(r"folder C:\Users\me\Documents is bad") == "folder Documents is bad"
assert scrub_paths("open /srv/data/x.tiff: denied") == "open x.tiff: denied"
assert scrub_paths("done 12/05 ok") == "done 12/05 ok"
assert Image.MAX_IMAGE_PIXELS == 30_000_000

print("tests_caps: all checks passed")
