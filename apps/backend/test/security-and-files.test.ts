import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {cleanRichText} from '../src/core/sanitize-html';
import {validateUploadedDocumentFile} from '../src/modules/crm/documents/document-file-validation';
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

describe('validateUploadedDocumentFile (what an uploaded file really is)', () => {
  const b = (...bytes: number[]) => Buffer.from([...bytes, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const check = (buffer: Buffer, originalname: string, mimetype: string) => {
    return validateUploadedDocumentFile({buffer, originalname, mimetype}, ['PDF', 'PNG', 'JPEG']).detectedType;
  };
  it('accepts a PDF and the allowed images by their bytes', () => {
    assert.equal(check(Buffer.from('%PDF-1.7 ...'), 'a.pdf', 'application/pdf'), 'PDF');
    assert.equal(check(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]), 'a.png', 'image/png'), 'PNG');
    assert.equal(check(b(255, 216, 255), 'a.jpg', 'image/jpeg'), 'JPEG');
  });
  it('refuses scripts, executables and text named as a PDF, and types that are not allowed', () => {
    assert.throws(() => check(Buffer.from('<script>alert(1)</script>'), 'a.pdf', 'application/pdf'), /is not a valid/);
    assert.throws(() => check(Buffer.from('MZ\u0090\u0000\u0003'), 'a.pdf', 'application/pdf'), /is not a valid/);
    assert.throws(() => check(Buffer.from('hello world'), 'a.pdf', 'application/pdf'), /is not a valid/);
    assert.throws(() => check(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(8)]), 'a.heic', 'image/heic'), /not allowed/);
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
