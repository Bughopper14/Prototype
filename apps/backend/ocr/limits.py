"""Size limits for documents a user uploads: refused before any page is rendered or any image is decoded.

OCR_MAX_PAGES  pages a PDF may have (default 30)
OCR_MAX_PIXELS pixels one rendered page or one image may have (default 30 megapixels)
"""
import os
import re


def _int_env(name: str, default: int) -> int:
    try:
        value = int(float(os.environ.get(name, "") or default))
    except ValueError:
        return default
    return value if value > 0 else default


MAX_PDF_PAGES_ALLOWED = _int_env("OCR_MAX_PAGES", 30)
MAX_PIXELS = _int_env("OCR_MAX_PIXELS", 30_000_000)


class DocumentTooLarge(ValueError):
    """The document is over a size limit. The message is safe to show to the user."""


# PIL and OpenCV have their own guards: set them to the same limit (OpenCV reads its variable when it is first imported).
os.environ.setdefault("OPENCV_IO_MAX_IMAGE_PIXELS", str(MAX_PIXELS))
try:
    from PIL import Image as _Image

    _Image.MAX_IMAGE_PIXELS = MAX_PIXELS
except Exception:  # Pillow missing: nothing to limit
    pass


def check_pdf_pages(page_count: int) -> None:
    if page_count > MAX_PDF_PAGES_ALLOWED:
        raise DocumentTooLarge(f"The PDF has {page_count} pages. The most allowed is {MAX_PDF_PAGES_ALLOWED}.")


def check_pixels(width: float, height: float, zoom: float = 1.0) -> None:
    pixels = float(width) * float(height) * float(zoom) * float(zoom)
    if pixels > MAX_PIXELS:
        raise DocumentTooLarge(f"The page is too large to read ({pixels / 1e6:.0f} megapixels). The most allowed is {MAX_PIXELS // 1_000_000}.")


def check_image_bytes(source) -> None:
    """Reads only the header of an image (a path or a BytesIO) and refuses it when it has too many pixels."""
    from PIL import Image

    try:
        with Image.open(source) as image:
            width, height = image.size
    except DocumentTooLarge:
        raise
    except Image.DecompressionBombError:
        raise DocumentTooLarge("The image is too large to read.")
    except Exception:
        return  # not a format PIL knows: the normal loader reports it
    check_pixels(width, height)
    if hasattr(source, "seek"):
        source.seek(0)


def check_pdf_document(doc) -> None:
    """Page count first, then the size of the first pages, before text is walked or a page is rendered."""
    check_pdf_pages(len(doc))
    for index in range(min(len(doc), 4)):
        rect = doc[index].rect
        check_pixels(rect.width, rect.height)  # at 72 dpi: a huge MediaBox is refused even before zoom


# A path may contain spaces ("C:\Users\Some One\CRM - app\storage\x.pdf"): it ends at the closing quote, at the first file extension that
# ends a word, or (a folder with no extension) at the first space.
_END = r"(?=\.?(?:$|[\s'\"),;:!?]))"
_WINDOWS_PATH = re.compile(
    r"(?<=['\"])[A-Za-z]:[\\/][^'\"\n]*(?=['\"])"  # quoted
    r"|[A-Za-z]:[\\/][^'\"<>|:*?\n]*?\.\w{2,5}" + _END  # up to a file extension
    + r"|[A-Za-z]:[\\/][^\s'\"<>|:*?]*"  # a folder: to the first space
)
_POSIX_PATH = re.compile(
    r"(?<=['\"])/(?:[^/'\"\n]+/)+[^/'\"\n]*(?=['\"])"
    r"|(?<![\w:./])/(?:[^/'\"<>|\n]+/)+[^/'\"<>|\n]*?\.\w{2,5}" + _END
    + r"|(?<![\w:./])/(?:[^\s/'\"<>|]+/)+[^\s/'\"<>|]*"
)


def scrub_paths(message: str) -> str:
    """Replaces absolute file paths in an error message with the bare file name, so no server folder reaches a client."""

    def base(match: "re.Match[str]") -> str:
        text = match.group(0).replace("\\", "/").rstrip("/")
        return text.rsplit("/", 1)[-1] or "file"

    return _POSIX_PATH.sub(base, _WINDOWS_PATH.sub(base, str(message)))
