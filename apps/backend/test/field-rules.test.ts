/** Business rules (packages/shared/src/field-rules.ts): reading rule values, the code, what each operator lets through, and the messages. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  businessRuleError,
  describeRule,
  fieldKind,
  fieldRuleError,
  noRuleReason,
  normalizeRuleValue,
  operatorsFor,
  passesRule,
  todayIso,
  ruleMessage,
  shortRule,
  ruleValueType,
  ruleValueTypesOf,
  passesTotal,
  totalLimits,
} from '@liugong/shared';

test('a field has the value type of its input', () => {
  assert.equal(ruleValueType('FAP-FORM.FACILITY-PROPOSED.FINANCING-VALUE'), 'NUMBER');
  assert.equal(ruleValueType('FAP-FORM.TERMS-AND-CONDITIONS.INTEREST-RATE'), 'NUMBER');
  assert.equal(ruleValueType('FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-DATE'), 'DATE');
  assert.equal(ruleValueType('FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.NPWP'), 'TEXT'); // digits kept as a code
  assert.equal(ruleValueType('FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.COMPANY-NAME'), 'TEXT');
});

test('operators offered per type', () => {
  assert.deepEqual(operatorsFor('TEXT').map(o => o.code), ['EQ', 'NEQ', 'LIKE', 'CONTAINS_ANY', 'STARTS_ANY', 'ENDS_ANY', 'LEN_EQ', 'LEN_GTE', 'LEN_LTE', 'CHAR_ALLOW', 'CHAR_DENY', 'CHAR_NONE', 'HAS_LETTER', 'NO_DIGIT', 'DIGITS_ONLY', 'NO_LETTER', 'NO_SPACE', 'TITLE_CASE', 'VALID_EMAIL', 'VALID_WEBSITE', 'UNIQUE']);
  assert.deepEqual(operatorsFor('NUMBER').map(o => o.code), ['GTE', 'GT', 'LTE', 'LT', 'EQ', 'NEQ', 'LEN_EQ', 'LEN_GTE', 'LEN_LTE', 'SUM_LTE', 'SUM_EQ', 'ROWS_LTE', 'ROWS_GTE', 'UNIQUE', 'IS_SUM']);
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
  assert.equal(businessRuleError('MONEY', 'EQ', '1'), 'Choose a type');
  assert.equal(businessRuleError('NUMBER', 'BETWEEN', '1'), 'Choose an operator');
  assert.equal(businessRuleError('NUMBER', 'GTE', 'abc'), 'Enter a number');
  assert.equal(businessRuleError('TEXT', 'EQ', '   '), 'Enter a value');
  assert.equal(businessRuleError('TEXT', 'EQ', '""'), 'Enter a value');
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
  const {UPLOAD_FIELD, normalizeUploadDocumentCode, uploadFileTypes, uploadFileError} = await import('@liugong/shared');
  assert.equal(ruleValueType(UPLOAD_FIELD.QA_DOCUMENT), 'FILE');
  assert.equal(fieldKind(UPLOAD_FIELD.SIGNED_FAP), 'FILE');
  assert.ok(noRuleReason(UPLOAD_FIELD.SIGNED_PRE_ANALYSIS).includes('Document'));
  assert.equal(normalizeUploadDocumentCode('KTP-PASSPORT', new Set(['KTP-PASSPORT', 'OTHER'])), 'KTP-PASSPORT');
  assert.equal(normalizeUploadDocumentCode('CUSTOM_12345678', new Set(['KTP-PASSPORT', 'OTHER'])), 'OTHER');
  assert.equal(normalizeUploadDocumentCode('UNKNOWN-DOC', new Set(['KTP-PASSPORT', 'OTHER'])), 'OTHER');
  assert.deepEqual(operatorsFor('FILE').map(o => o.code), ['IN']);
  // aliases and order are cleaned; dangerous and unknown tokens are dropped
  assert.equal(normalizeRuleValue('FILE', 'jpg, pdf ,png,exe,svg'), 'PDF,PNG,JPEG');
  assert.equal(businessRuleError('FILE', 'IN', 'exe'), 'Choose at least one file type');
  assert.equal(businessRuleError('FILE', 'EQ', 'PDF'), 'Equal cannot be used on file values');
  const rule = {valueType: 'FILE' as const, operatorCode: 'IN', value: 'PDF,JPEG'};
  assert.equal(describeRule(rule), 'Is one of PDF, JPG/JPEG');
  assert.equal(ruleMessage(rule), 'Accepted files: PDF or JPG/JPEG');
  // the saved form value of a file field is not checked against the rule (the upload is)
  assert.equal(passesRule(rule, 'scan.zip'), true);
  assert.equal(fieldRuleError(UPLOAD_FIELD.QA_DOCUMENT, [rule], 'scan.zip'), '');
  // the document's FILE rule decides; several rules: every one must pass; none: [] (refused until a FILE rule is attached)
  assert.deepEqual(uploadFileTypes([rule]), ['PDF', 'JPEG']);
  assert.deepEqual(uploadFileTypes([rule, {...rule, value: 'JPEG,PNG'}]), ['JPEG']);
  assert.deepEqual(uploadFileTypes([]), []);
  // what the screen says before sending
  const mb = 1024 * 1024;
  assert.equal(
    uploadFileError({name: 'scan.pdf', size: 10, type: 'application/pdf'}, [], 20 * mb),
    'Unable to upload scan.pdf. Please contact the IT team.',
  );
  assert.equal(uploadFileError({name: 'scan.pdf', size: 25.3 * mb, type: 'application/pdf'}, ['PDF'], 20 * mb), 'scan.pdf is 25.3 MB. The limit is 20 MB.');
  assert.equal(uploadFileError({name: 'a.zip', size: 10, type: 'application/zip'}, ['PDF', 'PNG', 'JPEG'], 20 * mb), 'a.zip: file type ZIP is not allowed. Accepted files: PDF, PNG or JPG/JPEG.');
  assert.equal(uploadFileError({name: 'photo.JPG', size: 10, type: 'image/jpeg'}, ['PDF', 'JPEG'], 20 * mb), '');
  assert.equal(uploadFileError({name: 'x.exe', size: 10, type: ''}, ['PDF'], 20 * mb), 'x.exe: file type EXE is not allowed. Accepted files: PDF.');
});

test('length rules count characters', () => {
  const nib = {valueType: 'TEXT', operatorCode: 'LEN_EQ', value: '13'} as const;
  assert.equal(passesRule(nib, '1234567890123'), true);
  assert.equal(passesRule(nib, '123456789012'), false);
  assert.equal(passesRule(nib, '12345678901234'), false);
  assert.equal(passesRule(nib, ''), true);
  assert.equal(passesRule({valueType: 'TEXT', operatorCode: 'LEN_GTE', value: '15'}, '123456789012345'), true);
  assert.equal(passesRule({valueType: 'TEXT', operatorCode: 'LEN_LTE', value: '3'}, '0001'), false);
  assert.equal(ruleMessage(nib), 'Must be exactly 13 characters');
  assert.equal(ruleMessage({valueType: 'TEXT', operatorCode: 'LEN_LTE', value: '3'}), 'Must be at most 3 characters');
  assert.equal(describeRule(nib), 'LENGTH = 13');
  assert.equal(businessRuleError('TEXT', 'LEN_EQ', '13'), '');
  assert.equal(businessRuleError('TEXT', 'LEN_EQ', 'abc'), 'Enter a whole number of characters');
  assert.equal(businessRuleError('NUMBER', 'LEN_EQ', '3'), '');
});

test('a rule against another field compares with that field, a number with the year of a date', () => {
  const deed = {valueType: 'DATE', operatorCode: 'GTE', value: '', compareFieldCode: 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-DATE', compareLabel: 'Deed Date'} as const;
  assert.equal(passesRule(deed, '2020-05-01', '2020-04-01'), true);
  assert.equal(passesRule(deed, '2020-03-01', '2020-04-01'), false);
  assert.equal(passesRule(deed, '2020-03-01', ''), true); // nothing to compare with
  assert.equal(ruleMessage(deed), 'Must be on or after Deed Date');
  assert.equal(describeRule(deed), '>= Deed Date');
  const year = {valueType: 'NUMBER', operatorCode: 'GTE', value: '', compareFieldCode: 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.NIB-DATE', compareLabel: 'NIB Established Date'} as const;
  assert.equal(passesRule(year, '2015', '2016-07-01'), false);
  assert.equal(passesRule(year, '2016', '2016-07-01'), true);
  assert.equal(ruleMessage(year), 'Must be the year of NIB Established Date or later');
  // without a way to read the other field the rule is skipped; with it the message shows
  assert.equal(fieldRuleError('FAP-FORM.BANK-FACILITIES-REFERENCES.YEAR-STARTED', [year], 2015), '');
  assert.equal(fieldRuleError('FAP-FORM.BANK-FACILITIES-REFERENCES.YEAR-STARTED', [year], 2015, () => '2016-07-01'), 'Must be the year of NIB Established Date or later');
  assert.equal(businessRuleError('DATE', 'GTE', '', 'X'), '');
  assert.match(businessRuleError('TEXT', 'EQ', '', 'X'), /number or a date/);
  assert.match(businessRuleError('DATE', 'LIKE', '', 'X'), /cannot be used|cannot compare/);
});

test('a number typed as digits takes length rules, with its leading zeros', () => {
  const rt = 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.RT';
  assert.deepEqual(ruleValueTypesOf(rt), ['TEXT', 'NUMBER']);
  assert.deepEqual(ruleValueTypesOf('FAP-FORM.TERMS-AND-CONDITIONS.TENOR'), ['NUMBER']);
  const len = {valueType: 'NUMBER', operatorCode: 'LEN_LTE', value: '3'} as const;
  assert.equal(fieldRuleError(rt, [len], '123'), '');
  assert.equal(fieldRuleError(rt, [len], '0123'), 'Must be at most 3 characters');
});

test('special characters: allowed list and refused list', () => {
  const allow = {valueType: 'TEXT', operatorCode: 'CHAR_ALLOW', value: '-.'} as const;
  assert.equal(passesRule(allow, 'PT Maju-Jaya 2.0'), true);
  assert.equal(passesRule(allow, 'PT Maju & Jaya'), false);
  assert.equal(ruleMessage(allow), 'Only these special characters are allowed: - .');
  const deny = {valueType: 'TEXT', operatorCode: 'CHAR_DENY', value: '<>"'} as const;
  assert.equal(passesRule(deny, 'a & b'), true);
  assert.equal(passesRule(deny, 'a<b'), false);
  assert.equal(passesRule(deny, ''), true);
  assert.equal(describeRule(allow), 'Special characters allowed: -.');
  assert.equal(businessRuleError('TEXT', 'CHAR_ALLOW', '-. '), '');
  assert.equal(businessRuleError('TEXT', 'CHAR_ALLOW', 'ab'), 'Only special characters can be listed: letters and digits are not special characters');
  assert.equal(businessRuleError('TEXT', 'CHAR_DENY', '  '), 'Enter a value');
  assert.match(businessRuleError('NUMBER', 'CHAR_ALLOW', '-'), /cannot be used on number/);
});

test('no special characters', () => {
  const none = {valueType: 'TEXT', operatorCode: 'CHAR_NONE', value: 'none'} as const;
  assert.equal(passesRule(none, 'PT Maju Jaya 2'), true);
  assert.equal(passesRule(none, 'PT-Maju'), false);
  assert.equal(businessRuleError('TEXT', 'CHAR_NONE', ''), '');
  assert.equal(describeRule(none), 'No special characters');
});

test('total rules add the rows up and never judge one value', () => {
  const most = {valueType: 'NUMBER', operatorCode: 'SUM_LTE', value: '100'} as const;
  const equals = {valueType: 'NUMBER', operatorCode: 'SUM_EQ', value: '100'} as const;
  assert.equal(passesRule(most, 500), true); // one value is never judged by a total rule
  assert.deepEqual(totalLimits([most, equals] as any), {max: 100, exact: 100});
  assert.equal(passesTotal([most, equals], 100.004, true), true);
  assert.equal(passesTotal([most, equals], 100.5), false);
  assert.equal(passesTotal([most, equals], 60), true);
  assert.equal(passesTotal([most, equals], 60, true), false);
  assert.equal(passesTotal([], 500, true), true);
  assert.equal(describeRule(most), 'Total of all rows at most 100');
  assert.equal(ruleMessage(most), 'The total of all rows must be at most 100');
  assert.equal(businessRuleError('NUMBER', 'SUM_LTE', '100'), '');
  assert.equal(businessRuleError('TEXT', 'SUM_LTE', '100'), 'Total of all rows at most cannot be used on text values');
  assert.match(businessRuleError('NUMBER', 'SUM_LTE', '100', 'X.Y.Z'), /cannot compare two fields/);
});

test('a condition, a sum of fields and the rows of a list', () => {
  const ID = 'FAP-FORM.SHAREHOLDERS-MANAGEMENT.ID-TYPE';
  const ktp = {valueType: 'TEXT', operatorCode: 'LEN_EQ', value: '16', conditionFieldCode: ID, conditionValue: 'KTP_NPWP', conditionLabel: 'ID Type'} as const;
  const code = 'FAP-FORM.SHAREHOLDERS-MANAGEMENT.ID-NUMBER';
  assert.equal(fieldRuleError(code, [ktp], '123', () => 'KTP_NPWP'), 'Must be exactly 16 characters');
  assert.equal(fieldRuleError(code, [ktp], '123', () => 'PASSPORT_KITAS'), '');
  assert.equal(fieldRuleError(code, [ktp], '123'), ''); // without the other field the rule waits
  assert.equal(describeRule(ktp), 'LENGTH = 16 (when ID Type is KTP - NPWP)');
  const FS = 'FAP-FORM.FINANCIAL-STATEMENTS.';
  const sum = {valueType: 'NUMBER', operatorCode: 'IS_SUM', value: 'none', sumFieldCodes: [FS + 'CURRENT-ASSETS', FS + 'NON-CURRENT-ASSETS'], sumLabels: ['Current Assets', 'Non-current Assets']} as const;
  const row: Record<string, number> = {[FS + 'CURRENT-ASSETS']: 60, [FS + 'NON-CURRENT-ASSETS']: 40};
  assert.equal(fieldRuleError(FS + 'TOTAL-ASSETS', [sum], 100, c => row[c]), '');
  assert.equal(fieldRuleError(FS + 'TOTAL-ASSETS', [sum], 90, c => row[c]), 'Must equal the sum of Current Assets and Non-current Assets');
  assert.equal(passesRule(sum, 5), true);
  assert.equal(businessRuleError('NUMBER', 'IS_SUM', '', undefined, 0), 'Choose the fields to add up');
  assert.equal(businessRuleError('NUMBER', 'IS_SUM', '', undefined, 2), '');
  assert.equal(businessRuleError('NUMBER', 'ROWS_LTE', '3'), '');
  assert.equal(businessRuleError('NUMBER', 'ROWS_LTE', '0'), 'Enter a whole number of rows');
  assert.equal(businessRuleError('NUMBER', 'UNIQUE', ''), '');
  assert.equal(ruleMessage({valueType: 'NUMBER', operatorCode: 'ROWS_LTE', value: '3'}), 'At most 3 rows allowed');
  assert.equal(passesRule({valueType: 'NUMBER', operatorCode: 'UNIQUE', value: 'none'}, 2020), true); // judged on the list, never on one value
});

test('letters and digits: must contain a letter, no digits', () => {
  const letter = {valueType: 'TEXT', operatorCode: 'HAS_LETTER', value: 'none'} as const;
  assert.equal(passesRule(letter, '&&&'), false);
  assert.equal(passesRule(letter, '123'), false);
  assert.equal(passesRule(letter, 'PT 1'), true);
  assert.equal(ruleMessage(letter), 'Must contain at least one letter');
  const digit = {valueType: 'TEXT', operatorCode: 'NO_DIGIT', value: 'none'} as const;
  assert.equal(passesRule(digit, 'Budi Santoso'), true);
  assert.equal(passesRule(digit, 'Budi 2'), false);
  assert.equal(ruleMessage(digit), 'Digits are not allowed');
  assert.equal(businessRuleError('TEXT', 'HAS_LETTER', ''), '');
  assert.equal(businessRuleError('TEXT', 'NO_DIGIT', ''), '');
  assert.match(businessRuleError('NUMBER', 'NO_DIGIT', ''), /cannot be used on number/);
});

test('date rule against today', () => {
  const rule = {valueType: 'DATE', operatorCode: 'LTE', value: 'TODAY'} as const;
  assert.equal(normalizeRuleValue('DATE', ' today '), 'TODAY');
  assert.equal(businessRuleError('DATE', 'LTE', 'Today'), '');
  assert.equal(passesRule(rule, '9000-08-08'), false);
  assert.equal(passesRule(rule, '2020-01-15'), true);
  assert.equal(passesRule(rule, todayIso()), true);
  assert.equal(ruleMessage(rule), "Must be today's date or the past");
  assert.equal(describeRule(rule), '<= today');
  assert.equal(todayIso(new Date(2026, 0, 5)), '2026-01-05');
});

test('format operators: digits only, no letters, Title Case', () => {
  const rule = (operatorCode: string) => ({valueType: 'TEXT' as const, operatorCode, value: 'none'});
  assert.equal(passesRule(rule('DIGITS_ONLY'), '3174012345678901'), true);
  assert.equal(passesRule(rule('DIGITS_ONLY'), '3174-0123'), false);
  assert.equal(passesRule(rule('NO_LETTER'), '+62 (21) 555-1234'), true);
  assert.equal(passesRule(rule('NO_LETTER'), '0812abc'), false);
  assert.equal(passesRule(rule('TITLE_CASE'), 'Jakarta Selatan'), true);
  assert.equal(passesRule(rule('TITLE_CASE'), 'PT'), true);
  assert.equal(passesRule(rule('TITLE_CASE'), 'PT Freeport Indonesia'), true);
  assert.equal(passesRule(rule('TITLE_CASE'), 'JAKARTA'), false);
  assert.equal(passesRule(rule('TITLE_CASE'), 'jakarta'), false);
  assert.equal(ruleMessage(rule('DIGITS_ONLY')), 'Use digits only');
  assert.equal(businessRuleError('TEXT', 'TITLE_CASE', 'none'), '');
  assert.equal(businessRuleError('NUMBER', 'ROWS_GTE', '1'), '');
  assert.equal(businessRuleError('NUMBER', 'ROWS_GTE', '0'), 'Enter a whole number of rows');
  assert.equal(describeRule({valueType: 'NUMBER', operatorCode: 'ROWS_GTE', value: '1'}), 'At least 1 row');
});

test('format of the whole text: valid email, valid website', () => {
  const rule = (operatorCode: string) => ({valueType: 'TEXT' as const, operatorCode, value: 'none'});
  const email = rule('VALID_EMAIL'), site = rule('VALID_WEBSITE');
  assert.equal(passesRule(email, 'finance@company.co.id'), true);
  assert.equal(passesRule(email, 'abc'), false);
  assert.equal(passesRule(email, 'a@b'), false);
  assert.equal(passesRule(email, ''), true); // empty: the mandatory rules decide
  for (const ok of ['asdfsadf.co.id', 'www.company.com', 'https://company.com/about', 'http://company.id']) assert.equal(passesRule(site, ok), true, ok);
  for (const bad of ['asdf', 'company .com', 'ftp://company.com', 'company.c1']) assert.equal(passesRule(site, bad), false, bad);
  assert.equal(ruleMessage(email), 'Must be a valid email (e.g. name@company.com)');
  assert.equal(ruleMessage(site), 'Must be a valid website (e.g. https://company.com or www.company.com)');
  assert.equal(describeRule(site), 'Valid website: no spaces, http:// or https:// only, domain characters, a dot in the domain, an ending of 2 or more letters');
  assert.equal(businessRuleError('TEXT', 'VALID_EMAIL', ''), '');
  assert.match(businessRuleError('NUMBER', 'VALID_WEBSITE', ''), /cannot be used on number/);
  // without the rule a field takes any text: the format is not checked in code any more
  assert.equal(fieldRuleError('FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.WEBSITE', [], 'asdf'), '');
  assert.equal(fieldRuleError('FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.WEBSITE', [site], 'asdf'), 'Must be a valid website: the domain needs a dot (e.g. company.com)');
});

test('a format rule is made of parts that can be taken out, and a list part (OR)', () => {
  const WEBSITE = 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.WEBSITE';
  const site = (parts: string[], list: string[] = []) => ({valueType: 'TEXT' as const, operatorCode: 'VALID_WEBSITE', value: JSON.stringify({parts, list})});
  // without the dot and the ending, a bare name passes
  assert.equal(passesRule(site(['NO_SPACE']), 'asdf'), true);
  assert.equal(passesRule(site(['NO_SPACE']), 'as df'), false);
  // one of the endings, on whole parts of the domain: .co does not let .com through
  const endings = site(['HAS_DOT', 'ENDING_IN'], ['.com', 'co.id']);
  for (const ok of ['asdf.com', 'asdfsadf.CO.ID', 'https://asdf.com/about']) assert.equal(passesRule(endings, ok), true, ok);
  assert.equal(passesRule(endings, 'asdf.net'), false);
  assert.equal(shortRule(endings), 'Valid website (2 parts)');
  assert.equal(passesRule(site(['ENDING_IN'], ['.co']), 'asdf.com'), false);
  assert.equal(fieldRuleError(WEBSITE, [endings], 'asdf.net'), 'Must be a valid website: the ending must be one of ".com", "co.id"');
  const mail = {valueType: 'TEXT' as const, operatorCode: 'VALID_EMAIL', value: JSON.stringify({parts: ['ONE_AT', 'DOMAIN_IN'], list: ['company.co.id']})};
  assert.equal(passesRule(mail, 'budi@company.co.id'), true);
  assert.equal(passesRule(mail, 'budi@other.co.id'), false);
  assert.equal(businessRuleError('TEXT', 'VALID_WEBSITE', JSON.stringify({parts: [], list: []})), 'Tick at least one part');
  assert.equal(businessRuleError('TEXT', 'VALID_WEBSITE', JSON.stringify({parts: ['ENDING_IN'], list: [' ']})), 'Add at least one value to the list');
});

test('no spaces: anywhere in the text, also at the start or the end', () => {
  const rule = {valueType: 'TEXT' as const, operatorCode: 'NO_SPACE', value: 'none'};
  assert.equal(passesRule(rule, 'AB-123/X'), true);
  assert.equal(passesRule(rule, ''), true);
  for (const bad of ['AB 123', ' AB123', 'AB123 ', ' ', 'AB\t123']) assert.equal(passesRule(rule, bad), false, JSON.stringify(bad));
  assert.equal(ruleMessage(rule), 'Spaces are not allowed');
  assert.equal(describeRule(rule), 'No spaces');
  assert.equal(businessRuleError('TEXT', 'NO_SPACE', ''), '');
});

test('one of several texts: contains, starts with, ends with', () => {
  const any = (operatorCode: string, ...list: string[]) => ({valueType: 'TEXT' as const, operatorCode, value: JSON.stringify(list)});
  assert.equal(passesRule(any('CONTAINS_ANY', '.com', '.co'), 'asdfsadf.co.id'), true);
  assert.equal(passesRule(any('CONTAINS_ANY', '.com', '.co'), 'asdf.id'), false);
  assert.equal(passesRule(any('STARTS_ANY', 'PT', 'CV'), 'cv Maju'), true);
  assert.equal(passesRule(any('ENDS_ANY', '.com', '.co.id'), 'asdf.com.sg'), false);
  assert.equal(passesRule(any('ENDS_ANY', '.com'), ''), true);
  assert.equal(describeRule(any('ENDS_ANY', '.com', '.co.id')), 'Ends with one of ".com", ".co.id"');
  assert.equal(ruleMessage(any('STARTS_ANY', 'PT', 'CV')), 'Must start with one of "PT", "CV"');
  assert.equal(businessRuleError('TEXT', 'ENDS_ANY', '[""]'), 'Add at least one value');
  assert.match(businessRuleError('TEXT', 'ENDS_ANY', JSON.stringify(['a'.repeat(100), 'b'.repeat(100), 'c'.repeat(100)])), /too long/);
});

test('a rule can compare with the same field of the establishment deed', () => {
  const r = {valueType: 'DATE' as const, operatorCode: 'GTE', value: '', compareFieldCode: 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-DATE', compareScope: 'ESTABLISHMENT_DEED', compareLabel: 'Deed Date'};
  const valueOf = (key: string) => (key === 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-DATE@ESTABLISHMENT_DEED' ? '2020-05-01' : undefined);
  assert.equal(
    fieldRuleError('FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-DATE', [r], '2020-04-30', valueOf),
    'Must be on or after the Deed Date of the Establishment Deed (1 May 2020)',
  );
  assert.equal(fieldRuleError('FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-DATE', [r], '2020-05-01', valueOf), '');
  assert.equal(businessRuleError('DATE', 'GTE', '', '', 1, 'ESTABLISHMENT_DEED'), 'Choose the field to compare with');
});

test('a row count rule with a condition never reads another field for one value', () => {
  const r = {valueType: 'NUMBER' as const, operatorCode: 'ROWS_GTE', value: '1', conditionFieldCode: 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.TYPE', conditionValue: 'ESTABLISHMENT'};
  const valueOf = () => {
    throw new Error('read');
  };
  assert.equal(fieldRuleError('FAP-FORM.SHAREHOLDERS-MANAGEMENT.SHARE-PERCENTAGE', [r], '60', valueOf), '');
});

test('list rules of the deeds: at least 1 establishment deed, 1 stakeholder in it, shares that add up', async () => {
  const {listRuleGaps} = await import('../src/modules/crm/applications/workflow/business-rule-check');
  const typeRef = {formCode: 'FAP-FORM', sectionCode: 'LEGAL-DEEDS-AMENDMENTS', label: 'Type'};
  const rows = {code: 'AT-LEAST-1', valueType: 'NUMBER' as const, operatorCode: 'ROWS_GTE', value: '1', conditionFieldCode: 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.TYPE', conditionValue: 'ESTABLISHMENT', refs: {'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.TYPE': typeRef}};
  const rules = [
    {...rows, formFieldCode: 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-NUMBER', formCode: 'FAP-FORM', sectionCode: 'LEGAL-DEEDS-AMENDMENTS', sectionName: 'Legal Deeds'},
    {...rows, formFieldCode: 'FAP-FORM.SHAREHOLDERS-MANAGEMENT.SHARE-PERCENTAGE', formCode: 'FAP-FORM', sectionCode: 'SHAREHOLDERS-MANAGEMENT', sectionName: 'Shareholders'},
    {code: 'SUM', valueType: 'NUMBER' as const, operatorCode: 'SUM_EQ', value: '100', formFieldCode: 'FAP-FORM.SHAREHOLDERS-MANAGEMENT.SHARE-PERCENTAGE', formCode: 'FAP-FORM', sectionCode: 'SHAREHOLDERS-MANAGEMENT', sectionName: 'Shareholders', label: 'Share'},
  ];
  const legal = (deeds: any[]) => ({legal: {deeds}});
  const all = () => true;
  // no deed at all: the deed rule; no stakeholder rule (there is no establishment deed to need one)
  assert.deepEqual(listRuleGaps(legal([]), rules, all).map(g => [g.sectionCode, g.operatorCode]), [['LEGAL-DEEDS-AMENDMENTS', 'ROWS_GTE']]);
  // an amendment only: still no establishment deed; the amendment needs no stakeholder
  assert.deepEqual(listRuleGaps(legal([{id: 'a', type: 'amendment', deedNumber: '2', stakeholders: []}]), rules, all).map(g => g.sectionCode), ['LEGAL-DEEDS-AMENDMENTS']);
  // an establishment deed without stakeholders: the stakeholder rule for that deed
  const empty = listRuleGaps(legal([{id: 'e', type: 'establishment', deedNumber: '1', stakeholders: []}]), rules, all);
  assert.deepEqual(empty.map(g => [g.sectionCode, g.group]), [['SHAREHOLDERS-MANAGEMENT', 'e']]);
  // shares 60%: the total rule
  const sixty = listRuleGaps(legal([{id: 'e', type: 'establishment', deedNumber: '1', stakeholders: [{sharePercentage: 60}]}]), rules, all);
  assert.deepEqual(sixty.map(g => g.operatorCode), ['SUM_EQ']);
  assert.deepEqual(listRuleGaps(legal([{id: 'e', type: 'establishment', deedNumber: '1', stakeholders: [{sharePercentage: 60}, {sharePercentage: 40}]}]), rules, all), []);
});

test('a number maximum stops typing, a length rule does not (it shows its message and is refused on save)', async () => {
  const {typingLimitBreak, fieldRuleError} = await import('@liugong/shared');
  const phone = 'FAP-FORM.PRIMARY-CONTACT-PERSON-IN-CHARGE-PIC.PHONE';
  const max15 = {valueType: 'TEXT', operatorCode: 'LEN_LTE', value: '15', compareFieldCode: null, conditionFieldCode: null} as any;
  assert.equal(typingLimitBreak(phone, [max15], '0'.repeat(16)), '', 'a longer text is typed in');
  assert.equal(fieldRuleError(phone, [max15], '0'.repeat(16)), 'Must be at most 15 characters', 'and breaks the rule');
  const nib = 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.NIB';
  const exact13 = {valueType: 'TEXT', operatorCode: 'LEN_EQ', value: '13', compareFieldCode: null, conditionFieldCode: null} as any;
  assert.equal(typingLimitBreak(nib, [exact13], '1'.repeat(14)), '');
  assert.equal(fieldRuleError(nib, [exact13], '1'.repeat(14)), 'Must be exactly 13 characters');
  assert.equal(typingLimitBreak('FAP-FORM.FINANCIAL-STATEMENTS.TOTAL-ASSETS', [{...max15, valueType: 'NUMBER', value: '3'}], '1,000'), '', 'also on a number');
  const rate = 'FAP-FORM.TERMS-AND-CONDITIONS.INTEREST-RATE';
  const atMost = {valueType: 'NUMBER', operatorCode: 'LTE', value: '100', compareFieldCode: null, conditionFieldCode: null} as any;
  assert.equal(typingLimitBreak(rate, [atMost], '100'), '');
  assert.equal(typingLimitBreak(rate, [atMost], '1000'), 'Maximum 100');
  assert.equal(typingLimitBreak(rate, [{...atMost, operatorCode: 'LT'}], '100'), 'Must be less than 100');
  assert.equal(typingLimitBreak(rate, [{...atMost, conditionFieldCode: 'X'}], '1000'), '', 'a rule with a condition is left to the message under the input');
});

test('at most 1 establishment deed: a rows rule with a condition counts only the rows that meet it', async () => {
  const {changedRuleBreaks, listRuleGaps} = await import('../src/modules/crm/applications/workflow/business-rule-check');
  const typeCode = 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.TYPE';
  const atMost = {
    code: 'AT-MOST-1', valueType: 'NUMBER' as const, operatorCode: 'ROWS_LTE', value: '1', conditionFieldCode: typeCode, conditionValue: 'ESTABLISHMENT',
    refs: {[typeCode]: {formCode: 'FAP-FORM', sectionCode: 'LEGAL-DEEDS-AMENDMENTS', label: 'Deed Type'}},
    formFieldCode: 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-NUMBER', formCode: 'FAP-FORM', sectionCode: 'LEGAL-DEEDS-AMENDMENTS', sectionName: 'Legal Deeds', label: 'Deed Number',
  };
  const legal = (...types: string[]) => ({legal: {deeds: types.map((type, i) => ({id: `d${i}`, type, deedNumber: String(i + 1), stakeholders: []}))}});
  assert.deepEqual(changedRuleBreaks(legal('establishment'), legal('establishment', 'amendment', 'amendment'), [atMost], 'LEGAL'), [], 'amendments are not counted');
  assert.deepEqual(changedRuleBreaks(legal('establishment'), legal('establishment', 'establishment'), [atMost], 'LEGAL'), [
    'Deed Number (Legal Deeds): At most 1 row allowed (where Deed Type is Establishment)',
  ]);
  assert.deepEqual(changedRuleBreaks(legal('establishment', 'establishment'), legal('establishment', 'establishment', 'amendment'), [atMost], 'LEGAL'), [], 'stored before the rule: not refused again unless it gets worse');

  // at least 1 stakeholder in every deed (no condition), amendments too
  const everyDeed = {code: 'AT-LEAST-1-ROW', valueType: 'NUMBER' as const, operatorCode: 'ROWS_GTE', value: '1', formFieldCode: 'FAP-FORM.SHAREHOLDERS-MANAGEMENT.SHARE-PERCENTAGE', formCode: 'FAP-FORM', sectionCode: 'SHAREHOLDERS-MANAGEMENT', sectionName: 'Shareholders'};
  assert.deepEqual(listRuleGaps(legal('amendment'), [everyDeed], () => true).map(g => [g.group, g.detail]), [['d0', 'Now 0']]);
  assert.deepEqual(listRuleGaps({legal: {deeds: [{id: 'd0', type: 'amendment', stakeholders: [{sharePercentage: 10}]}]}}, [everyDeed], () => true), []);

  // a deed without a type is stored as the establishment deed when it is the first one: the check reads it so
  const {withStoredDeedTypes} = await import('@liugong/shared');
  const sent = legal('', 'establishment');
  sent.legal.deeds = withStoredDeedTypes(sent.legal.deeds);
  assert.deepEqual(changedRuleBreaks(legal('amendment'), sent, [atMost], 'LEGAL'), ['Deed Number (Legal Deeds): At most 1 row allowed (where Deed Type is Establishment)']);
});

test('a deed type is establishment or amendment: an empty one gets the default, another one is refused', async () => {
  const {storedDeedType, withStoredDeedTypes} = await import('@liugong/shared');
  assert.equal(storedDeedType('', 0), 'establishment');
  assert.equal(storedDeedType(undefined, 1), 'amendment');
  assert.equal(storedDeedType(' ESTABLISHMENT ', 3), 'establishment');
  assert.equal(storedDeedType('amendment', 0), 'amendment');
  assert.throws(() => storedDeedType('foo', 1), (e: any) => e.status === 422 && e.message === 'The deed type must be Establishment or Amendment.');
  assert.throws(() => storedDeedType(5, 1), (e: any) => e.status === 422);
  assert.deepEqual(withStoredDeedTypes([{id: 'a'}, {id: 'b', type: ''}, {id: 'c', type: 'Establishment'}]).map((d: any) => d.type), ['establishment', 'amendment', 'establishment']);
});

test('the save check reads what the save stores, and a rule is checked again when the field it compares with changes', async () => {
  const {changedRuleBreaks} = await import('../src/modules/crm/applications/workflow/business-rule-check');
  const {proposalCardsAfterSave} = await import('../src/modules/crm/applications/repositories/fap-sections.repository');
  const FV = 'FAP-FORM.FACILITY-PROPOSED.FINANCING-VALUE';
  const lt = {
    code: 'DP-LT-FV', formFieldCode: 'FAP-FORM.TERMS-AND-CONDITIONS.DOWN-PAYMENT', formCode: 'FAP-FORM', sectionCode: 'TERMS-AND-CONDITIONS', label: 'Down Payment', sectionName: 'Terms & Conditions',
    valueType: 'NUMBER' as const, operatorCode: 'LT', value: '', compareFieldCode: FV, compareFormCode: 'FAP-FORM', compareSectionCode: 'FACILITY-PROPOSED', compareLabel: 'Financing Value',
  };
  const refused = ['Down Payment (Terms & Conditions): Must be less than Financing Value'];
  const method = 'INSTALLMENT-FINANCING';
  // the detail as it is read: the proposal summary, and the cards read back from it
  const detail = (fv: number, dp: number) => {
    const proposal = {financingMethod: method, financingValue: fv, downPaymentValue: dp};
    return {proposal, financingProposal: proposalCardsAfterSave(proposal, String(fv), undefined)};
  };
  // a page-1 save: the form copy of the terms (as the screen keeps them) and the summary the save stores
  const save = (before: any, fv: number, dpForm: number, dpStored: number) => {
    const form = {facilityProposed: {financingMethod: method, financingValue: String(fv)}, termsInstallmentFinancing: {downPayment: String(dpForm)}};
    const proposal = {...before.proposal, financingValue: fv, downPaymentValue: dpStored};
    return {...before, proposal, financingProposal: {...form, ...proposalCardsAfterSave(proposal, form.facilityProposed.financingValue, before.financingProposal.facilityProposed.financingValue)}};
  };
  const ok = detail(1000, 200);
  assert.deepEqual(changedRuleBreaks(ok, save(ok, 1000, 200, 200), [lt], 'FAP_FORM'), []);
  // the stored copy changed, the form copy did not: what is stored is checked
  assert.deepEqual(changedRuleBreaks(ok, save(ok, 1000, 200, 1500), [lt], 'FAP_FORM'), refused);
  // the compared field changed: the financing value lowered under the down payment
  assert.deepEqual(changedRuleBreaks(ok, save(ok, 100, 200, 200), [lt], 'FAP_FORM'), refused);
  // broken before this save (saved under an older rule): a changed down payment and a changed financing value are checked
  const broken = detail(1000, 1500);
  assert.deepEqual(changedRuleBreaks(broken, save(broken, 1000, 1700, 1700), [lt], 'FAP_FORM'), refused);
  assert.deepEqual(changedRuleBreaks(broken, save(broken, 900, 1500, 1500), [lt], 'FAP_FORM'), refused);
  // nothing of the row changed: the stored break stays valid; corrected: saved
  assert.deepEqual(changedRuleBreaks(broken, save(broken, 1000, 1500, 1500), [lt], 'FAP_FORM'), []);
  assert.deepEqual(changedRuleBreaks(broken, save(broken, 1000, 200, 200), [lt], 'FAP_FORM'), []);
  // an amount typed with separators is stored as a number; a financing value typed as 0 or empty is read from the summary
  assert.equal(proposalCardsAfterSave({financingMethod: method, downPaymentValue: '1.500.000'}, undefined, undefined).termsInstallmentFinancing.downPayment, '1500000');
  assert.equal(proposalCardsAfterSave({financingMethod: method, financingValue: 700}, '0', '900').facilityProposed.financingValue, '700');
  assert.equal(proposalCardsAfterSave({financingMethod: method, financingValue: 700}, undefined, '900').facilityProposed.financingValue, '900', 'not sent: the stored one stays');

  // a field of another screen: its rule is checked again when this save changes the field it compares with
  const deedDate = {
    code: 'D', formFieldCode: 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-DATE', formCode: 'FAP-FORM', sectionCode: 'LEGAL-DEEDS-AMENDMENTS', label: 'Deed Date', sectionName: 'Legal Deeds',
    valueType: 'DATE' as const, operatorCode: 'GTE', value: '', compareFieldCode: 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.NIB-DATE', compareFormCode: 'FAP-FORM', compareSectionCode: 'DEBTOR-IDENTITY-CLASSIFICATION', compareLabel: 'NIB Date',
  };
  const app = (nibDate: string) => ({nibDate, legal: {deeds: [{id: 'd1', type: 'establishment', deedNumber: '1', deedDate: '2020-01-01'}]}});
  assert.deepEqual(changedRuleBreaks(app('2019-01-01'), app('2021-01-01'), [deedDate], 'FAP_FORM'), ['Deed Date (Legal Deeds, deed 1): Must be on or after NIB Date']);
  assert.deepEqual(changedRuleBreaks(app('2019-01-01'), app('2018-01-01'), [deedDate], 'FAP_FORM'), []);
  assert.deepEqual(changedRuleBreaks(app('2021-01-01'), app('2021-01-01'), [deedDate], 'FAP_FORM'), [], 'nothing changed: a stored break stays');
  // a new deed does not make an unchanged deed count as changed (rows are matched by their id)
  const withNew = (nibDate: string) => ({nibDate, legal: {deeds: [{id: 'd2', type: 'amendment', deedNumber: '2', deedDate: '2022-01-01'}, ...app(nibDate).legal.deeds]}});
  assert.deepEqual(changedRuleBreaks(app('2021-01-01'), withNew('2021-01-01'), [deedDate], 'LEGAL'), []);
});

test('a deed is submitted without code checks of its type, people or names: those are rules and Workflow mandatory fields', async () => {
  const {assertDeedSubmittable} = await import('@liugong/shared');
  const actor = {authorities: ['CRM_LEGAL_EDIT', 'CRM_FAP_EDIT', 'CRM_ADMIN'], roles: ['SUPER_ADMIN']} as any;
  const deed = {id: 'd', type: 'amendment', approval: {revision: 1}, stakeholders: [{firstName: '', lastName: '', sharePercentage: 0}]};
  assert.doesNotThrow(() => assertDeedSubmittable({...deed, stakeholders: []}, actor, 1));
  assert.doesNotThrow(() => assertDeedSubmittable(deed, actor, 1));
});

test('Indonesian comma decimals, dot-grouped numbers, and Date objects in business rules', () => {
  const pct = {valueType: 'NUMBER', operatorCode: 'LTE', value: '100'} as const;
  assert.equal(passesRule(pct, '10,5'), true);
  assert.equal(passesRule(pct, '105,5'), false);
  const aboveZero = {valueType: 'NUMBER', operatorCode: 'GT', value: '0'} as const;
  assert.equal(passesRule(aboveZero, '1.500.000'), true);
  assert.equal(passesRule(aboveZero, '-100,5'), false);
  assert.equal(passesRule(aboveZero, null), true);
  const minDate = {valueType: 'DATE', operatorCode: 'GTE', value: '1900-01-01'} as const;
  assert.equal(passesRule(minDate, new Date(2020, 0, 15)), true);
  assert.equal(passesRule(minDate, new Date(1890, 5, 1)), false);
});

test('the establishment deed date against the first amendment deed', async () => {
  const {changedRuleBreaks} = await import('../src/modules/crm/applications/workflow/business-rule-check');
  const dateCode = 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-DATE';
  const typeCode = 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.TYPE';
  const at = {formCode: 'FAP-FORM', sectionCode: 'LEGAL-DEEDS-AMENDMENTS'};
  const onDate = {valueType: 'DATE' as const, value: '', name: null, compareFieldCode: dateCode, compareLabel: 'Deed Date', refs: {[dateCode]: {...at, label: 'Deed Date'}, [typeCode]: {...at, label: 'Type'}}, formFieldCode: dateCode, ...at, sectionName: 'Legal', label: 'Deed Date'};
  const first = {...onDate, code: 'FIRST', operatorCode: 'LTE', compareScope: 'FIRST_AMENDMENT_DEED' as const, conditionFieldCode: typeCode, conditionValue: 'ESTABLISHMENT'};
  const amendment = {...onDate, code: 'AMENDMENT', operatorCode: 'GTE', compareScope: 'ESTABLISHMENT_DEED' as const};
  const legal = (est: string, ...amd: (string | null)[]) => ({
    legal: {deeds: [{id: 'e', type: 'establishment', deedNumber: '1', deedDate: est, stakeholders: []}, ...amd.map((deedDate, i) => ({id: `a${i}`, type: 'amendment', deedNumber: String(i + 2), deedDate, stakeholders: []}))]},
  });
  const breaks = (before: any, after: any, rules: any[] = [first, amendment]) => changedRuleBreaks(before, after, rules, 'LEGAL');
  const before = legal('2020-01-01', '2024-07-19', '2021-06-01');

  assert.deepEqual(breaks(before, legal('2021-06-01', '2024-07-19', '2021-06-01')), [], 'the same day is allowed');
  // past the earliest amendment, whatever the order of the list, also when it is past both: one message, at the deed that was changed
  const late = 'Deed Date (Legal, deed 1): Must be on or before the Deed Date of the First Amendment Deed (1 Jun 2021)';
  assert.deepEqual(breaks(before, legal('2021-06-02', '2024-07-19', '2021-06-01')), [late]);
  assert.deepEqual(breaks(before, legal('2025-01-01', '2024-07-19', '2021-06-01')), [late]);
  // the amendment changed: the message is at the amendment
  assert.deepEqual(breaks(before, legal('2020-01-01', '2024-07-19', '2019-12-31')), ['Deed Date (Legal, deed 3): Must be on or after the Deed Date of the Establishment Deed (1 Jan 2020)']);
  // with the new rule switched off the old one still refuses it
  assert.deepEqual(breaks(before, legal('2021-06-02', '2024-07-19', '2021-06-01'), [amendment]), ['Deed Date (Legal, deed 3): Must be on or after the Deed Date of the Establishment Deed (2 Jun 2021)']);
  // no amendment, or one without a date: not checked
  assert.deepEqual(breaks(legal('2020-01-01'), legal('2026-01-01')), []);
  assert.deepEqual(breaks(legal('2020-01-01', null), legal('2026-01-01', null)), []);
  // dates that were already wrong do not block another save
  assert.deepEqual(breaks(legal('2025-01-01', '2021-06-01'), legal('2025-01-01', '2021-06-01')), []);
});
