/** Reads a picture of a NIB in the browser, used only when the OCR service cannot be reached. */
import {type MasterCatalog} from '@liugong/shared';
import {ParsedNibData, parseNibText} from './parse-nib';

/** Throws when nothing can be read from the picture: the form is then filled in by hand, never with made-up values. */
export async function extractNibTextFromDocument(dataUrl: string, catalog?: MasterCatalog): Promise<ParsedNibData> {
  const unreadable = 'The document could not be read. Fill in the fields yourself.';
  let text = '';
  try {
    // tesseract.js is large: load it only when an OCR scan actually runs.
    const {default: Tesseract} = await import('tesseract.js');
    const ocrPromise = Tesseract.recognize(dataUrl, 'eng');
    const timeoutPromise = new Promise<{data: {text: string}}>((_, reject) =>
      setTimeout(() => reject(new Error('OCR Timeout')), 6000),
    );
    const res = await Promise.race([ocrPromise, timeoutPromise]);
    text = res?.data?.text || '';
  } catch (err) {
    console.warn('NIB browser OCR failed:', err);
    throw new Error(unreadable);
  }
  const parsed = text.trim().length > 20 ? parseNibText(text, catalog) : null;
  if (!parsed || !(parsed.nib || parsed.email || parsed.alamat)) throw new Error(unreadable);
  return parsed;
}
