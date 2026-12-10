// Run: cd apps/backend && npx tsx --test ../frontend/test/spreadsheet.test.ts
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {neutralizeFormula, safeSheetRows} from '../src/shared/lib/spreadsheet';

test('text that starts like a formula gets a leading apostrophe', () => {
  for (const bad of ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\tx', '\rx']) assert.equal(neutralizeFormula(bad), `'${bad}`);
});

test('ordinary text, numbers and empty values are left alone', () => {
  assert.equal(neutralizeFormula('PT Maju Jaya'), 'PT Maju Jaya');
  assert.equal(neutralizeFormula('a=b'), 'a=b');
  assert.equal(neutralizeFormula(-5), -5);
  assert.equal(neutralizeFormula(null), null);
});

test('safeSheetRows cleans every text cell and keeps the keys', () => {
  assert.deepEqual(safeSheetRows([{Company: '=HYPERLINK("x")', Amount: -10, Branch: 'Jakarta'}]), [{Company: `'=HYPERLINK("x")`, Amount: -10, Branch: 'Jakarta'}]);
});
