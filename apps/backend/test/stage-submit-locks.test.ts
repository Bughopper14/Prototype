/** What closes when a stage is submitted (file-locks): signed documents, Legal, documents without a form, and what a rejection opens again. */
import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {lockDocument} from '../src/modules/crm/applications/workflow/file-locks';

const doc = (over: any = {}) => ({files: [{id: 'f1', createdAt: '2026-12-01T10:00:00Z', approvalStatus: null}], ...over});
const submitted = {locked: true, lockedAt: '2026-12-02T10:00:00Z', closed: false};
const open = {locked: false, closed: false};
const approved = {locked: true, lockedAt: '2026-12-02T10:00:00Z', closed: true};

describe('addLocked when the stage is submitted', () => {
  it('a document of a form takes nothing new after the stage is submitted, and still takes it before', () => {
    assert.equal(lockDocument(doc(), {ownApproval: false, stageSubmittedAt: [], fapStage: submitted}).addLocked, true);
    assert.equal(lockDocument(doc(), {ownApproval: false, stageSubmittedAt: [], fapStage: open}).addLocked, false);
  });
  it('the signed document and Legal close with the stage too (they used to stay open until the stage was approved)', () => {
    assert.equal(lockDocument(doc(), {ownApproval: false, stageSubmittedAt: [], fapStage: submitted, deeds: []}).addLocked, true);
    assert.equal(lockDocument(doc(), {ownApproval: false, stageSubmittedAt: [], fapStage: approved, deeds: []}).addLocked, true);
  });
  it('a rejected document is open again while the stage is submitted', () => {
    const rejected = doc({approvalStatus: 'REJECTED'});
    assert.equal(lockDocument(rejected, {ownApproval: true, stageSubmittedAt: [], fapStage: submitted}).addLocked, false);
  });
  it('a deed that needs changes keeps the deed documents open; an approved stage closes them anyway', () => {
    const deeds = [{frozen: false, submittedAt: null, stakeholderIds: []}];
    assert.equal(lockDocument(doc(), {ownApproval: false, stageSubmittedAt: [], fapStage: submitted, deeds}).addLocked, false);
    assert.equal(lockDocument(doc(), {ownApproval: false, stageSubmittedAt: [], fapStage: approved, deeds}).addLocked, true);
    const allFrozen = [{frozen: true, submittedAt: '2026-12-02T09:00:00Z', stakeholderIds: []}];
    assert.equal(lockDocument(doc(), {ownApproval: false, stageSubmittedAt: [], fapStage: submitted, deeds: allFrozen}).addLocked, true);
  });
  it('a document without a stage state (nothing known) stays open', () => {
    assert.equal(lockDocument(doc(), {ownApproval: false, stageSubmittedAt: []}).addLocked, false);
  });
});
