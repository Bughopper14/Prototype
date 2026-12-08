import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {deedMandatoryGaps, formatDeedMandatoryError, isStakeholderFieldEmpty} from '@liugong/shared';

describe('isStakeholderFieldEmpty', () => {
  it('treats blank values and placeholders as empty while keeping zero numeric values valid', () => {
    assert.equal(isStakeholderFieldEmpty('firstName', undefined), true);
    assert.equal(isStakeholderFieldEmpty('firstName', null), true);
    assert.equal(isStakeholderFieldEmpty('firstName', '   '), true);
    assert.equal(isStakeholderFieldEmpty('citizenship', '-'), true);
    assert.equal(isStakeholderFieldEmpty('postalCode', '00000'), true);
    assert.equal(isStakeholderFieldEmpty('firstName', '00000'), false);
    assert.equal(isStakeholderFieldEmpty('depositedCapital', 0), false);
    assert.equal(isStakeholderFieldEmpty('primaryCapital', '0'), false);
  });
});

describe('deedMandatoryGaps', () => {
  const deedMandatoryKeys = ['deedNumber', 'deedDate', 'remarks'];
  const stakeholderMandatoryKeys = ['positions', 'sharePercentage', 'depositedCapital', 'primaryCapital', 'citizenship', 'postalCode'];

  it('detects empty mandatory fields on the deed and inline stakeholders', () => {
    const deed = {
      id: 'd1',
      type: 'amendment',
      deedNumber: '03/QA/2026',
      deedDate: '',
      remarks: '<p><br></p>',
      stakeholders: [
        {
          firstName: 'MIRA',
          lastName: 'SETIAWAN',
          positions: 'Board of Directors',
          sharePercentage: 100,
          depositedCapital: null,
          primaryCapital: undefined,
          citizenship: '-',
          postalCode: '00000',
        },
      ],
    };

    const gaps = deedMandatoryGaps(deed, {
      deedMandatoryKeys,
      stakeholderMandatoryKeys,
      deedLabels: {deedDate: 'Deed Date', remarks: 'Remarks'},
      stakeholderLabels: {depositedCapital: 'Paid-Up Capital', primaryCapital: 'Subscribed Capital'},
    });

    assert.deepEqual(
      gaps.deedMissing.map(f => f.key),
      ['deedDate', 'remarks'],
    );
    assert.equal(gaps.stakeholderMissing.length, 1);
    assert.equal(gaps.stakeholderMissing[0].name, 'MIRA SETIAWAN');
    assert.deepEqual(
      gaps.stakeholderMissing[0].fields.map(f => f.key),
      ['depositedCapital', 'primaryCapital', 'citizenship', 'postalCode'],
    );
    assert.equal(gaps.stakeholderMissing[0].fields[0].label, 'Paid-Up Capital');

    const msg = formatDeedMandatoryError(deed, gaps);
    assert.match(msg, /Deed 03\/QA\/2026/);
    assert.match(msg, /Deed Date, Remarks/);
    assert.match(msg, /MIRA SETIAWAN: Paid-Up Capital, Subscribed Capital/);
  });

  it('passes when all mandatory deed and stakeholder fields are filled', () => {
    const deed = {
      id: 'd2',
      type: 'establishment',
      deedNumber: '01/EST/2026',
      deedDate: '2026-01-10',
      remarks: '<p>Initial deed</p>',
      stakeholders: [
        {
          firstName: 'Budi',
          lastName: 'Santoso',
          positions: 'Commissioner',
          sharePercentage: 100,
          depositedCapital: 500000000,
          primaryCapital: 500000000,
          citizenship: 'WNI',
          postalCode: '12950',
        },
      ],
    };

    const gaps = deedMandatoryGaps(deed, {deedMandatoryKeys, stakeholderMandatoryKeys});
    assert.deepEqual(gaps, {deedMissing: [], stakeholderMissing: []});
    assert.equal(formatDeedMandatoryError(deed, gaps), '');
  });
});
