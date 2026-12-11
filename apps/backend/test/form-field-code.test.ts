/** Form field codes (packages/shared/src/form-field-code.ts): form.section.field, and where a field's value is saved read from it. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {fieldCodeOf, fieldKeyOfCode, fieldPartOfCode, formOfSection, FORM_SECTION, splitFieldCode} from '@liugong/shared';

test('a field code is form.section.field; the value is saved under the field part in camelCase', () => {
  assert.deepEqual(splitFieldCode('FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.EMAIL'), {formCode: 'FAP-FORM', sectionCode: 'REGISTRATION-OFFICE-COMPANY-DOMICILE', part: 'EMAIL'});
  assert.equal(fieldKeyOfCode('FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.EMAIL'), 'email');
  assert.equal(fieldKeyOfCode('FAP-FORM.BUSINESS-PROFILE-DEED-LEGALITY.LATEST-DEED-NO'), 'latestDeedNo');
  assert.equal(fieldKeyOfCode('FAP-FORM.TERMS-AND-CONDITIONS.DOWN-PAYMENT'), 'downPayment');
  assert.equal(fieldPartOfCode('FAP-FORM.DOCUMENT-REQUIREMENTS.COMPANY-PROFILE'), 'COMPANY-PROFILE');
});

test('the form of a section comes from its FORM_SECTION name, and a code is made back from the section and the key', () => {
  assert.equal(formOfSection(FORM_SECTION.FAP_DEBTOR), 'FAP-FORM');
  assert.equal(formOfSection(FORM_SECTION.PA_GENERAL), 'PRE-ANALYSIS-FORM');
  assert.equal(formOfSection('UNKNOWN'), '');
  assert.equal(fieldCodeOf(FORM_SECTION.FAP_REGISTRATION, 'email'), 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.EMAIL');
  assert.equal(fieldCodeOf(FORM_SECTION.PA_GENERAL, 'dealerPic'), 'PRE-ANALYSIS-FORM.GENERAL-INFORMATION.DEALER-PIC');
  for (const code of ['FAP-FORM.UNIT-REALIZATION-PLAN.NLG-TRUCK', 'FAP-FORM.BUSINESS-PROFILE-DEED-LEGALITY.LATEST-DEED-NO']) {
    const {sectionCode} = splitFieldCode(code);
    assert.equal(fieldCodeOf(sectionCode, fieldKeyOfCode(code)), code);
  }
});

test('the mandatory check reads each financing proposal section, terms only for the chosen method', async () => {
  const {evaluateMandatoryRules} = await import('../src/modules/crm/applications/workflow/mandatory-check');
  const rule = (code: string, fieldLabel: string) => {
    const {formCode, sectionCode} = splitFieldCode(code);
    return {stageCode: 'S', formCode, sectionCode, section: sectionCode, code, fieldLabel, enforceable: true};
  };
  const rules = [
    rule('FAP-FORM.FACILITY-PROPOSED.FINANCING-VALUE', 'Financing Value'),
    rule('FAP-FORM.TERMS-AND-CONDITIONS.INTEREST-RATE', 'Interest Rate'),
    rule('FAP-FORM.DOCUMENT-REQUIREMENTS.COMPANY-PROFILE', 'Company Profile'),
    rule('FAP-FORM.UNIT-REALIZATION-PLAN.LG-HE', 'Liugong HE'),
    rule('FAP-FORM.PROPOSAL-NOTES.NOTES', 'Notes'),
  ];
  const gaps = (fp: any) => evaluateMandatoryRules({financingProposal: fp}, rules, () => undefined).gaps.map(g => g.label);
  assert.deepEqual(gaps({facilityProposed: {financingValue: '', financingMethod: ''}, realizationPlan: {lgHe: ''}, notes: ''}), ['Financing Value', 'Company Profile', 'Liugong HE', 'Notes']);
  assert.deepEqual(
    gaps({facilityProposed: {financingValue: '5', financingMethod: 'FINANCIAL-LEASE'}, termsFinancialLease: {interestRate: ''}, realizationPlan: {lgHe: 2}, notes: 'x', documentRequirements: {'COMPANY-PROFILE': true}}),
    ['Interest Rate'],
  );
});
