// Run: cd apps/backend && npx tsx --test ../frontend/test/pa-group-rows.test.ts
import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {PaRow} from '../src/modules/crm/preanalysis/comparison/lib/pa-comparison-rows';
import {groupPaRows, paListOf} from '../src/modules/crm/preanalysis/comparison/lib/pa-group-rows';

const row = (field: string, label: string, systemValue: string, ocrValue: string, status: PaRow['status'] = 'different', detail: PaRow['detail'] = null): PaRow => ({
  field, label, sectionId: '3', sectionLabel: 'x', systemValue, ocrValue, status, detail, noSystemField: /^extra-/.test(field),
});

test('the lists are found from the key of a piece or of the text behind them', () => {
  assert.equal(paListOf({field: 'milestones-2-year', label: ''}), 'milestones');
  assert.equal(paListOf({field: 'extra-4@milestones:head', label: 'Company Milestones'}), 'milestones');
  assert.equal(paListOf({field: 'extra-1@slik-0-lender-1', label: 'SLIK A, lender'}), 'slik');
  assert.equal(paListOf({field: 'extra-2@competition:head', label: 'Sign-off'}), 'signatory');
  assert.equal(paListOf({field: 'unitComposition-total', label: ''}), 'unitComposition');
  assert.equal(paListOf({field: 'customerRole', label: ''}), null);
  assert.equal(paListOf({field: 'extra-1@customerRole', label: 'x'}), null);
});

test('the entries of a list become one item that runs the values together', () => {
  const out = groupPaRows([
    row('projectName', 'Project Name', 'A', 'A', 'match'),
    row('milestones-0-year', 'Milestone 1, year', '2016', '2016', 'match'),
    row('milestones-0-text', 'Milestone 1, milestone', 'Founded', 'Founded', 'match'),
    row('milestones-1-year', 'Milestone 2, year', '2019', '2020'),
    row('extra-3@milestones:head', 'Company Milestones', '', '2022 New plant'),
  ]);
  assert.deepEqual(out.map(r => r.field), ['projectName', 'milestones']);
  const m = out[1];
  assert.equal(m.label, 'Company Milestones');
  assert.equal(m.systemValue, '2016 Founded 2019');
  assert.equal(m.ocrValue, '2016 Founded 2020 2022 New plant');
  assert.equal(m.status, 'different');
  assert.equal(m.members!.length, 4);
});

test('an item is a match when all entries match, extra when the system has none, not read when only unread entries differ', () => {
  const same = groupPaRows([row('suggestions-0', 'Suggestion 1', 'a', 'a', 'match'), row('suggestions-1', 'Suggestion 2', 'b', 'b', 'match')]);
  assert.equal(same.length, 1);
  assert.equal(same[0].status, 'match');
  assert.equal(same[0].detail, null);
  const extra = groupPaRows([row('extra-1@currentProjects:label', 'Existing Project', '', 'A. Site'), row('extra-2@currentProjects:label', 'Existing Project', '', 'B. Site')]);
  assert.equal(extra.length, 1);
  assert.equal(extra[0].detail, 'EXTRA');
  assert.equal(extra[0].noSystemField, true);
  const unread = groupPaRows([row('slik-0-lender-0', 'SLIK A, lender 1', 'Bank 10', '', 'different', 'NOT_READ')]);
  assert.equal(unread[0].detail, 'NOT_READ');
  const missing = groupPaRows([row('competitionTable-0-finco', 'Competitor 1, finco', 'BCA', '', 'different', 'MISSING')]);
  assert.equal(missing[0].detail, 'MISSING');
});

test('a unit table without a unit reads as empty, the status stays as the server decided', () => {
  const total = (sys: string, doc: string, status: PaRow['status']) => row('unitComposition-total', 'Unit composition, total', sys, doc, status);
  const extra = row('extra-16@unitComposition:head', 'Current Unit Composition', '', 'Heavy Equipment LiuGong 4 Truck Hino 2', 'different', 'EXTRA');
  const [filled] = groupPaRows([extra, total('TOTAL 0', 'TOTAL 6', 'different')]);
  assert.deepEqual([filled.systemValue, filled.ocrValue, filled.status], ['', 'Heavy Equipment LiuGong 4 Truck Hino 2 TOTAL 6', 'different']);
  const [both] = groupPaRows([total('TOTAL 0', 'TOTAL 0', 'match')]);
  assert.deepEqual([both.systemValue, both.ocrValue, both.status], ['', '', 'match']);
  const [ten] = groupPaRows([total('TOTAL 10', 'TOTAL 10', 'match')]);
  assert.equal(ten.systemValue, 'TOTAL 10');
  const [zero] = groupPaRows([row('unitComposition-0-brand', 'Unit 1, brand', 'Hino', 'Hino', 'match'), row('unitComposition-0-qty', 'Unit 1, qty', '0', '0', 'match'), total('TOTAL 0', 'TOTAL 0', 'match')]);
  assert.equal(zero.systemValue, 'Hino 0 TOTAL 0');
});
