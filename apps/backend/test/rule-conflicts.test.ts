/** Business rules that do not go together (packages/shared/src/rule-conflicts.ts): what is refused, what is only a warning, and what is fine. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {ruleConflicts, ruleContradiction} from '@liugong/shared';

const rule = (valueType: string, operatorCode: string, value = 'none', more: object = {}): any => ({code: `${operatorCode} ${value} ${JSON.stringify(more)}`, name: `${operatorCode} ${value}`, valueType, operatorCode, value, isActive: true, ...more});
const text = (op: string, value?: string, more?: object) => rule('TEXT', op, value, more);
const num = (op: string, value: string, more?: object) => rule('NUMBER', op, value, more);
const date = (op: string, value: string, more?: object) => rule('DATE', op, value, more);
const kinds = (...rules: any[]) => ruleConflicts(rules).map(c => c.kind);
const when = (field: string, value: string) => ({conditionFieldCode: `FAP-FORM.SHAREHOLDERS-MANAGEMENT.${field}`, conditionValue: value, conditionLabel: field});
const other = {compareFieldCode: 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-DATE', compareLabel: 'Deed Date'};

test('rules that no value can pass are a contradiction, in any order', () => {
  const pairs = [
    [text('DIGITS_ONLY'), text('NO_DIGIT')],
    [text('DIGITS_ONLY'), text('HAS_LETTER')],
    [text('NO_LETTER'), text('HAS_LETTER')],
    [text('LEN_GTE', '15'), text('LEN_LTE', '3')],
    [text('LEN_EQ', '13'), text('LEN_LTE', '12')],
    [text('LEN_EQ', '13'), text('LEN_EQ', '16')],
    [text('LIKE', 'PT'), text('NO_LETTER')],
    [text('LIKE', 'A&B'), text('CHAR_ALLOW', '.')],
    [text('EQ', 'PT'), text('EQ', 'CV')],
    [text('EQ', 'PT'), text('LEN_GTE', '3')],
    [num('GTE', '100'), num('LTE', '50')],
    [num('GT', '100'), num('LTE', '100')],
    [num('EQ', '5'), num('NEQ', '5')],
    [num('EQ', '5'), num('GTE', '6')],
    [num('SUM_EQ', '100'), num('SUM_LTE', '90')],
    [num('ROWS_GTE', '3'), num('ROWS_LTE', '2')],
    [date('GTE', '2026-02-01'), date('LT', '2026-02-01')],
    [date('GTE', 'TODAY'), date('LTE', '2020-01-01')],
    [date('GT', '', other), date('LTE', '', other)],
    [rule('FILE', 'IN', 'PDF'), rule('FILE', 'IN', 'PNG,JPEG')],
    [text('VALID_EMAIL'), text('DIGITS_ONLY')],
    [text('VALID_EMAIL'), text('CHAR_NONE')],
    [text('VALID_EMAIL'), text('CHAR_ALLOW', '.-')],
    [text('VALID_EMAIL'), text('LEN_LTE', '5')],
    [text('VALID_WEBSITE'), text('NO_LETTER')],
    [text('VALID_WEBSITE'), text('CHAR_DENY', '.')],
    [text('VALID_WEBSITE'), text('LIKE', 'my company')],
    [text('EQ', 'abc'), text('VALID_WEBSITE')],
    [text('EQ', 'asdf.id'), text('ENDS_ANY', '[".com",".co.id"]')],
    [text('CONTAINS_ANY', '["A&B","C/D"]'), text('CHAR_NONE')],
    [text('STARTS_ANY', '["PT","CV"]'), text('DIGITS_ONLY')],
    [text('LIKE', 'PT Maju'), text('NO_SPACE')],
    [text('EQ', 'PT Maju'), text('NO_SPACE')],
  ];
  for (const [a, b] of pairs) {
    assert.deepEqual(kinds(a, b), ['CONTRADICTION'], `${a.name} + ${b.name}`);
    assert.deepEqual(kinds(b, a), ['CONTRADICTION'], `${b.name} + ${a.name}`);
  }
  assert.equal(ruleContradiction([text('NO_LETTER'), text('NO_DIGIT'), text('CHAR_NONE')]).includes('all of them'), true);
});

test('rules that work together are not reported', () => {
  const sets = [
    [text('LEN_GTE', '7'), text('LEN_LTE', '15'), text('NO_LETTER'), text('CHAR_ALLOW', '+().-')],
    [text('CHAR_ALLOW', ".'-"), text('NO_DIGIT'), text('TITLE_CASE')],
    [text('LEN_GTE', '5'), text('LEN_LTE', '5')],
    [text('CHAR_DENY', '&'), text('CHAR_DENY', '/')],
    [num('GTE', '1'), num('LTE', '1')],
    [num('GTE', '100'), num('LTE', '0', other)],
    [num('ROWS_GTE', '5'), num('ROWS_LTE', '3', when('TYPE', 'AMENDMENT'))],
    [date('LTE', 'TODAY'), date('GTE', '2020-01-01')],
    [date('GTE', '', other), date('LTE', '', other)],
    [text('VALID_EMAIL'), text('CHAR_ALLOW', '@.-_'), text('LEN_LTE', '100')],
    [text('VALID_WEBSITE'), text('LIKE', '.com')],
    [text('VALID_WEBSITE'), text('CHAR_DENY', '@')],
    [text('VALID_WEBSITE', '{"parts":["NO_SPACE"],"list":[]}'), text('DIGITS_ONLY')],
    [text('CONTAINS_ANY', '["A&B","CV"]'), text('CHAR_NONE')],
    [text('VALID_EMAIL'), text('NO_SPACE')],
    [text('VALID_WEBSITE'), text('ENDS_ANY', '[".com",".co.id"]')],
  ];
  for (const s of sets) assert.deepEqual(ruleConflicts(s), [], s.map(r => r.name).join(' + '));
});

test('two lists of allowed characters or file types are a warning with what is left', () => {
  const [w] = ruleConflicts([text('CHAR_ALLOW', ".'-"), text('CHAR_ALLOW', ".'-()&")]);
  assert.equal(w.kind, 'NARROWS');
  assert.match(w.message, /only these special characters can be used: \. ' -$/);
  assert.match(ruleConflicts([text('CHAR_ALLOW', '.'), text('CHAR_NONE')])[0].message, /no special character can be used/);
  assert.match(ruleConflicts([rule('FILE', 'IN', 'PDF,PNG'), rule('FILE', 'IN', 'PDF')])[0].message, /only these file types can be uploaded: PDF\.$/);
  assert.equal(ruleContradiction([text('CHAR_ALLOW', '.'), text('CHAR_ALLOW', '&')]), '');
});

test('a date that comes later than today is a warning: the rules go together from that day', () => {
  assert.deepEqual(kinds(date('GTE', '2999-01-01'), date('LTE', 'TODAY')), ['NARROWS']);
});

test('conditions: only rules that can apply at the same time count', () => {
  const ktp = when('ID-TYPE', 'KTP_NPWP'), passport = when('ID-TYPE', 'PASSPORT_KITAS'), foreign = when('CITIZENSHIP', 'FOREIGN');
  assert.deepEqual(kinds(text('DIGITS_ONLY', 'none', ktp), text('HAS_LETTER', 'none', passport)), []);
  assert.deepEqual(kinds(text('DIGITS_ONLY', 'none', ktp), text('HAS_LETTER', 'none', ktp)), ['CONTRADICTION']);
  assert.match(ruleContradiction([text('DIGITS_ONLY', 'none', ktp), text('HAS_LETTER')]), /when ID-TYPE is KTP - NPWP\.$/);
  assert.deepEqual(kinds(text('DIGITS_ONLY', 'none', ktp), text('HAS_LETTER', 'none', foreign)), ['NARROWS']);
});

test('a rule that is switched off does not count', () => {
  assert.deepEqual(kinds(text('DIGITS_ONLY'), text('NO_DIGIT', 'none', {isActive: false})), []);
});
