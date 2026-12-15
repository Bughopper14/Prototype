import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {describe, it} from 'node:test';
import {PaScanTracker} from '../src/modules/crm/preanalysis/comparison/pa-scan-tracker';
import {computePaRows} from '../src/modules/crm/preanalysis/comparison/pa-diff';
import {paDocumentSections} from '../src/modules/crm/preanalysis/comparison/pa-doc-fields';
import {alignDocument} from '../src/modules/crm/preanalysis/comparison/align-document';
import {newBudget} from '../src/modules/crm/preanalysis/comparison/letter-diff';
import {RICH_FORM_KEYS, toWrite} from '../src/modules/crm/preanalysis/store/form-mapping';

describe('StorageService.moveToBin (A-1: the move can be repeated)', () => {
  const makeStorage = async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bin-test-'));
    process.env.STORAGE_ROOT = root;
    const {StorageService} = await import('../src/core/storage');
    return {root, storage: new StorageService()};
  };

  it('moves a file and answers the bin key', async () => {
    const {root, storage} = await makeStorage();
    fs.mkdirSync(path.join(root, 'crm', 'A-1'), {recursive: true});
    fs.writeFileSync(path.join(root, 'crm', 'A-1', 'PREANALYSIS_A-1_01.pdf'), 'x');
    assert.equal(await storage.moveToBin('crm/A-1/PREANALYSIS_A-1_01.pdf'), 'crm/A-1/bin/PREANALYSIS_A-1_01.pdf');
    assert.ok(fs.existsSync(path.join(root, 'crm', 'A-1', 'bin', 'PREANALYSIS_A-1_01.pdf')));
    assert.ok(!fs.existsSync(path.join(root, 'crm', 'A-1', 'PREANALYSIS_A-1_01.pdf')));
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('a second move of the same key (a deadlock retry) invents no new name', async () => {
    const {root, storage} = await makeStorage();
    fs.mkdirSync(path.join(root, 'crm', 'A-1'), {recursive: true});
    fs.writeFileSync(path.join(root, 'crm', 'A-1', 'f.pdf'), 'x');
    const first = await storage.moveToBin('crm/A-1/f.pdf');
    const second = await storage.moveToBin('crm/A-1/f.pdf');
    assert.equal(second, first);
    assert.deepEqual(fs.readdirSync(path.join(root, 'crm', 'A-1', 'bin')), ['f.pdf']);
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('a file with the name of one already in the bin gets a new name', async () => {
    const {root, storage} = await makeStorage();
    fs.mkdirSync(path.join(root, 'crm', 'A-1', 'bin'), {recursive: true});
    fs.writeFileSync(path.join(root, 'crm', 'A-1', 'bin', 'f.pdf'), 'old');
    fs.writeFileSync(path.join(root, 'crm', 'A-1', 'f.pdf'), 'new');
    const key = await storage.moveToBin('crm/A-1/f.pdf');
    assert.notEqual(key, 'crm/A-1/bin/f.pdf');
    assert.equal(fs.readFileSync(path.join(root, key), 'utf8'), 'new');
    assert.equal(fs.readFileSync(path.join(root, 'crm', 'A-1', 'bin', 'f.pdf'), 'utf8'), 'old');
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('requires an explicit module name on saveDocument and saveTemp', async () => {
    const {root, storage} = await makeStorage();
    assert.throws(() => storage.saveDocument('', 'A-1', 'NIB', '.pdf', Buffer.from('x')), /Storage module name is required/);
    assert.throws(() => storage.saveTemp('', 'A-1', 'NIB', '.pdf', Buffer.from('x')), /Storage module name is required/);
    const saved = await storage.saveDocument('crm', 'A-1', 'NIB', '.pdf', Buffer.from('x'));
    assert.equal(saved.key, 'crm/A-1/NIB_A-1_001.pdf');
    fs.rmSync(root, {recursive: true, force: true});
  });
});

describe('PaScanTracker (A-3: a stage submit waits for a running scan)', () => {
  it('is idle without a scan', async () => {
    const t = new PaScanTracker();
    assert.equal(t.isBusy('a'), false);
    assert.equal(await t.settle('a', 50), true);
  });

  it('settles when the scan ends, also when it fails', async () => {
    const t = new PaScanTracker();
    let end!: () => void;
    t.track('a', new Promise<void>(resolve => (end = resolve)));
    let fail!: () => void;
    const failing = t.track('a', new Promise<void>((_, reject) => (fail = () => reject(new Error('boom')))));
    failing.catch(() => undefined);
    assert.equal(t.isBusy('a'), true);
    const waiting = t.settle('a', 2000);
    end();
    fail();
    assert.equal(await waiting, true);
    assert.equal(t.isBusy('a'), false);
  });

  it('says false when a scan still runs after the wait, and only for its own application', async () => {
    const t = new PaScanTracker();
    t.track('a', new Promise(() => undefined));
    assert.equal(await t.settle('a', 30), false);
    assert.equal(await t.settle('b', 30), true);
  });
});

describe('Pre-analysis form: rich text is cleaned before it is stored (B-7)', () => {
  it('cleans every rich key and leaves plain text as typed', () => {
    const dirty = '<p onclick="x()">ok</p><script>alert(1)</script>';
    const data: Record<string, any> = {leadSource: 'A & B <5', dealerPic: 'PT A & B'};
    for (const k of RICH_FORM_KEYS) data[k] = dirty;
    const w = toWrite(data);
    for (const k of RICH_FORM_KEYS) {
      const column = Object.entries({projectOwner: 'project_owner', customerRole: 'customer_role'}).find(([key]) => key === k)?.[1];
      if (column) assert.equal(w.header[column], '<p>ok</p>');
    }
    assert.equal(w.header.lead_source, 'A & B <5');
    assert.equal(w.header.dealer_pic, 'PT A & B');
    assert.ok(!Object.values(w.header).some(v => typeof v === 'string' && /script|onclick/.test(v)));
  });

  it('cleans the rich child fields', () => {
    const dirty = '<p>x</p><img src=x onerror=alert(1)>';
    const w = toWrite({
      entitySlikReviews: {'0': {entityName: 'PT A', hasRecord: true, pefindoNotes: dirty, pefindoTerms: dirty, noRecordRemarks: dirty}},
      investmentPlanSelected: ['TENOR'],
      investmentPlanRemarks: {TENOR: dirty},
    });
    assert.equal(w.slik[0].notes, '<p>x</p>');
    assert.equal(w.slik[0].terms, '<p>x</p>');
    assert.equal(w.slik[0].noRecordRemarks, '<p>x</p>');
    assert.equal(w.investment[0].remarks, '<p>x</p>');
  });

  it('the keys the document prints as rich are the keys that are cleaned', () => {
    const form: Record<string, any> = {};
    for (const k of RICH_FORM_KEYS) form[k] = 'text';
    const sections = paDocumentSections(form, {projectStatus: '', recommendation: '', investmentOptions: {}});
    const printed = new Set(sections.flatMap(s => s.pieces).filter(p => p.kind === 'rich' && !p.group).map(p => p.key));
    // slikPefindoHighlight is printed per SLIK entry (slik-<n>-highlight), so it only shows with an entry
    for (const k of RICH_FORM_KEYS.filter(x => x !== 'slikPefindoHighlight')) assert.ok(printed.has(k), `${k} is rich in the form but not printed as rich`);
    // every other header rich piece of the document is a child field cleaned in toWrite (SLIK, investment plan, suggestions)
    const others = [...printed].filter(k => !(RICH_FORM_KEYS as readonly string[]).includes(k));
    assert.deepEqual(others.filter(k => !/^(slik-|investmentPlan|suggestions-)/.test(k)), []);
  });
});

describe('a piece the search gave up is "Not read", never a made-up difference (B-4)', () => {
  it('turns a skipped piece into a NOT_READ row', () => {
    const form: Record<string, any> = {sourceOfRepayment: 'alpha beta gamma delta '.repeat(300)};
    const sections = paDocumentSections(form, {projectStatus: '', recommendation: '', investmentOptions: {}});
    const wrong = 'omega sigma kappa theta '.repeat(300).split(' ').filter(Boolean).map((t, i) => ({t, n: t, c: 1, p: 1, b: [0, 0, 0, 0], l: i}));
    const rows = computePaRows(sections, alignDocument(sections, wrong, [], newBudget(10)));
    const row = rows.find(r => r.field === 'sourceOfRepayment')!;
    assert.equal(row.statusDetail, 'NOT_READ');
    assert.equal(row.matched, false);
  });
});

describe('toOcrProblem (B-5: the reader errors a user can act on)', () => {
  it('maps the limits of the reader to 422 and a timeout to 504', async () => {
    const {toOcrProblem, OcrBusyError} = await import('../src/modules/crm/ocr/ocr-worker.service');
    const tooMany = toOcrProblem(new Error('The PDF has 31 pages. The most allowed is 30.')) as any;
    assert.equal(tooMany.status, 422);
    assert.equal(tooMany.message, 'The PDF has 31 pages. The most allowed is 30.');
    assert.equal((toOcrProblem(new Error('The file is 25 MB. The most allowed is 20 MB.')) as any).status, 422);
    assert.equal((toOcrProblem(new Error('OCR timed out after 300s')) as any).status, 504);
    assert.equal((toOcrProblem(new Error('Failed to open stream')) as any).status, 422);
    assert.equal((toOcrProblem(new OcrBusyError()) as any).status, 503);
    const other = new Error('something else');
    assert.equal(toOcrProblem(other), other);
  });

  it('keeps the text of a 503 or 504 in the answer and hides any other server error', async () => {
    const {toProblem} = await import('../src/core/http/problem');
    const {toOcrProblem, OcrBusyError} = await import('../src/modules/crm/ocr/ocr-worker.service');
    assert.equal((toProblem(toOcrProblem(new OcrBusyError())).body as any).message, 'The scanner is busy. Try again in a moment.');
    assert.match((toProblem(toOcrProblem(new Error('OCR timed out after 9s'))).body as any).message, /too long/);
    assert.equal((toProblem(new Error('connect ECONNREFUSED 10.0.0.1')).body as any).message, 'An unexpected server error occurred');
    const file = Object.assign(new Error('EBUSY: resource busy or locked, rename'), {code: 'EBUSY'});
    assert.equal(toProblem(file).status, 409);
    assert.equal(toProblem(Object.assign(new Error('Lock wait timeout exceeded'), {code: 'ER_LOCK_WAIT_TIMEOUT'})).status, 409);
  });
});
