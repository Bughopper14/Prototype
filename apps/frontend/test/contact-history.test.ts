// Run: cd apps/backend && npx tsx --tsconfig ../frontend/tsconfig.json --test ../frontend/test/contact-history.test.ts
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildDeedHistory, buildPicHistory, historyCount} from '../src/modules/crm/customers/components/customer-detail/contact-history';

const person = (idNumber: string, sharePercentage: any = 100, more: any = {}) => ({
  idNumber, firstName: 'Budi', lastName: 'Santoso', positions: 'MAIN-DIRECTOR', sharePercentage, depositedCapital: 1000000000, ...more,
});
const deed = (id: string, type: string, deedNumber: string, deedDate: string, stakeholders: any[], status = 'APPROVED') => ({
  id, type, deedNumber, deedDate, stakeholders, approval: {status},
});
const source = (no: string, deeds: any[], pic: any = null) => ({app: {id: no}, appNo: no, appDate: null, detail: {legal: {deeds}, pic}});
const shape = (entries: any[]) => entries.map(e => `${e.deed.deedNumber}:${e.sources.map((s: any) => s.appNo).join('+')}${e.isCurrent ? ':current' : ''}`);

test('the same deed with the same people is one entry with both applications', () => {
  const people = () => [person('1111', 55), person('2222', 45, {firstName: 'Maria'})];
  const out = buildDeedHistory([
    source('A2', [deed('d1', 'establishment', '12', '2016-04-12', people()), deed('d2', 'amendment', '44', '2024-07-19', people())]),
    source('A1', [deed('d3', 'establishment', '12', '2016-04-12', people().reverse()), deed('d4', 'amendment', ' 44 ', '2024-07-19', people())]),
  ], 'd2');
  assert.deepEqual(shape(out), ['44:A2+A1:current', '12:A2+A1']);
  assert.equal(historyCount(out), 4);
});

test('the same deed with another ID number, position, share or capital stays a separate entry', () => {
  const one = (p: any) => buildDeedHistory([source('A2', [deed('a', 'amendment', '27', '2024-07-19', [person('1111')])]), source('A1', [deed('b', 'amendment', '27', '2024-07-19', [p])])]).length;
  assert.equal(one(person('1111')), 1);
  assert.equal(one(person('1111', '100.00', {lastName: 'SANTOSO'})), 1);
  assert.equal(one(person('9999')), 2);
  assert.equal(one(person('1111', 60)), 2);
  assert.equal(one(person('1111', 100, {positions: 'DIRECTOR'})), 2);
  assert.equal(one(person('1111', 100, {depositedCapital: 5})), 2);
});

test('the previous deed is the one before it in the same application, not the same deed of another application', () => {
  const out = buildDeedHistory([
    source('A2', [deed('a1', 'establishment', '19', '2016-04-12', [person('1111')]), deed('a2', 'amendment', '27', '2024-07-19', [person('1111')])]),
    source('A1', [deed('b1', 'establishment', '91', '2016-04-12', [person('2222')]), deed('b2', 'amendment', '27', '2024-07-19', [person('2222')])]),
  ]);
  assert.deepEqual(shape(out), ['27:A2', '27:A1', '19:A2', '91:A1']);
  assert.deepEqual(out.map(e => e.prevDeed?.id ?? null), ['a1', 'b1', null, null]);
});

test('only approved deeds; deeds without a number are never merged', () => {
  const p = [person('1111')];
  assert.deepEqual(shape(buildDeedHistory([
    source('A2', [deed('a', 'amendment', '8', '2025-01-27', p, 'REJECTED'), deed('b', 'amendment', '9', '2025-01-28', p, 'IN_APPROVAL'), deed('c', 'amendment', '10', '2025-01-29', p, 'NOT_STARTED')]),
    source('A1', [deed('d', 'amendment', '8', '2025-01-27', p)]),
  ])), ['8:A1']);
  assert.equal(buildDeedHistory([source('A2', [deed('a', 'amendment', '', '2025-01-27', p)]), source('A1', [deed('b', 'amendment', '', '2025-01-27', p)])]).length, 2);
  assert.deepEqual(buildDeedHistory([{app: {id: 'x'}, appNo: 'x', appDate: null, detail: undefined}]), []);
});

test('equal PICs in a row are one entry; a PIC that came back later is its own entry', () => {
  const budi = {picName: 'Budi Santoso', phone: '0812'};
  const rina = {picName: 'Rina Kartika', phone: '0813'};
  const out = buildPicHistory([source('A5', [], {country: 'x'}), source('A4', [], budi), source('A3', [], {...budi, picName: ' budi  santoso '}), source('A2', [], rina), source('A1', [], budi)]);
  assert.deepEqual(out.map(e => `${e.pic.picName}:${e.sources.map(s => s.appNo).join('+')}${e.isCurrent ? ':current' : ''}`), ['Budi Santoso:A4+A3:current', 'Rina Kartika:A2', 'Budi Santoso:A1']);
  assert.equal(historyCount(out), 4);
});
