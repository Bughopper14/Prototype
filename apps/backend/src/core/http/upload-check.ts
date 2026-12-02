import {Problem} from '../domain';

export type DocumentKind = 'pdf' | 'image' | 'word';

const ascii = (b: Buffer, from: number, to: number) => b.subarray(from, to).toString('latin1');

/**
 * What a file really is, from its first bytes (the type the browser sent is not trusted): a PDF, any common image (PNG, JPEG, WEBP, GIF, BMP,
 * TIFF, HEIC / HEIF) or a Word document (.doc, .docx). Null for anything else (scripts, executables, archives ...).
 */
export function sniffDocument(b: Buffer): DocumentKind | null {
  if (b.length < 4) return null;
  if (ascii(b, 0, 5) === '%PDF-') return 'pdf';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image'; // PNG
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image'; // JPEG
  if (ascii(b, 0, 4) === 'GIF8') return 'image';
  if (ascii(b, 0, 2) === 'BM') return 'image';
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 0x2a)) return 'image'; // TIFF
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image';
  if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp' && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|avif)/.test(ascii(b, 8, 12))) return 'image'; // HEIC / HEIF / AVIF
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return 'word'; // .doc (OLE)
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04 && b.includes(Buffer.from('word/'))) return 'word'; // .docx (zip with word/)
  return null;
}

/** Refuses (422) a file that is not a PDF, an image or a Word document. */
export function assertDocumentFile(file: {buffer: Buffer}) {
  if (!sniffDocument(file.buffer)) throw new Problem(422, 'Upload a valid PDF, image or Word document');
}
