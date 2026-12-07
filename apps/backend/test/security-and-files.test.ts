import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {cleanRichText} from '../src/core/sanitize-html';
import {assertDocumentFile, sniffDocument} from '../src/core/http/upload-check';
import {deedFrozen, lockDocument} from '../src/modules/crm/applications/workflow/file-locks';

describe('cleanRichText (stored XSS)', () => {
  it('keeps formatting', () => {
    assert.equal(cleanRichText('<p>ok <b>bold</b></p>'), '<p>ok <b>bold</b></p>');
    assert.equal(cleanRichText('<table><tr><td colspan="2">a</td></tr></table>'), '<table><tr><td colspan="2">a</td></tr></table>');
  });
  it('removes scripts, event handlers and javascript links', () => {
    assert.equal(cleanRichText('<img src=x onerror=alert(1)>'), '');
    assert.equal(cleanRichText('<p>a</p><script>alert(1)</script>'), '<p>a</p>');
    assert.ok(!/javascript:/i.test(String(cleanRichText('<a href="javascript:alert(1)">x</a>'))));
    assert.ok(!/onclick|onerror/i.test(String(cleanRichText('<p onclick="x()">t</p>'))));
  });
  it('keeps null and empty as they are', () => {
    assert.equal(cleanRichText(null), null);
    assert.equal(cleanRichText(''), '');
  });
});

describe('sniffDocument (what a file really is)', () => {
  const b = (...bytes: number[]) => Buffer.from([...bytes, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  it('accepts a PDF, common images and Word documents', () => {
    assert.equal(sniffDocument(Buffer.from('%PDF-1.7 ...')), 'pdf');
    assert.equal(sniffDocument(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0])), 'image'); // PNG
    assert.equal(sniffDocument(b(255, 216, 255)), 'image'); // JPEG
    assert.equal(sniffDocument(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(8)])), 'image'); // HEIC
    assert.equal(sniffDocument(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])), 'image');
    assert.equal(sniffDocument(b(0xd0, 0xcf, 0x11, 0xe0)), 'word'); // .doc
    assert.equal(sniffDocument(Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from('....word/document.xml')])), 'word'); // .docx
  });
  it('refuses scripts, executables and other archives', () => {
    assert.equal(sniffDocument(Buffer.from('<script>alert(1)</script>')), null);
    assert.equal(sniffDocument(Buffer.from('MZ\u0090\u0000\u0003')), null);
    assert.equal(sniffDocument(Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from('....xl/workbook.xml')])), null);
    assert.throws(() => assertDocumentFile({buffer: Buffer.from('hello world')}), /valid PDF/);
  });
});

describe('file locks', () => {
  const stage = {locked: false, closed: false};
  it('an approved file is locked, a rejected document is open again', () => {
    const doc = {approvalStatus: 'NOT_STARTED', files: [{id: 'f1', approvalStatus: 'APPROVED', createdAt: '2026-01-01'}]};
    assert.equal(lockDocument(doc, {ownApproval: true, stageSubmittedAt: []}).files[0].locked, true);
    const rejected = {approvalStatus: 'REJECTED', files: [{id: 'f1', approvalStatus: 'APPROVED', createdAt: '2026-01-01'}]};
    assert.equal(lockDocument(rejected, {ownApproval: true, stageSubmittedAt: []}).files[0].locked, false);
  });
  it('a deed in approval or approved is frozen; a rejected one is not', () => {
    assert.equal(deedFrozen({approval: {status: 'IN_APPROVAL'}}, stage), true);
    assert.equal(deedFrozen({approval: {status: 'APPROVED'}}, stage), true);
    assert.equal(deedFrozen({approval: {status: 'REJECTED'}}, stage), false);
    assert.equal(deedFrozen({approval: {status: 'NOT_STARTED'}}, {locked: false, closed: true}), true);
  });
});

describe('stored file extensions (images, PDF, Word)', async () => {
  const {documentExtension} = await import('../src/core/storage');
  it('keeps the extension of HEIC and Word files instead of turning them into .pdf', () => {
    assert.equal(documentExtension('foto.HEIC', 'image/heic'), '.heic');
    assert.equal(documentExtension('foto.heic', ''), '.heic');
    assert.equal(documentExtension('surat.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), '.docx');
    assert.equal(documentExtension('surat.doc', ''), '.doc');
    assert.equal(documentExtension('scan.jpeg', 'image/jpeg'), '.jpeg'); // the extension the user's file has is kept
    assert.equal(documentExtension('scan', 'image/jpeg'), '.jpg'); // without one it comes from the type
    assert.equal(documentExtension('x.exe', 'application/x-msdownload'), '.pdf');
  });
});
