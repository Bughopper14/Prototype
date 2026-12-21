/** The rows of the Pre-analysis comparison, from the committed sample set (test/fixtures/pa: the form and what the reader returned for its print). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {alignDocument} from '../src/modules/crm/preanalysis/comparison/align-document';
import {computePaRows, rejoinWords, slikEntityParts} from '../src/modules/crm/preanalysis/comparison/pa-diff';
import {paDocumentSections} from '../src/modules/crm/preanalysis/comparison/pa-doc-fields';

const base = path.resolve(__dirname, 'fixtures/pa');
const dataFile = path.join(base, 'data_S.json');
const readFile = path.join(base, '_read_S.json');
const names = {projectStatus: 'Others', recommendation: 'Recommended to Full Documentation', investmentOptions: {TENOR: 'Tenor', RATE: 'Rate', 'DOWN-PAYMENT': 'Down Payment'}};

const rowsFor = (change?: (form: any) => void) => {
  const {form} = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  const read = JSON.parse(fs.readFileSync(readFile, 'utf8'));
  change?.(form);
  const sections = paDocumentSections(form, names);
  return computePaRows(sections, alignDocument(sections, read.tokens, read.sections));
};

test('a document equal to the form has no difference', () => {
  const rows = rowsFor();
  assert.deepEqual(rows.filter(r => !r.matched).map(r => `${r.field} ${r.statusDetail}`), []);
  assert.ok(rows.length > 50);
});

test('a changed date, amount and text are different, nothing else', () => {
  // the system now says something else than the printed document
  const rows = rowsFor(f => {
    f.preAnalysisDate = '2026-01-02';
    f.equity = '123456789';
    f.leadSource = 'Totally different source';
  });
  const bad = rows.filter(r => !r.matched);
  assert.deepEqual(bad.map(r => r.field).sort(), ['equity', 'leadSource', 'preAnalysisDate']);
  assert.ok(bad.every(r => r.statusDetail === null && r.section === '1'));
});

test('a row the system has and the document lacks is missing', () => {
  const rows = rowsFor(f => f.milestones.push({year: '2031', milestone: 'A milestone nobody printed'}));
  const bad = rows.filter(r => !r.matched);
  assert.ok(bad.some(r => r.statusDetail === 'MISSING' && r.field.startsWith('milestones-')));
});

test('a head project is one row: projects the document has more are part of its value', () => {
  // the printed document lists two current projects under head A; the system keeps only the first
  const rows = rowsFor(f => {
    f.currentProjects[0].projects.splice(1);
  });
  const bad = rows.filter(r => !r.matched);
  assert.deepEqual(bad.map(r => [r.field, r.label, r.subSection, r.section]), [['currentProjects-0', 'Existing Project', 'Existing Project', '2']]);
  assert.ok(bad[0].newValue.includes('Paket 58-151'));
});

test('a lender line only the signed table has is one row of its own', () => {
  const rows = rowsFor(f => {
    for (const review of Object.values(f.entitySlikReviews as Record<string, any>)) review.lenderExposures = [];
  });
  const added = rows.filter(r => !r.matched && /, lender$/.test(r.label));
  assert.ok(added.length > 0);
  assert.equal(added[0].oldValue, '');
  assert.match(added[0].newValue, /\d/);
});

test('a SLIK entity only the signed document has is cut into the parts an entity of the system has', () => {
  // printed lines of a scan (every table cell a line of its own) and where each starts: the terms box starts right of the notes
  const lines = ['A. PIT SELATAN SANGATTA:', 'Kolektibilitas 1 di semua fasilitas.', 'Row Labels', 'Sum of plafon', 'Interest Rate', 'Bank Mandiri', '1.500.000.000,00', '9', 'Bank BNI', '2.250.000.000,00', '9.5', 'Grand Total', '3.750.000.000,00', 'Tidak ada tunggakan, 2 fasilitas aktif', 'Kol 1 sejak 2018'];
  const left = [0.2925, 0.2925, 0.3, 0.6, 0.8, 0.3, 0.6, 0.85, 0.3, 0.6, 0.85, 0.3, 0.69, 0.2925, 0.298];
  assert.deepEqual(slikEntityParts(lines, left), [
    ['entity', 'A. PIT SELATAN SANGATTA:'],
    ['highlight', 'Kolektibilitas 1 di semua fasilitas.'],
    ['lender 1', 'Bank Mandiri 1.500.000.000,00 9'],
    ['lender 2', 'Bank BNI 2.250.000.000,00 9.5'],
    ['grand total', 'Grand Total 3.750.000.000,00'],
    ['notes', 'Tidak ada tunggakan, 2 fasilitas aktif'],
    ['terms', 'Kol 1 sejak 2018'],
  ]);
  // notes only (no terms box)
  assert.deepEqual(slikEntityParts(lines.slice(0, 14), left.slice(0, 14)).slice(-1), [['notes', 'Tidak ada tunggakan, 2 fasilitas aktif']]);
  assert.deepEqual(slikEntityParts(['J. JALAN HAULING KM 40 - No Records', 'Entitas baru, belum ada catatan SLIK']), [
    ['entity', 'J. JALAN HAULING KM 40 - No Records'],
    ['remarks', 'Entitas baru, belum ada catatan SLIK'],
  ]);
});

test('what the screen shows of a scan: gaps inside a word closed, a lost gap between two names opened (2026-12-08)', () => {
  assert.equal(rejoinWords('Mandiri Tu nas Fina nce', 'Mandiri Tunas Finance'), 'Mandiri Tunas Finance');
  assert.equal(rejoinWords('PutriSimanjuntak', ''), 'Putri Simanjuntak');
  assert.equal(rejoinWords('Karang JoangBalikpapan', 'Karang Joang - Balikpapan'), 'Karang Joang Balikpapan');
  assert.equal(rejoinWords('Unit LiuGong 922F', 'Unit LiuGong 922F'), 'Unit LiuGong 922F');
  assert.equal(rejoinWords('iLink GPS', ''), 'iLink GPS');
});

test('the system TOTAL of the unit table is written like the print: the number only when a unit has a quantity', () => {
  const {form} = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  const totalOf = (units: any[]) =>
    paDocumentSections({...form, unitComposition: units}, names).flatMap((s: any) => s.fields || s.rows || s.pieces || []).find((x: any) => x.key === 'unitComposition-total')?.text;
  assert.deepEqual(
    [totalOf([]), totalOf([{kategoriAset: 'Truck', brand: 'Hino', qty: ''}]), totalOf([{kategoriAset: 'Truck', brand: 'Hino', qty: 0}]), totalOf([{kategoriAset: 'Truck', brand: 'Hino', qty: 2}, {kategoriAset: 'HE', brand: 'LiuGong', qty: 3}])],
    ['TOTAL', 'TOTAL', 'TOTAL 0', 'TOTAL 5'],
  );
});

test('an empty unit table: its TOTAL not found on the document is no difference, a filled one still is', () => {
  const {form} = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  const nothingFound = {key: 'unitComposition-total', total: 6, matched: false, tokens: [], assigned: 0, found: '', similarity: 0, skipped: false, confidence: null};
  const totalRow = (units: any[]) =>
    computePaRows(paDocumentSections({...form, unitComposition: units}, names), {pieces: [nothingFound], extras: [], merged: []} as any).find(r => r.field === 'unitComposition-total');
  assert.deepEqual([totalRow([])?.matched, totalRow([])?.statusDetail], [true, null]);
  assert.deepEqual([totalRow([{kategoriAset: 'Excavator', brand: 'LiuGong', qty: 2}])?.matched, totalRow([{kategoriAset: 'Excavator', brand: 'LiuGong', qty: 2}])?.statusDetail], [false, 'MISSING']);
});
