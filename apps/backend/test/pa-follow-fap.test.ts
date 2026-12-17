import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {createBlankPreAnalysisData} from '../src/modules/crm/preanalysis/store/defaults';
import {fapValues, followFap} from '../src/modules/crm/preanalysis/store/follow-fap';

const person = (depositedCapital: unknown, primaryCapital: unknown = 9_000_000_000) => ({depositedCapital, primaryCapital});
const deed = (...stakeholders: any[]) => ({stakeholders});
const app = (over: any = {}) => ({
  customer: {companyName: 'PT Anugerah Mineral Abadi'}, city: 'Semarang', province: 'Jawa Tengah', pic: {picName: 'Hendra Gunawan', position: 'Finance Director'},
  repaymentSource: 'Mining & hauling', legal: {deeds: [deed(person('600000000.00'), person('400000000.00'))]}, financialStatements: [{fiscalYear: 2024, equity: '8500000000.00'}], ...over,
});
const capital = (deeds: any[]) => createBlankPreAnalysisData(app({legal: {deeds}})).paidUpCapital;
const equity = (financialStatements: any) => createBlankPreAnalysisData(app({financialStatements})).equity;

describe('Paid up Capital and Equity of a Pre-analysis', () => {
  it('Paid up Capital is the Deposited Capital of the latest deed, deeds are not added up', () => {
    assert.equal(capital([deed(person('1000000000.00')), deed(person('1500000000.00'), person('1000000000.00'))]), '2500000000');
  });
  it('a latest deed without Deposited Capital: the newest earlier deed that has it; Primary Capital is never used', () => {
    assert.equal(capital([deed(person(1)), deed(person(2500000000)), deed(person(null), person('0.00')), deed()]), '2500000000');
    assert.equal(capital([deed(person('', 5000000000))]), '');
    assert.equal(capital([]), '');
  });
  it('Equity is the one of the latest fiscal year, empty when that year has none', () => {
    assert.equal(equity([{fiscalYear: 2024, equity: '8500000000.00'}, {fiscalYear: 2023, equity: '7000000000.00'}]), '8500000000');
    assert.equal(equity([{fiscalYear: 2023, equity: '7000000000.00'}, {fiscalYear: 2024, equity: null}]), '');
    assert.equal(equity([{fiscalYear: 2024, equity: '-250000000.00'}]), '-250000000');
    assert.equal(equity(undefined), '');
  });
});

describe('a Pre-analysis follows the FAP while both are draft', () => {
  const before = fapValues(app());
  const after = fapValues(app({repaymentSource: 'Coal & nickel contracts', financialStatements: [{fiscalYear: 2024, equity: '9100000000.00'}]}));

  it('a field that still has the FAP value follows, also when it was saved through the editor or as a decimal', () => {
    const stored = {...before, source_of_repayment: '<p>Mining &amp; hauling</p>', equity_amount: '8500000000.00'};
    assert.deepEqual(followFap(stored, true, before, after), {source_of_repayment: 'Coal &amp; nickel contracts', equity_amount: 9100000000});
  });
  it('a field the user changed stays', () => {
    assert.deepEqual(followFap({...before, equity_amount: '7000000000.00'}, true, before, after), {source_of_repayment: 'Coal &amp; nickel contracts'});
  });
  it('an empty field is filled by a change of the FAP, and left empty when the FAP did not change it', () => {
    const stored = {...before, equity_amount: null, customer_pic: null};
    assert.equal(followFap(stored, true, before, after).equity_amount, 9100000000);
    assert.equal('customer_pic' in followFap(stored, true, before, after), false);
  });
  it('a form nobody saved yet takes every value of the FAP', () => {
    assert.deepEqual(followFap({...before, equity_amount: '2000000000.00', paid_up_capital_amount: '2000000000.00'}, false, before, before), {equity_amount: 8500000000, paid_up_capital_amount: 1000000000});
  });
  it('a value removed from the FAP is removed here too; nothing changed: nothing is written', () => {
    assert.deepEqual(followFap(before, true, before, fapValues(app({financialStatements: []}))), {equity_amount: null});
    assert.deepEqual(followFap(before, true, before, before), {});
  });
});
