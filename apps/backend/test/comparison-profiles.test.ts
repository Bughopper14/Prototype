/** The signed documents compared and approved through a section (FAP, Pre-analysis), the stage progress for both, and the fixed order of the investment plan. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {COMPARISON_PROFILES, comparisonProfileOfDocument, comparisonProfileOfSection} from '@liugong/shared';
import {fromRows, type PaRows} from '../src/modules/crm/preanalysis/store/form-mapping';
import {calculateWeightedStageProgress} from '../src/modules/crm/applications/workflow/stage-progress';

test('profiles are found by section and by document, and nothing else matches', () => {
  assert.equal(comparisonProfileOfSection('DOCUMENT-COMPARISON')?.document, 'FAP');
  assert.equal(comparisonProfileOfSection('PA-DOCUMENT-COMPARISON')?.document, 'PREANALYSIS');
  assert.equal(comparisonProfileOfDocument('PREANALYSIS')?.section, 'PA-DOCUMENT-COMPARISON');
  assert.equal(comparisonProfileOfSection('LEGAL-DEEDS-AMENDMENTS'), undefined);
  assert.equal(comparisonProfileOfDocument(null), undefined);
  assert.equal(new Set(COMPARISON_PROFILES.map(p => p.section)).size, COMPARISON_PROFILES.length);
});

const counts = {form: {total: 0, completed: 0}, legal: {completed: 0, columns: 0}, documents: {total: 0, completed: 0}} as any;
const pad = (extra: Record<string, unknown>) => ({stageCode: 'PA', mandatoryCounts: counts, comparisonRequiredOnStage: false, fapHasOwnApproval: false, comparisonStale: false, mergedGapsCount: 1, ...extra}) as any;

test('stage progress follows the Pre-analysis comparison approval like the FAP one', () => {
  const places = [{scope: 'SECTION', sectionCode: 'PA-DOCUMENT-COMPARISON', stageCode: 'PA'}];
  const doc = {id: 'd1', documentCode: 'PREANALYSIS', stageCode: 'PA', isMandatory: true, files: [{id: 'f'}], approvalStatus: 'NOT_STARTED'};
  const none = calculateWeightedStageProgress(pad({detail: {approvalPlaces: places, documentChecks: [doc], paComparisonApproval: {state: 'NOT_STARTED'}}, pa: {comparisonRequiredOnStage: false, hasOwnApproval: false, comparisonStale: false}}));
  const approved = calculateWeightedStageProgress(
    pad({detail: {approvalPlaces: places, documentChecks: [doc], paComparisonApproval: {state: 'APPROVED'}}, pa: {comparisonRequiredOnStage: false, hasOwnApproval: false, comparisonStale: false}}),
  );
  assert.ok(none < approved, `${none} should be below ${approved}`);
  assert.equal(approved, 99);
});

test('the investment plan reads in the order of the master, not in the order of the rows', () => {
  const masters = {
    projectStatus: new Map(),
    recommendation: new Map(),
    option: new Map([['a', 'SD'], ['b', 'TENOR'], ['c', 'RATE']]),
    optionOrder: new Map([['TENOR', 1], ['RATE', 2], ['SD', 5]]),
    role: new Map(),
  };
  const rows = (ids: string[]): PaRows => ({header: {}, groups: [], projects: [], choices: ids.map(option_id => ({option_id, is_selected: 1})), ubos: [], milestones: [], units: [], slik: [], lenders: [], suggestions: [], competitors: [], signatories: []}) as any;
  const one = fromRows(rows(['a', 'b', 'c']), masters as any, {});
  const two = fromRows(rows(['c', 'a', 'b']), masters as any, {});
  assert.deepEqual(one.investmentPlanSelected, ['TENOR', 'RATE', 'SD']);
  assert.deepEqual(two.investmentPlanSelected, one.investmentPlanSelected);
});
