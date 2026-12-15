/** What closes when a stage is submitted (file-locks): signed documents, Legal, documents without a form, and what a rejection opens again. */
import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {lockDocument} from '../src/modules/crm/applications/workflow/file-locks';
import {comparisonFileSubmittedInRounds} from '../src/modules/crm/applications/workflow/file-approval';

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
  it('a KTP with an approval of its own follows only that approval, like NIB: an opened deed does not open its approved file', () => {
    const ktp = (status: string | null) => ({files: [{id: 'k1', createdAt: '2026-12-01T10:00:00Z', approvalStatus: status, stakeholderId: 's1'}]});
    const openedDeed = [{frozen: false, submittedAt: null, stakeholderIds: ['s1']}];
    const frozenDeed = [{frozen: true, submittedAt: '2026-12-02T09:00:00Z', stakeholderIds: ['s1']}];
    // stage rejected (form open), deed opened again with it
    assert.equal(lockDocument(ktp('APPROVED'), {ownApproval: true, stageSubmittedAt: [], fapStage: open, deeds: openedDeed}).files[0].locked, true);
    assert.equal(lockDocument(ktp(null), {ownApproval: false, stageSubmittedAt: [], fapStage: open, deeds: openedDeed}).files[0].locked, false);
    // its own approval opened again (ticked): the file opens although the deed is still approved
    const reopened = {...ktp('APPROVED'), approvalStatus: 'REJECTED'};
    assert.equal(lockDocument(reopened, {ownApproval: true, stageSubmittedAt: [], fapStage: open, deeds: frozenDeed}).files[0].locked, false);
    assert.equal(lockDocument(ktp(null), {ownApproval: false, stageSubmittedAt: [], fapStage: open, deeds: frozenDeed}).files[0].locked, true);
    // an approved deed still locks the file before the KTP's own approval started (it cannot be deleted under the approved deed)
    assert.equal(lockDocument(ktp(null), {ownApproval: true, stageSubmittedAt: [], fapStage: open, deeds: frozenDeed}).files[0].locked, true);
    // and an opened deed leaves a KTP that was never approved open
    assert.equal(lockDocument(ktp(null), {ownApproval: true, stageSubmittedAt: [], fapStage: open, deeds: openedDeed}).files[0].locked, false);
  });
  it('a document without a stage state (nothing known) stays open', () => {
    assert.equal(lockDocument(doc(), {ownApproval: false, stageSubmittedAt: []}).addLocked, false);
  });
});

describe('comparisonFileSubmittedInRounds (Re-scan OCR and remarks lock)', () => {
  const fileAt = (id: string, createdAt: string) => ({id, isCurrent: true, createdAt});
  const roundAt = (scope: string, startedAt: string, extra: Record<string, any> = {}) => ({
    scope,
    ...extra,
    steps: [{code: 'L1', status: 'REJECTED', startedAt}],
  });

  it('stays false before any round covers the uploaded file', () => {
    const d = {id: 'chk-1', files: [fileAt('f1', '2026-12-01T10:00:00Z')]};
    assert.equal(comparisonFileSubmittedInRounds(d, 'DOCUMENT-COMPARISON', 'FAP-STAGE', []), false);
  });

  it('locks once a comparison section, document, or stage round started on the file, even if rejected', () => {
    const f1 = fileAt('f1', '2026-12-01T10:00:00Z');
    assert.equal(
      comparisonFileSubmittedInRounds({id: 'chk-1', files: [f1]}, 'DOCUMENT-COMPARISON', 'FAP-STAGE', [
        roundAt('SECTION', '2026-12-01T10:05:00Z', {sectionCode: 'DOCUMENT-COMPARISON'}),
      ]),
      true,
    );
    assert.equal(
      comparisonFileSubmittedInRounds({id: 'chk-1', files: [f1]}, 'PA-DOCUMENT-COMPARISON', 'PRE-ANALYSIS', [
        roundAt('DOCUMENT', '2026-12-01T10:05:00Z', {checklistId: 'chk-1'}),
      ]),
      true,
    );
    assert.equal(
      comparisonFileSubmittedInRounds({id: 'chk-1', files: [f1]}, 'PA-DOCUMENT-COMPARISON', 'PRE-ANALYSIS', [
        roundAt('STAGE', '2026-12-01T10:05:00Z', {stageCode: 'PRE-ANALYSIS'}),
      ]),
      true,
    );
  });

  it('unlocks again as soon as a newer file is uploaded after the rejected round', () => {
    const f2 = fileAt('f2', '2026-12-01T10:10:00Z');
    assert.equal(
      comparisonFileSubmittedInRounds({id: 'chk-1', files: [f2]}, 'DOCUMENT-COMPARISON', 'FAP-STAGE', [
        roundAt('SECTION', '2026-12-01T10:05:00Z', {sectionCode: 'DOCUMENT-COMPARISON'}),
      ]),
      false,
    );
  });
});
