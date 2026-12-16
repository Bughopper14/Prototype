/**
 * The printed labels cut the document into the parts of their fields (align-document.ts). Sample H (test/fixtures/pa): the signed sheet of a
 * seeded application, printed by the app with many changes (a rewritten sentence, a sentence added in the middle, a value where the system has none,
 * a value taken away, a changed amount, name, milestone, lender rate and competitor rate; the competitor finco changed in the app after the freeze).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {alignDocument, matchLabels} from '../src/modules/crm/preanalysis/comparison/align-document';
import {computePaRows} from '../src/modules/crm/preanalysis/comparison/pa-diff';
import {paDocumentSections} from '../src/modules/crm/preanalysis/comparison/pa-doc-fields';

const base = path.resolve(__dirname, 'fixtures/pa');
const {form, names} = JSON.parse(fs.readFileSync(path.join(base, 'data_H.json'), 'utf8'));
const read = JSON.parse(fs.readFileSync(path.join(base, '_read_H.json'), 'utf8'));
const sections = paDocumentSections(form, names);
const status = (r: {matched: boolean; statusDetail: string | null}) => (r.matched ? 'match' : (r.statusDetail || 'DIFFERENT').toLowerCase());

const EXPECTED = {
  customerRole: 'different',
  companyBackground: 'different',
  projectAddress: 'extra',
  otherContractors: 'missing',
  equity: 'different',
  dealerPic: 'different',
  'milestones-1-text': 'different',
  'slik-0-lender-0': 'different',
  'competitionTable-0-rate': 'different',
  'competitionTable-0-finco': 'different',
  briefNote: 'different',
  // a second competitor only the sheet has, printed between the table and the sign-off (it was dropped as sign-off text before 2026-12-08)
  'extra-1@competitionTable-0-purpose': 'extra',
};

test('every change of the sheet is found in its own field, nothing else differs', () => {
  const rows = computePaRows(sections, alignDocument(sections, read.tokens, read.sections, undefined, read.anchors));
  const got = Object.fromEntries(rows.filter(r => !r.matched).map(r => [r.field, status(r)]));
  assert.deepEqual(got, EXPECTED);
  // the rewritten sentence is the reading of its field, not a row of "extra text"
  assert.match(rows.find(r => r.field === 'customerRole')!.newValue, /perawatan jalan tambang dan drainase pit/);
  assert.equal(rows.find(r => r.field === 'projectAddress')!.newValue, 'Jl. Poros Samarinda Bontang Km 12');
});

test('the labels of the sheet are found in print order', () => {
  const labels = sections.flatMap(s => s.pieces).filter(p => p.printedLabel);
  assert.ok(read.anchors.length >= labels.length - 2);
  const all = sections.flatMap(s => s.pieces);
  const cuts = matchLabels(
    all.flatMap((p, k) => (p.printedLabel ? [{n: p.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), piece: k}] : [])),
    read.anchors,
  );
  assert.ok(cuts.length >= labels.length - 2);
  for (let i = 1; i < cuts.length; i++) assert.ok(cuts[i].start >= cuts[i - 1].start && cuts[i].piece > cuts[i - 1].piece);
});

test('a change inside one word is not lost (a rate 10 printed as 10.5)', () => {
  const rows = computePaRows(sections, alignDocument(sections, read.tokens, read.sections, undefined, read.anchors));
  const lender = rows.find(r => r.field === 'slik-0-lender-0')!;
  assert.equal(lender.matched, false);
  assert.match(lender.newValue, /10\.5/);
});

// "No. :" of the title block is the printed label of the Pre-analysis number (2026-12-16): the reader keeps it as the anchor "no"
const withNo = [{n: 'no', start: 0, p: 1}, ...read.anchors];

test('the number on the sheet is the Pre-analysis number row also when the system has none', () => {
  const blank = paDocumentSections({...form, preAnalysisNo: ''}, names);
  const rows = computePaRows(blank, alignDocument(blank, read.tokens, read.sections, undefined, withNo));
  const no = rows.find(r => r.field === 'preAnalysisNo')!;
  assert.equal(no.label, 'Pre-analysis number');
  assert.equal(no.oldValue, '');
  assert.equal(no.newValue, read.tokens[0].t);
  assert.ok(!rows.some(r => r.field.startsWith('extra-') && r.field.endsWith('@preAnalysisNo')));
});

test('the anchor of the number changes nothing when the system has the number', () => {
  const rows = computePaRows(sections, alignDocument(sections, read.tokens, read.sections, undefined, withNo));
  assert.deepEqual(Object.fromEntries(rows.filter(r => !r.matched).map(r => [r.field, status(r)])), EXPECTED);
  assert.equal(rows.find(r => r.field === 'preAnalysisNo')!.matched, true);
});
