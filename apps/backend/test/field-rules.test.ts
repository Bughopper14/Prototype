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
  assert.equal(ruleValueType('FAP-FORM.FACILITY-PROPOSED.FINANCING-VALUE'), 'NUMBER');
  assert.equal(ruleValueType('FAP-FORM.TERMS-AND-CONDITIONS.INTEREST-RATE'), 'NUMBER');
  assert.equal(ruleValueType('FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-DATE'), 'DATE');
  assert.equal(ruleValueType('FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.NPWP'), 'TEXT'); // digits kept as a code
  assert.equal(ruleValueType('FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.COMPANY-NAME'), 'TEXT');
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
  const FV = 'FAP-FORM.FACILITY-PROPOSED.FINANCING-VALUE';
  const rules = [
    {valueType: 'NUMBER' as const, operatorCode: 'GTE', value: '100'},
    {valueType: 'NUMBER' as const, operatorCode: 'LTE', value: '1000'},
    {valueType: 'TEXT' as const, operatorCode: 'EQ', value: 'x'}, // wrong type for this field: skipped
  ];
  assert.equal(fieldRuleError(FV, rules, '500'), '');
  assert.equal(fieldRuleError(FV, rules, '50'), 'Must be at least 100');
  assert.equal(fieldRuleError(FV, rules, '5000'), 'Must be at most 1,000');
});

test('on save only changed values are checked; a stored value stays valid', async () => {
  const {changedRuleBreaks} = await import('../src/modules/crm/applications/workflow/business-rule-check');
  const base = {formCode: 'FAP-FORM', valueType: 'NUMBER' as const, code: 'x'};
  const rules = [
    {...base, formFieldCode: 'FAP-FORM.FACILITY-PROPOSED.FINANCING-VALUE', sectionCode: 'FACILITY-PROPOSED', operatorCode: 'GTE', value: '100000000', label: 'Financing Value', sectionName: 'Facility Proposed'},
    {...base, formFieldCode: 'FAP-FORM.BANK-FACILITIES-REFERENCES.CREDIT-FACILITY', sectionCode: 'BANK-FACILITIES-REFERENCES', operatorCode: 'LTE', value: '1000', label: 'Credit Facility', sectionName: 'Bank'},
    {formCode: 'PRE-ANALYSIS-FORM', valueType: 'TEXT' as const, code: 'y', formFieldCode: 'PRE-ANALYSIS-FORM.GENERAL-INFORMATION.DEALER-PIC', sectionCode: 'GENERAL-INFORMATION', operatorCode: 'LIKE', value: 'budi', label: 'Dealer PIC'},
  ];
  const fap = (fv: string, banks: string[]) => ({financingProposal: {facilityProposed: {financingValue: fv}}, bankReferences: banks.map(c => ({creditFacility: c}))});
  const before = fap('50000000', ['5000']);
  // nothing changed: the stored 50,000,000 and 5,000 break the rules but stay valid
  assert.deepEqual(changedRuleBreaks(before, fap('50000000', ['5000']), rules, 'FAP_FORM'), []);
  // a changed value that breaks the rule is refused, with the field, section and row
  assert.deepEqual(changedRuleBreaks(before, fap('60000000', ['5000', '2000']), rules, 'FAP_FORM'), [
    'Financing Value (Facility Proposed): Must be at least 100,000,000',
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
  const kind = (form: string, section: string, part: string) => fieldKind(`${form}.${section}.${part}`);
  assert.equal(kind('FAP-FORM', 'FACILITY-PROPOSED', 'FINANCING-VALUE'), 'NUMBER');
  assert.equal(kind('FAP-FORM', 'TERMS-AND-CONDITIONS', 'PAYMENT-METHOD'), 'CHOICE');
  assert.equal(kind('FAP-FORM', 'TERMS-AND-CONDITIONS', 'CURRENCY'), 'AUTO');
  assert.equal(kind('FAP-FORM', 'LEGAL-DEEDS-AMENDMENTS', 'DEED-DATE'), 'DATE');
  assert.equal(kind('FAP-FORM', 'DEBTOR-IDENTITY-CLASSIFICATION', 'CUSTOMER-CATEGORY'), 'CHOICE');
  assert.equal(kind('FAP-FORM', 'DEBTOR-IDENTITY-CLASSIFICATION', 'COMPANY-NAME'), 'TEXT');
  assert.equal(noRuleReason('FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.COMPANY-NAME'), '');
  assert.equal(kind('FAP-FORM', 'DOCUMENT-REQUIREMENTS', 'COMPANY-PROFILE'), 'TICK');
  assert.ok(noRuleReason('FAP-FORM.DOCUMENT-REQUIREMENTS.COMPANY-PROFILE').length > 0);
  assert.equal(kind('FAP-FORM', 'INDUSTRY-SEGMENTATION-ACTIVE-PROJECTS', 'PROJECT-OWNER'), 'TEXT');
  assert.equal(kind('PRE-ANALYSIS-FORM', 'PROJECT-INFORMATION', 'PROJECT-OWNER'), 'NOTES');
  assert.ok(noRuleReason('PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-OWNER').length > 0);
});

test('file type rules: value, code, text and which types an upload takes', async () => {
  const {UPLOAD_FIELD, uploadFileTypes, uploadFileError} = await import('@liugong/shared');
  assert.equal(ruleValueType(UPLOAD_FIELD.QA_DOCUMENT), 'FILE');
  assert.equal(fieldKind(UPLOAD_FIELD.SIGNED_FAP), 'FILE');
  assert.equal(noRuleReason(UPLOAD_FIELD.SIGNED_PRE_ANALYSIS), '');
  assert.deepEqual(operatorsFor('FILE').map(o => o.code), ['IN']);
  // aliases and order are cleaned; dangerous and unknown tokens are dropped
  assert.equal(normalizeRuleValue('FILE', 'jpg, pdf ,png,exe,svg'), 'PDF,PNG,JPEG');
  assert.equal(businessRuleError('FILE', 'IN', 'exe'), 'Choose at least one file type');
  assert.equal(businessRuleError('FILE', 'EQ', 'PDF'), 'Equal cannot be used on file values');
  assert.equal(businessRuleCode('FILE', 'IN', 'PDF,PNG,JPEG'), 'FILE_IN_PDF-PNG-JPEG');
  const rule = {valueType: 'FILE' as const, operatorCode: 'IN', value: 'PDF,JPEG'};
  assert.equal(describeRule(rule), 'Is one of PDF, JPG/JPEG');
  assert.equal(ruleMessage(rule), 'Accepted files: PDF or JPG/JPEG');
  // the saved form value of a file field is not checked against the rule (the upload is)
  assert.equal(passesRule(rule, 'scan.zip'), true);
  assert.equal(fieldRuleError(UPLOAD_FIELD.QA_DOCUMENT, [rule], 'scan.zip'), '');
  // the field's rule replaces the default; several rules: every one must pass; none: the default, else PDF, PNG, JPEG
  assert.deepEqual(uploadFileTypes([rule], ['PDF', 'PNG']), ['PDF', 'JPEG']);
  assert.deepEqual(uploadFileTypes([rule, {...rule, value: 'JPEG,PNG'}], ['PDF']), ['JPEG']);
  assert.deepEqual(uploadFileTypes([], ['DOCX', 'PDF']), ['PDF', 'DOCX']);
  assert.deepEqual(uploadFileTypes([], []), ['PDF', 'PNG', 'JPEG']);
  // what the screen says before sending
  const mb = 1024 * 1024;
  assert.equal(uploadFileError({name: 'scan.pdf', size: 25.3 * mb, type: 'application/pdf'}, ['PDF'], 20 * mb), 'scan.pdf is 25.3 MB. The limit is 20 MB.');
  assert.equal(uploadFileError({name: 'a.zip', size: 10, type: 'application/zip'}, ['PDF', 'PNG', 'JPEG'], 20 * mb), 'a.zip: file type ZIP is not allowed. Accepted files: PDF, PNG or JPG/JPEG.');
  assert.equal(uploadFileError({name: 'photo.JPG', size: 10, type: 'image/jpeg'}, ['PDF', 'JPEG'], 20 * mb), '');
  assert.equal(uploadFileError({name: 'x.exe', size: 10, type: ''}, ['PDF'], 20 * mb), 'x.exe: file type EXE is not allowed. Accepted files: PDF.');
});
