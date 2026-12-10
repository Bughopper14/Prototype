/** Business rules (packages/shared/src/field-rules.ts): reading rule values, the code, what each operator lets through, and the messages. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  businessRuleCode,
  businessRuleError,
  describeRule,
  fieldKind,
  fieldRuleError,
  noRuleReason,
  normalizeRuleValue,
  operatorsFor,
  passesRule,
  ruleMessage,
  ruleValueType,
} from '@liugong/shared';

test('a field has the value type of its input', () => {
  assert.equal(ruleValueType('financingValue'), 'NUMBER');
  assert.equal(ruleValueType('interestRate'), 'NUMBER');
  assert.equal(ruleValueType('deedDate'), 'DATE');
  assert.equal(ruleValueType('npwp'), 'TEXT'); // digits kept as a code
  assert.equal(ruleValueType('companyName'), 'TEXT');
});

test('operators offered per type', () => {
  assert.deepEqual(operatorsFor('NUMBER').map(o => o.code), ['GTE', 'GT', 'LTE', 'LT', 'EQ', 'NEQ']);
  assert.deepEqual(operatorsFor('TEXT').map(o => o.code), ['EQ', 'NEQ', 'LIKE']);
});

test('rule values are stored the same way however they are typed', () => {
  for (const typed of ['1.500.000', '1,500,000', '1500000', ' 1500000 ']) assert.equal(normalizeRuleValue('NUMBER', typed), '1500000');
  assert.equal(normalizeRuleValue('NUMBER', '11,5'), '11.5');
  assert.equal(normalizeRuleValue('NUMBER', '-100'), '-100');
  assert.equal(normalizeRuleValue('NUMBER', '1jt'), '');
  assert.equal(normalizeRuleValue('DATE', '2026-12-31'), '2026-12-31');
  assert.equal(normalizeRuleValue('DATE', '2026-02-30'), '');
  assert.equal(normalizeRuleValue('TEXT', '"PT"'), 'PT');
  assert.equal(normalizeRuleValue('TEXT', "'CV'"), 'CV');
  assert.equal(normalizeRuleValue('TEXT', 'PT "Maju"'), 'PT "Maju"');
  assert.equal(normalizeRuleValue('TEXT', '50%'), '50%');
});

test('a rule that cannot be saved says why', () => {
  assert.equal(businessRuleError('NUMBER', 'GTE', '100'), '');
  assert.equal(businessRuleError('NUMBER', 'LIKE', '100'), 'Contains cannot be used on number values');
  assert.equal(businessRuleError('TEXT', 'GT', 'a'), 'Greater than cannot be used on text values');
  assert.equal(businessRuleError('MONEY', 'EQ', '1'), 'Choose a value type');
  assert.equal(businessRuleError('NUMBER', 'BETWEEN', '1'), 'Choose an operator');
  assert.equal(businessRuleError('NUMBER', 'GTE', 'abc'), 'Enter a number');
  assert.equal(businessRuleError('TEXT', 'EQ', '   '), 'Enter a value');
  assert.equal(businessRuleError('TEXT', 'EQ', '""'), 'Enter a value');
  assert.equal(businessRuleCode('NUMBER', 'GTE', '100000000'), 'NUMBER_GTE_100000000');
});

test('each operator', () => {
  const n = (operatorCode: string, value: string) => ({valueType: 'NUMBER' as const, operatorCode, value});
  assert.equal(passesRule(n('GTE', '100'), '100'), true);
  assert.equal(passesRule(n('GTE', '100'), '99'), false);
  assert.equal(passesRule(n('GT', '100'), '100'), false);
  assert.equal(passesRule(n('LTE', '100'), 100), true);
  assert.equal(passesRule(n('LT', '100'), '100'), false);
  assert.equal(passesRule(n('EQ', '11.5'), '11.50'), true);
  assert.equal(passesRule(n('NEQ', '0'), '0'), false);
  assert.equal(passesRule(n('GTE', '1500000'), '1,500,000'), true);
  const d = {valueType: 'DATE' as const, operatorCode: 'LTE', value: '2026-12-10'};
  assert.equal(passesRule(d, '2026-12-10'), true);
  assert.equal(passesRule(d, '2026-12-11T00:00:00.000Z'), false);
  const like = {valueType: 'TEXT' as const, operatorCode: 'LIKE', value: 'PT'};
  assert.equal(passesRule(like, 'pt maju jaya'), true);
  assert.equal(passesRule(like, 'CV Maju'), false);
  assert.equal(passesRule({valueType: 'TEXT', operatorCode: 'LIKE', value: '50%'}, 'discount 50%'), true);
  assert.equal(passesRule({valueType: 'TEXT', operatorCode: 'LIKE', value: '50%'}, 'discount 500'), false); // % is not a wildcard
  assert.equal(passesRule({valueType: 'TEXT', operatorCode: 'EQ', value: 'IDR'}, '<p> idr </p>'), true);
  assert.equal(passesRule(n('GTE', '100'), ''), true); // empty passes
  assert.equal(passesRule(n('GTE', '100'), ['x']), true); // a list is not compared
});

test('messages and the one-line description', () => {
  assert.equal(ruleMessage({valueType: 'NUMBER', operatorCode: 'GTE', value: '100000000'}), 'Must be at least 100,000,000');
  assert.equal(ruleMessage({valueType: 'DATE', operatorCode: 'LTE', value: '2026-12-10'}), 'Must be on or before 10 Dec 2026');
  assert.equal(ruleMessage({valueType: 'TEXT', operatorCode: 'LIKE', value: 'PT'}), 'Must contain "PT"');
  assert.equal(ruleMessage({valueType: 'TEXT', operatorCode: 'NEQ', value: 'TBD'}), 'Cannot be "TBD"');
  assert.equal(describeRule({valueType: 'NUMBER', operatorCode: 'GTE', value: '100000000'}), '>= 100,000,000');
  assert.equal(describeRule({valueType: 'TEXT', operatorCode: 'LIKE', value: 'PT'}), 'Contains "PT"');
  const rules = [
    {valueType: 'NUMBER' as const, operatorCode: 'GTE', value: '100'},
    {valueType: 'NUMBER' as const, operatorCode: 'LTE', value: '1000'},
    {valueType: 'TEXT' as const, operatorCode: 'EQ', value: 'x'}, // wrong type for this field: skipped
  ];
  assert.equal(fieldRuleError('financingValue', rules, '500'), '');
  assert.equal(fieldRuleError('financingValue', rules, '50'), 'Must be at least 100');
  assert.equal(fieldRuleError('financingValue', rules, '5000'), 'Must be at most 1,000');
});

test('on save only changed values are checked; a stored value stays valid', async () => {
  const {changedRuleBreaks} = await import('../src/modules/crm/applications/workflow/business-rule-check');
  const base = {formCode: 'FAP-FORM', valueType: 'NUMBER' as const, code: 'x'};
  const rules = [
    {...base, formFieldCode: 'FV', sectionCode: 'FINANCING-PROPOSAL', fieldKey: 'financingValueProp', operatorCode: 'GTE', value: '100000000', label: 'Financing Value', sectionName: 'Financing Proposal'},
    {...base, formFieldCode: 'CF', sectionCode: 'BANK-FACILITIES-REFERENCES', fieldKey: 'creditFacility', operatorCode: 'LTE', value: '1000', label: 'Credit Facility', sectionName: 'Bank'},
    {formCode: 'PRE-ANALYSIS-FORM', valueType: 'TEXT' as const, code: 'y', formFieldCode: 'DP', sectionCode: 'GENERAL-INFORMATION', fieldKey: 'dealerPic', operatorCode: 'LIKE', value: 'budi', label: 'Dealer PIC'},
  ];
  const fap = (fv: string, banks: string[]) => ({financingProposal: {facilityProposed: {financingValue: fv}}, bankReferences: banks.map(c => ({creditFacility: c}))});
  const before = fap('50000000', ['5000']);
  // nothing changed: the stored 50,000,000 and 5,000 break the rules but stay valid
  assert.deepEqual(changedRuleBreaks(before, fap('50000000', ['5000']), rules, 'FAP_FORM'), []);
  // a changed value that breaks the rule is refused, with the field, section and row
  assert.deepEqual(changedRuleBreaks(before, fap('60000000', ['5000', '2000']), rules, 'FAP_FORM'), [
    'Financing Value (Financing Proposal): Must be at least 100,000,000',
    'Credit Facility (Bank, bank 2): Must be at most 1,000',
  ]);
  assert.deepEqual(changedRuleBreaks(before, fap('150000000', ['5000', '900']), rules, 'FAP_FORM'), []);
  // a save from another screen does not check FAP form rules
  assert.deepEqual(changedRuleBreaks(before, fap('1', []), rules, 'LEGAL'), []);
  // Pre-analysis fields are read from the form document
  assert.deepEqual(changedRuleBreaks({preAnalysis: {dealerPic: 'Andi'}}, {preAnalysis: {dealerPic: 'Siti'}}, rules, 'PRE_ANALYSIS'), ['Dealer PIC: Must contain "budi"']);
  assert.deepEqual(changedRuleBreaks({preAnalysis: {dealerPic: 'Andi'}}, {preAnalysis: {dealerPic: 'Andi'}}, rules, 'PRE_ANALYSIS'), []);
});

test('fieldKind separates single-value inputs from ticks, lists, notes, files and system fields', () => {
  assert.equal(fieldKind('FINANCING-PROPOSAL', 'financingValueProp'), 'NUMBER');
  assert.equal(fieldKind('LEGAL-DEEDS-AMENDMENTS', 'deedDate'), 'DATE');
  assert.equal(fieldKind('DEBTOR-IDENTITY-CLASSIFICATION', 'customerCategory'), 'CHOICE');
  assert.equal(fieldKind('DEBTOR-IDENTITY-CLASSIFICATION', 'companyName'), 'TEXT');
  assert.equal(noRuleReason('DEBTOR-IDENTITY-CLASSIFICATION', 'companyName'), '');
  assert.equal(fieldKind('FINANCING-PROPOSAL', 'COMPANY-PROFILE'), 'TICK');
  assert.ok(noRuleReason('FINANCING-PROPOSAL', 'COMPANY-PROFILE').length > 0);
  assert.equal(fieldKind('INDUSTRY-SEGMENTATION-ACTIVE-PROJECTS', 'projectOwner'), 'TEXT');
  assert.equal(fieldKind('PROJECT-INFORMATION', 'projectOwner'), 'NOTES');
  assert.ok(noRuleReason('PROJECT-INFORMATION', 'projectOwner').length > 0);
});
