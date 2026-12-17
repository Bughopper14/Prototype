import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {mandatoryGaps, type FieldRule} from '../src/modules/crm/applications/workflow/mandatory-check';

/** A mandatory Terms field, as the workflow stores it. */
const rule = (field: string, label: string): FieldRule => ({
  stageCode: 'FAP', formCode: 'FAP-FORM', sectionCode: 'TERMS-AND-CONDITIONS', section: 'Terms and Conditions', code: `FAP-FORM.TERMS-AND-CONDITIONS.${field}`, fieldLabel: label, enforceable: true,
});
const DP = rule('DOWN-PAYMENT', 'Down Payment');
const SD = rule('SECURITY-DEPOSIT', 'Security Deposit');
/** The detail as the backend builds it: the chosen method's column holds every terms key, an amount of 0 is ''. */
const detail = (method: string, column: string, values: Record<string, string>) => ({
  financingProposal: {facilityProposed: {financingMethod: method}, [column]: {securityDeposit: '', downPayment: '', ...values}},
});
const labels = (d: any) => mandatoryGaps(d, [DP, SD], () => undefined).map(g => g.label);

describe('Terms fields a financing method does not have', () => {
  it('Financial Lease: Down Payment is not asked, Security Deposit is', () => {
    assert.deepEqual(labels(detail('FINANCIAL-LEASE', 'termsFinancialLease', {})), ['Security Deposit']);
    assert.deepEqual(labels(detail('FINANCIAL-LEASE', 'termsFinancialLease', {securityDeposit: '1000'})), []);
  });
  it('Sale and Lease Back: Down Payment is not asked, Security Deposit is', () => {
    assert.deepEqual(labels(detail('SALE-AND-LEASE-BACK', 'termsSaleAndLeaseBack', {})), ['Security Deposit']);
  });
  it('Installment Financing: Security Deposit is not asked, Down Payment is', () => {
    assert.deepEqual(labels(detail('INSTALLMENT-FINANCING', 'termsInstallmentFinancing', {})), ['Down Payment']);
    assert.deepEqual(labels(detail('INSTALLMENT-FINANCING', 'termsInstallmentFinancing', {downPayment: '500'})), []);
  });
});
