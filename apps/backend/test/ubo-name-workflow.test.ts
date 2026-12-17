import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {toWrite} from '../src/modules/crm/preanalysis/store/form-mapping';
import {mandatoryGaps, type FieldRule} from '../src/modules/crm/applications/workflow/mandatory-check';

const UBO_NAME: FieldRule = {
  stageCode: 'PA', formCode: 'PRE-ANALYSIS-FORM', sectionCode: 'CUSTOMER-GROUP-BACKGROUND', section: 'Customer Group Background',
  code: 'PRE-ANALYSIS-FORM.CUSTOMER-GROUP-BACKGROUND.UBO-NAME', fieldLabel: 'UBO Name', enforceable: true,
};
const uboInfo = [{name: 'Hendra Wijaya', dateOfBirth: '1970-02-01'}, {name: '', dateOfBirth: '1975-05-12'}];

describe('UBO name follows the workflow', () => {
  it('a UBO with a date of birth and no name is saved (no hard 422)', () => {
    assert.deepEqual(toWrite({uboInfo}).ubos, [{name: 'Hendra Wijaya', dateOfBirth: '1970-02-01'}, {name: '', dateOfBirth: '1975-05-12'}]);
  });
  it('UBO Name mandatory in the workflow: the stage submit lists the UBO without a name', () => {
    const gaps = mandatoryGaps({preAnalysis: {uboInfo}}, [UBO_NAME], () => 'Pre-analysis');
    assert.equal(gaps.length, 1);
    assert.equal(gaps[0].label, 'UBO Name');
  });
  it('UBO Name not mandatory: nothing is asked', () => {
    assert.deepEqual(mandatoryGaps({preAnalysis: {uboInfo}}, [], () => undefined), []);
  });
});
