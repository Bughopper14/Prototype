import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {latestRounds, lowerOpen, scopeApproved, stateOf} from '../src/modules/crm/approvals/approvals.service';

/** A step as the approval rounds hold it; only what the rules read is set. */
const step = (o: Record<string, unknown>) =>
  ({
    id: Math.random().toString(36).slice(2),
    applicationId: 'a1',
    workflowFreezeId: 'w1',
    roundNo: 1,
    code: 'S',
    name: 'Step',
    scope: 'STAGE',
    checklistId: null,
    sectionCode: null,
    subjectId: null,
    stageCode: 'FAP',
    groupCode: 'G1',
    documentCode: null,
    sortOrder: 1,
    authorityName: 'CRM_X_APPROVE',
    isPicMarketing: false,
    status: 'PENDING',
    ...o,
  }) as any;

const template = (o: Record<string, unknown>) =>
  ({id: 't', workflowFreezeId: 'w1', code: 'T', name: 'T', scope: 'STAGE', stageCode: 'FAP', groupCode: 'G1', documentCode: null, sectionCode: null, sortOrder: 1, authorityName: 'X', isPicMarketing: false, ...o}) as any;

const base = {templates: [], steps: [], stageCodes: ['FAP'], submittedStageCodes: new Set<string>(), documents: [], rows: []};

describe('latestRounds', () => {
  it('keeps only the newest round of each scope', () => {
    const steps = [step({roundNo: 1, status: 'REJECTED'}), step({roundNo: 2, status: 'PENDING'}), step({roundNo: 1, stageCode: 'ICLF'})];
    const latest = latestRounds(steps);
    assert.equal(latest.get('STAGE:FAP')?.length, 1);
    assert.equal(latest.get('STAGE:FAP')?.[0].roundNo, 2);
    assert.equal(latest.get('STAGE:ICLF')?.[0].roundNo, 1);
  });
});

describe('stateOf', () => {
  it('is REJECTED while a step of the newest round is rejected', () => {
    assert.equal(stateOf({...base, steps: [step({status: 'REJECTED'})]}), 'REJECTED');
  });
  it('a resubmit (newer round) clears an old rejection', () => {
    assert.equal(stateOf({...base, steps: [step({roundNo: 1, status: 'REJECTED'}), step({roundNo: 2, status: 'PENDING'})]}), 'IN_APPROVAL');
  });
  it('is APPROVED only when every required scope is approved and every stage is submitted', () => {
    const t = [template({})];
    const steps = [step({status: 'APPROVED'})];
    assert.equal(stateOf({...base, templates: t, steps, submittedStageCodes: new Set(['FAP'])}), 'APPROVED');
    assert.equal(stateOf({...base, templates: t, steps, submittedStageCodes: new Set()}), 'IN_PROGRESS');
  });
  it('is IN_PROGRESS when a required scope has no round yet', () => {
    assert.equal(stateOf({...base, templates: [template({})], submittedStageCodes: new Set(['FAP'])}), 'IN_PROGRESS');
  });
});

describe('scopeApproved', () => {
  it('a scope without approval counts as approved', () => {
    assert.equal(scopeApproved([], [], {type: 'STAGE', stageCode: 'FAP'}), true);
  });
  it('a scope with approval needs its newest round approved', () => {
    const t = [template({})];
    assert.equal(scopeApproved(t, [step({status: 'PENDING'})], {type: 'STAGE', stageCode: 'FAP'}), false);
    assert.equal(scopeApproved(t, [step({status: 'APPROVED'})], {type: 'STAGE', stageCode: 'FAP'}), true);
  });
});

describe('lowerOpen', () => {
  it('counts documents under a stage that are not approved yet', () => {
    const steps = [step({scope: 'DOCUMENT', checklistId: 'c1', status: 'PENDING'}), step({scope: 'DOCUMENT', checklistId: 'c2', status: 'APPROVED'})];
    assert.equal(lowerOpen(steps, {type: 'STAGE', stageCode: 'FAP'}, ['FAP']), 1);
  });
  it('is 0 for a document or section scope', () => {
    assert.equal(lowerOpen([step({scope: 'DOCUMENT', checklistId: 'c1'})], {type: 'DOCUMENT'}, []), 0);
  });
});
