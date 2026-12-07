import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {documentExtension} from '../src/core/storage';

/** The table the backend used before it was derived from @liugong/shared. Every entry must still resolve the same way. */
const OLD_TABLE: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/avif': '.avif',
  'image/gif': '.gif',
  'image/bmp': '.bmp',
  'image/x-ms-bmp': '.bmp',
  'image/tiff': '.tiff',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'text/csv': '.csv',
  'application/csv': '.csv',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'text/plain': '.txt',
  'application/rtf': '.rtf',
  'text/rtf': '.rtf',
  'application/vnd.oasis.opendocument.text': '.odt',
  'application/vnd.oasis.opendocument.spreadsheet': '.ods',
  'application/vnd.oasis.opendocument.presentation': '.odp',
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
  'application/vnd.rar': '.rar',
  'application/x-rar-compressed': '.rar',
  'application/x-7z-compressed': '.7z',
  'application/xml': '.xml',
  'text/xml': '.xml',
  'application/json': '.json',
};

describe('documentExtension from the MIME type', () => {
  for (const [mime, ext] of Object.entries(OLD_TABLE)) {
    it(`${mime} -> ${ext}`, () => assert.equal(documentExtension('upload.unknownext', mime), ext));
  }
  it('keeps the extension of the file name when it is safe', () => assert.equal(documentExtension('a.csv', 'application/vnd.ms-excel'), '.csv'));
  it('falls back to .pdf', () => assert.equal(documentExtension('a.zzz', 'application/x-nothing'), '.pdf'));
});
