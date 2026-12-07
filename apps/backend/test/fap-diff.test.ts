import assert from 'node:assert/strict';
import test from 'node:test';
import {computeFapFields, differs} from '../src/modules/crm/fap/fap-diff';

const same = (key: string, a: string, b: string, num = false) => assert.equal(differs(key, a, b, num), false, `${key}: "${a}" vs "${b}" should match`);
const diff = (key: string, a: string, b: string, num = false) => assert.equal(differs(key, a, b, num), true, `${key}: "${a}" vs "${b}" should differ`);

test('both empty never differs; one empty differs', () => {
  same('companyName', '', '');
  diff('companyName', 'PT A', '');
  diff('companyName', '', 'PT A');
});

test('plain text ignores case and repeated spaces', () => {
  same('companyName', 'PT  Bumi  Energi', 'pt bumi energi');
  diff('companyName', 'PT Bumi', 'PT Bumi Energi');
});

test('date rule: applicationDate, establishmentDate, latestDeedDate', () => {
  for (const key of ['applicationDate', 'establishmentDate', 'latestDeedDate']) {
    same(key, '2026-12-04', '04/12/2026');
    same(key, '2026-12-04', '04-12-2026');
    diff(key, '2026-12-04', '05/12/2026');
  }
  diff('companyName', '2026-12-04', '04/12/2026');
});

test('nib and npwp compare digits only', () => {
  same('nib', '1234567890123', '1234 5678 90123');
  same('npwp', '01.234.567.8-901.000', '012345678901000');
  diff('npwp', '01.234.567.8-901.000', '012345678901001');
  diff('companyName', '0123', '01 23x');
});

test('phone rule: phoneFax and picPhone match on a shared tail', () => {
  same('phoneFax', '0215551234', '021-5551234');
  same('picPhone', '081234567890', '1234567890');
  diff('picPhone', '081234567890', '081234567899');
  diff('picEmail', '081234567890', '1234567890');
});

test('province rule: province and picProvince fix a cut TIMU', () => {
  same('province', 'Jawa Timur', 'JAWA TIMU');
  same('picProvince', 'Jawa Timur', 'JAWA TIMU');
  diff('city', 'Jawa Timur', 'JAWA TIMU');
});

test('address rule: companyAddress and picAddress', () => {
  same('companyAddress', 'Jl. Raya No. 5, Timur', 'JI Raya No 5 Timu');
  same('picAddress', 'Jl. Raya No. 5', 'JL RAYA NO 5');
  diff('companyAddress', 'Jl. Raya No. 5', 'Jl. Raya No. 6');
  diff('website', 'Jl. Raya No. 5', 'JL RAYA NO 5!!');
});

test('deed / act rule: establishmentActNo, latestDeedNo, latestDeedDate', () => {
  same('establishmentActNo', 'AHU-0012/2020', 'ahu 0012 2020');
  same('latestDeedNo', '12/A-1', '12A1');
  same('latestDeedDate', 'No 5', 'no5');
  diff('establishmentActNo', '12', '13');
  diff('companyName', '12/A', '12A');
});

test('purpose rule: facilityPurpose', () => {
  same('facilityPurpose', 'Investment', 'INVESTASI INVEST');
  same('facilityPurpose', 'Working Capital', 'Modal Kerja MODAL');
  diff('facilityPurpose', 'Investment', 'Modal');
  diff('companyName', 'Investment', 'INVEST');
});

test('method rule: financingMethod and paymentMethod', () => {
  same('financingMethod', 'INSTALLMENT_FINANCING', 'Pembelian dengan angsuran');
  same('financingMethod', 'FINANCIAL_LEASE', 'Sewa');
  same('financingMethod', 'SALE_AND_LEASE_BACK', 'Sale and lease back SLB');
  same('paymentMethod', 'INSTALLMENT_FINANCING', 'angsuran');
  diff('financingMethod', 'FINANCIAL_LEASE', 'INSTALLMENT');
  diff('companyName', 'FINANCIAL_LEASE', 'SEWA');
});

test('payment rule: paymentMethod and repaymentSource', () => {
  same('paymentMethod', 'IN_ADVANCE', 'Di muka');
  same('paymentMethod', 'IN_ARREAR', 'Di belakang');
  same('repaymentSource', 'IN-ADVANCE', 'in advance');
  same('repaymentSource', 'Cash Flow', 'cash-flow');
  diff('paymentMethod', 'IN_ADVANCE', 'IN_ARREAR');
  diff('companyName', 'IN_ADVANCE', 'muka');
});

test('experience: 0 against empty is no difference, other numbers must match', () => {
  same('experienceYears', '0', '', true);
  same('experienceMonths', '', '0', true);
  diff('tenorMonths', '0', '', true);
  diff('experienceYears', '5', '', true);
  same('experienceYears', '5', '5', true);
  diff('experienceYears', '5', '6', true);
});

test('numbers compare by value in Indonesian and international formats', () => {
  same('financingValue', '1500000', '1.500.000', true);
  same('financingValue', '1500000.00', '1,500,000', true);
  same('financingValue', '1500000', 'Rp 1.500.000', true);
  same('interestRate', '11.5', '11,5', true);
  same('interestRate', '11.50', '11.5%', true);
  diff('interestRate', '12.5', '125', true);
  diff('interestRate', '125', '12,5', true);
  diff('financingValue', '1500000', '1.500.001', true);
  diff('financingValue', '1500000', '', true);
  diff('financingValue', '1500000', 'abc', true);
});

test('computeFapFields: matched flags, unread cells and the branch raw code', () => {
  const app: any = {
    companyName: 'PT A', branchCode: 'Jakarta', branchRawCode: 'JKT',
    proposal: {financingValue: '1500000.00', interestRate: '11.50'},
  };
  const rule = () => undefined;
  const out = computeFapFields(app, {companyName: 'pt a', branchCode: 'JKT', financingValue: '1.500.000', interestRate: '11,5'}, rule);
  const byField = Object.fromEntries(out.map(d => [d.field, d]));
  assert.equal(byField.companyName.matched, true);
  assert.equal(byField.branchCode.matched, true);
  assert.equal(byField.financingValue.matched, true);
  assert.equal(byField.interestRate.matched, true);
  assert.equal(out.length, 4);
  const unread = computeFapFields(app, {cells: true, unread: ['fap-cell-companyName']}, rule);
  assert.equal(unread[0].newValue, 'Not read');
  assert.equal(unread[0].matched, false);
});
