import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {DEED_FILE_FIELD, deedIdentityFileError, deedMandatoryGaps, formatDeedMandatoryError, isStakeholderFieldEmpty} from '@liugong/shared';
import {mandatoryGaps} from '../src/modules/crm/applications/workflow/mandatory-check';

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

describe('deed file field', () => {
  const options = {deedMandatoryKeys: [DEED_FILE_FIELD.key], stakeholderMandatoryKeys: []};

  it('is missing on a deed without its own file and filled by the linked file', () => {
    assert.deepEqual(deedMandatoryGaps({deedNumber: '1'}, options).deedMissing, [{key: 'deedFile', label: 'Deed File'}]);
    assert.deepEqual(deedMandatoryGaps({deedNumber: '1', documentId: 'file-1'}, options).deedMissing, []);
  });

  it('lists every deed without a file at the stage check, not the deeds that have one', () => {
    const rule = {stageCode: 'FAP-STAGE', formCode: 'FAP-FORM', sectionCode: 'LEGAL-DEEDS-AMENDMENTS', section: 'Legal Deeds', code: DEED_FILE_FIELD.code, fieldLabel: 'Deed File', enforceable: true};
    const detail = {legal: {deeds: [{id: 'a', deedNumber: '12', documentId: 'file-1'}, {id: 'b', deedNumber: '45', documentId: null}]}};
    const gaps = mandatoryGaps(detail, [rule], () => undefined);
    assert.equal(gaps.length, 1);
    assert.equal(gaps[0].target, 'LEGAL');
    assert.match(String(gaps[0].detail), /deed 45/);
    assert.doesNotMatch(String(gaps[0].detail), /deed 12/);
  });
});

describe('QA document field', () => {
  const rule = {stageCode: 'PRE-ANALYSIS', formCode: 'PRE-ANALYSIS-FORM', sectionCode: 'UNIT-DELIVERY-STATUS-QA-CHECK', section: 'QA', code: 'PRE-ANALYSIS-FORM.UNIT-DELIVERY-STATUS-QA-CHECK.QA-ILINK-COMMENT', fieldLabel: 'QA Comment', enforceable: true};
  const missing = (preAnalysis: any) => mandatoryGaps({preAnalysis}, [rule], () => undefined).length;

  it('is filled by the stored file, not by its name or a text', () => {
    assert.equal(missing({}), 1);
    assert.equal(missing({qaIlinkComment: 'iLink active', qaDocumentName: 'qa.pdf', qaDocumentPath: ''}), 1);
    assert.equal(missing({qaIlinkComment: 'qa.pdf', qaDocumentPath: 'crm/A-001-26-00001/PREANALYSIS_QA_A-001-26-00001_001.pdf'}), 0);
  });
});

describe('deedIdentityFileError', () => {
  const person = (firstName: string, extra: Record<string, unknown> = {}) => ({firstName, stakeholderType: 'INDIVIDUAL', idType: 'KTP_NPWP', ...extra});
  it('names every person stakeholder without the file of their ID type, never a company', () => {
    const deed = {
      deedNumber: '12',
      stakeholders: [
        person('Ani', {ktpUrl: '/documents/a.jpg'}),
        person('Budi'),
        person('Chen', {idType: 'PASSPORT_KITAS', ktpUrl: '/documents/c.jpg'}),
        {name: 'PT Induk', stakeholderType: 'CORPORATE'},
      ],
    };
    assert.equal(
      deedIdentityFileError(deed),
      'Cannot request approval / submit Deed 12: the identity document file is missing for Budi (KTP), Chen (passport). Upload it in the stakeholder form and save the deed first.',
    );
  });
  it('is empty when every person has the file (and for a deed without stakeholders)', () => {
    assert.equal(deedIdentityFileError({stakeholders: [person('Ani', {ktpUrl: 'x'}), person('Chen', {idType: 'PASSPORT_KITAS', passportUrl: 'y'})]}), '');
    assert.equal(deedIdentityFileError({stakeholders: []}), '');
  });
});
