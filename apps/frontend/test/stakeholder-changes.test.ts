// Run: cd apps/backend && npx tsx --tsconfig ../frontend/tsconfig.json --test ../frontend/test/stakeholder-changes.test.ts
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stakeholderChanges, stakeholdersLeft} from '../src/modules/crm/fap/legal/components/stakeholders/deed-comparison-summary';

const master: any = {};
const p = (more: any = {}) => ({idNumber: '1111', firstName: 'Budi', sharePercentage: 100, depositedCapital: 1000000000, positions: 'MAIN-DIRECTOR', signatory: 'YES', ...more});

test('nothing changed is empty', () => {
  assert.deepEqual(stakeholderChanges(p(), p(), master), []);
  assert.deepEqual(stakeholderChanges(p({sharePercentage: '100.00'}), p(), master), []);
});

test('each change is its own text, several can come together', () => {
  assert.deepEqual(stakeholderChanges(p({sharePercentage: 60}), p(), master), ['Shares: 100% → 60%']);
  assert.equal(stakeholderChanges(p({positions: 'DIRECTOR'}), p(), master).length, 1);
  assert.match(stakeholderChanges(p({positions: 'DIRECTOR'}), p(), master)[0], /^Position: .* → .*$/);
  assert.deepEqual(stakeholderChanges(p({depositedCapital: 2000000000}), p(), master), [`Deposited capital: Rp ${(1000000000).toLocaleString('id-ID')} → Rp ${(2000000000).toLocaleString('id-ID')}`]);
  assert.deepEqual(stakeholderChanges(p({signatory: 'NO'}), p(), master), ['Can sign: Yes → No']);
  assert.equal(stakeholderChanges(p({sharePercentage: 60, signatory: 'NO'}), p(), master).length, 2);
});

test('people who are not on the deed any more', () => {
  const left = stakeholdersLeft([p()], [p(), p({idNumber: '2222', firstName: 'Maria'})]);
  assert.deepEqual(left.map(x => x.firstName), ['Maria']);
  assert.deepEqual(stakeholdersLeft([p()], [p()]), []);
});
