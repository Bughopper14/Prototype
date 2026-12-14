/** The columns of the Pre-analysis lists as form fields (packages/shared/src/pa-list-columns.ts): read per row by the server, checked per row by the rules. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {fieldKind, paListColumn, PA_LIST_COLUMNS, ruleValueType} from '@liugong/shared';

const CG = 'PRE-ANALYSIS-FORM.CUSTOMER-GROUP-BACKGROUND';
const at = (code: string) => {
  const [formCode, sectionCode] = code.split('.');
  return {formCode, sectionCode, code};
};

test('every list column is known with its type and list', () => {
  assert.equal(new Set(PA_LIST_COLUMNS.map(c => c.code)).size, PA_LIST_COLUMNS.length);
  assert.equal(paListColumn(`${CG}.UBO-NAME`)?.listCode, `${CG}.UBO-INFO`);
  assert.equal(ruleValueType(`${CG}.UBO-DATE-OF-BIRTH`), 'DATE');
  assert.equal(ruleValueType('PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION-QTY'), 'NUMBER');
  assert.equal(fieldKind('PRE-ANALYSIS-FORM.CROSS-CHECK-WITH-DEALER-LMI.SLIK-PEFINDO-NOTES'), 'NOTES');
  assert.equal(fieldKind(`${CG}.UBO-NAME`), 'TEXT');
});

test('the server reads a list column once per row', async () => {
  const {readFieldValues} = await import('../src/modules/crm/applications/workflow/mandatory-check');
  const detail = {
    preAnalysis: {
      uboInfo: [{name: 'Budi', dateOfBirth: '1980-01-02'}, {name: '', dateOfBirth: ''}],
      currentProjects: [{headName: 'PT A', projects: [{projectName: 'Road', location: 'Jakarta', scope: '', startYear: '2024'}]}, {headName: '', projects: []}],
      unitComposition: [{kategoriAset: 'HE', brand: 'LG', qty: 0}],
      signatories: [{role: 'Propose by :', name: 'Andi', position: 'Sales'}],
    },
  };
  assert.deepEqual(readFieldValues(detail, at(`${CG}.UBO-NAME`))?.entries.map(e => [e.item, e.value]), [['UBO 1', 'Budi'], ['UBO 2', '']]);
  assert.deepEqual(readFieldValues(detail, at('PRE-ANALYSIS-FORM.PROJECT-INFORMATION.CURRENT-PROJECTS-HEAD-NAME'))?.entries.map(e => e.value), ['PT A', '']);
  assert.deepEqual(readFieldValues(detail, at('PRE-ANALYSIS-FORM.PROJECT-INFORMATION.CURRENT-PROJECTS-SCOPE'))?.entries.map(e => [e.item, e.value]), [['Current Project 1.1', '']]);
  // a qty of 0 is a blank cell
  assert.deepEqual(readFieldValues(detail, at('PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION-QTY'))?.entries.map(e => e.value), ['']);
  assert.deepEqual(readFieldValues(detail, at('PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.SIGNATORY-NAME'))?.entries.map(e => e.value), ['Andi']);
  // no row: nothing to check (the list field itself says whether a row is needed)
  assert.deepEqual(readFieldValues({preAnalysis: {}}, at(`${CG}.MILESTONES-YEAR`))?.entries, []);
  assert.equal(readFieldValues(detail, at(`${CG}.UBO-NAME`))?.target, 'PRE_ANALYSIS');
});

test('a rule on a list column is checked on every changed row', async () => {
  const {changedRuleBreaks} = await import('../src/modules/crm/applications/workflow/business-rule-check');
  const rule = {code: 'NO-DIGITS', name: 'No digits', valueType: 'TEXT', operatorCode: 'NO_DIGIT', value: 'none', formFieldCode: `${CG}.UBO-NAME`, formCode: 'PRE-ANALYSIS-FORM', sectionCode: 'CUSTOMER-GROUP-BACKGROUND', label: 'UBO Name', sectionName: 'Customer & Group Background'} as any;
  const pa = (...names: string[]) => ({preAnalysis: {uboInfo: names.map(name => ({name, dateOfBirth: ''}))}});
  assert.deepEqual(changedRuleBreaks(pa('Budi'), pa('Budi', 'Rina 2'), [rule], 'PRE_ANALYSIS'), ['UBO Name (Customer & Group Background, UBO 2): Digits are not allowed']);
  // a value stored before the rule stays valid while it is not changed
  assert.deepEqual(changedRuleBreaks(pa('Old 7'), pa('Old 7', 'Rina'), [rule], 'PRE_ANALYSIS'), []);
});

test('a milestone year is a number: digits only, up to four of them', async () => {
  assert.equal(ruleValueType(`${CG}.MILESTONES-YEAR`), 'NUMBER');
  assert.equal(fieldKind(`${CG}.MILESTONES-YEAR`), 'NUMBER');
  const {toWrite} = await import('../src/modules/crm/preanalysis/store/form-mapping');
  assert.deepEqual(toWrite({milestones: [{year: ' 2001 ', milestone: 'Founded'}, {year: '', milestone: 'Next step'}]}).milestones, [
    {year: 2001, milestone: 'Founded'},
    {year: null, milestone: 'Next step'},
  ]);
  for (const year of ['Q1 2024', 'Nov-24', '20245', '20.1'])
    assert.throws(() => toWrite({milestones: [{year, milestone: 'x'}]}), /Milestone Year \(row 1\) must be a year \(digits only\)/);
});
