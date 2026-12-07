/** The rows of the Pre-analysis comparison, from the committed sample set (test/fixtures/pa: the form and what the reader returned for its print). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {alignDocument} from '../src/modules/crm/preanalysis/comparison/align-document';
import {computePaRows} from '../src/modules/crm/preanalysis/comparison/pa-diff';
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
