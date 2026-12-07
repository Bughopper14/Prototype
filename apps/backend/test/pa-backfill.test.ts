/** Which data an old signed Pre-analysis file is compared with (backfill rules). */
import assert from 'node:assert/strict';
import test from 'node:test';
import {chooseBackfillSource} from '../src/modules/crm/preanalysis/comparison/pa-backfill';

const t = (s: string) => new Date(`2026-12-04T${s}Z`);
const freeze = (id: string, status: string, at: string, version: number) => ({id, status, frozenAt: t(at), version});

test('the first freeze after the upload is the form of that moment', () => {
  const s = chooseBackfillSource({
    uploadedAt: t('09:00:00'),
    nextUploadedAt: null,
    freezes: [freeze('u', 'UPLOADED', '09:00:01', 1), freeze('b', 'APPROVED', '09:30:00', 3), freeze('a', 'SUBMITTED', '09:10:00', 2)],
    formUpdatedAt: t('10:00:00'),
  });
  assert.deepEqual(s, {rule: 'FREEZE', freezeId: 'a', frozenAt: t('09:10:00')});
});

test('a freeze made after the next file was uploaded does not belong to the older file', () => {
  const s = chooseBackfillSource({uploadedAt: t('09:00:00'), nextUploadedAt: t('09:05:00'), freezes: [freeze('a', 'SUBMITTED', '09:10:00', 1)], formUpdatedAt: t('08:00:00')});
  assert.equal(s.rule, 'LIVE_EXACT');
});

test('without a freeze the live form is used: exact when unchanged since the upload, else the best known', () => {
  const base = {uploadedAt: t('09:00:00'), nextUploadedAt: null, freezes: []};
  assert.deepEqual(chooseBackfillSource({...base, formUpdatedAt: t('08:00:00')}), {rule: 'LIVE_EXACT', frozenAt: t('09:00:00')});
  assert.deepEqual(chooseBackfillSource({...base, formUpdatedAt: t('11:00:00')}), {rule: 'LIVE_LATER', frozenAt: t('11:00:00')});
  assert.deepEqual(chooseBackfillSource({...base, formUpdatedAt: null}), {rule: 'NONE'});
});
