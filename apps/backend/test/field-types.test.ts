/** The one list of number fields (packages/shared/src/field-types.ts): what an input keeps, what a paste becomes, what the server refuses. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  blocksNumberKey,
  blocksTextKey,
  cleanTextInput,
  sanitizeCompanyName,
  textField,
  cleanNumberInput,
  cleanPastedNumber,
  fieldInputError,
  inputLimits,
  NUMBER_FIELDS,
  numberKindError,
  validateNumberInputs,
  validateProposalTermsDigits,
} from '@liugong/shared';

const f = (key: string) => NUMBER_FIELDS[key];

test('typing keeps only what the field takes', () => {
  assert.equal(cleanNumberInput(f('nib'), '12ab34'), '1234');
  assert.equal(cleanNumberInput(f('nib'), '12345678901234567'), '12345678901234567', 'how many digits a NIB has is a business rule, not a typing limit');
  assert.equal(cleanNumberInput(f('nib'), '1'.repeat(40)), '1'.repeat(32), 'only what the column holds stops the typing');
  assert.equal(cleanNumberInput(f('rt'), '0123456'), '01234', 'RT keeps its leading zero and stops at what its column holds');
  assert.equal(cleanNumberInput(f('interestRate'), '9.255'), '9.25', 'a rate keeps 2 decimals');
  assert.equal(cleanNumberInput(f('interestRate'), '9.2.5'), '9.25', 'only the first point counts');
  assert.equal(cleanNumberInput(f('interestRate'), '11,5'), '11.5', 'a decimal comma is the point');
  assert.equal(cleanNumberInput(f('financingValue'), '1.500.000'), '1500000', 'money is whole: dots typed as thousands are dropped');
  assert.equal(cleanNumberInput(f('fiscalYear'), '20245'), '2024', 'a year is 4 digits');
  assert.equal(cleanNumberInput(f('tenor'), '36.5'), '365', 'a tenor is whole months');
  assert.equal(cleanNumberInput(f('downPayment'), 'Rp 500000'), '500000');
  assert.equal(cleanNumberInput(f('creditFacility'), '-100'), '100', 'an amount that cannot be negative loses the minus');
  assert.equal(cleanNumberInput(f('netIncome'), '-100'), '-100', 'a loss keeps the minus');
  assert.equal(cleanNumberInput(f('depositedCapital'), '1,500,000'), '1500000', 'a grouped amount stores plain digits');
});

test('keys: letters, e and + are blocked; a point only where decimals are allowed; a minus only for a signed amount', () => {
  assert.equal(blocksNumberKey(f('nib'), 'a', false), true);
  assert.equal(blocksNumberKey(f('interestRate'), 'e', false), true);
  assert.equal(blocksNumberKey(f('interestRate'), '+', false), true);
  assert.equal(blocksNumberKey(f('interestRate'), '.', false), false);
  assert.equal(blocksNumberKey(f('interestRate'), ',', false), false);
  assert.equal(blocksNumberKey(f('financingValue'), '.', false), true, 'no decimal point in money');
  assert.equal(blocksNumberKey(f('tenor'), '.', false), true);
  assert.equal(blocksNumberKey(f('equity'), '-', false), false);
  assert.equal(blocksNumberKey(f('financingValue'), '-', false), true);
  assert.equal(blocksNumberKey(f('nib'), 'Backspace', false), false, 'navigation keys pass');
  assert.equal(blocksNumberKey(f('nib'), 'v', true), false, 'Ctrl+V passes');
});

test('a pasted Indonesian number is read like the server reads it', () => {
  assert.equal(cleanPastedNumber(f('financingValue'), 'Rp 1.500.000.000'), '1500000000');
  assert.equal(cleanPastedNumber(f('interestRate'), '11,5'), '11.5');
  assert.equal(cleanPastedNumber(f('interestRate'), '9.25%'), '9.25');
  assert.equal(cleanPastedNumber(f('financingValue'), '1,500,000.50'), '1500000', 'pasted cents are dropped, not glued on');
  assert.equal(cleanPastedNumber(f('financingValue'), 'Rp 1.500.000,50'), '1500000');
  assert.equal(cleanPastedNumber(f('npwp'), '01.234.567.8-901.000'), '012345678901000');
});

test('server: letters and extra decimals are refused, empty and limits are left to the screen', () => {
  assert.equal(numberKindError('nib', '12345abc'), 'Must contain digits only');
  assert.equal(numberKindError('nib', ''), '');
  assert.equal(numberKindError('interestRate', '9.25'), '');
  assert.equal(numberKindError('interestRate', '9.255'), 'Must be a number with at most 2 decimals');
  assert.equal(numberKindError('tenor', '36 bulan'), 'Must be a whole number');
  assert.equal(numberKindError('creditFacility', '-5'), 'Cannot be negative');
  assert.equal(numberKindError('equity', '-5'), '');
  assert.equal(numberKindError('yearStarted', 0), '', 'a new row starts at 0 and must still save');
  assert.equal(numberKindError('totalAssets', 0.1 + 0.2), '', 'a total worked out in the browser is not refused');
  assert.equal(numberKindError('phone', '+62 812-3456'), '', 'a phone may keep its formatting');
  assert.equal(numberKindError('companyName', 'abc'), '', 'a field that is not in the list is not checked');
});

test('validateNumberInputs finds a bad value deep in a saved body and names where', () => {
  assert.doesNotThrow(() =>
    validateNumberInputs({'Bank facilities': [{creditFacility: '100', yearStarted: 0}], 'Proposal terms': {termsFinancialLease: {interestRate: '9.25', tenor: '36'}}}),
  );
  assert.throws(
    () => validateNumberInputs({'Proposal terms': {termsInstallmentFinancing: {downPayment: '20%'}}}),
    /Proposal terms \/ Installment Financing: Down Payment: Must be a number$/,
  );
  assert.throws(() => validateNumberInputs({'Bank facilities': [{}, {interestRate: 'abc'}]}), /Bank facilities row 2: Interest Rate: Must be a number$/);
});

test('the old checks now read the same list: a rate takes decimals, and no limit is written in the code (limits are business rules)', () => {
  assert.doesNotThrow(() => validateProposalTermsDigits({financingProposal: {termsFinancialLease: {interestRate: '9.25'}}}));
  assert.throws(() => validateProposalTermsDigits({financingProposal: {termsFinancialLease: {downPayment: 'abc'}}}), /Down Payment/);
  assert.equal(fieldInputError('nib', '12ab'), 'Must contain digits only');
  assert.equal(fieldInputError('nib', '123'), '', 'the length is a business rule');
  assert.equal(fieldInputError('quantity', '0'), '');
  assert.equal(fieldInputError('experienceMonths', '12'), '');
  assert.equal(fieldInputError('interestRate', '250'), '');
  assert.equal(fieldInputError('fiscalYear', '1850'), '');
  assert.equal(fieldInputError('dateOfBirth', '1850-01-01'), '');
  assert.equal(fieldInputError('dateOfBirth', '2999-01-01'), '');
  assert.match(fieldInputError('dateOfBirth', '2023-02-31'), /invalid date/);
  assert.deepEqual(inputLimits('tenorMonths'), {step: 1});
  assert.deepEqual(inputLimits('equity'), {step: 1});
  assert.deepEqual(inputLimits('totalAssets'), {step: 1});
  assert.deepEqual(inputLimits('interestRate'), {step: '0.01'});
  assert.deepEqual(inputLimits('dateOfBirth'), {});
});

test('money is shown with thousand separators, a loss keeps its minus, a stored .00 is dropped', async () => {
  const {groupDigits} = await import('@liugong/shared');
  assert.equal(groupDigits('1500000'), '1,500,000');
  assert.equal(groupDigits('2500000000.00'), '2,500,000,000');
  assert.equal(groupDigits('-2500'), '-2,500');
  assert.equal(groupDigits('-'), '-');
  assert.equal(groupDigits(''), '');
});

test('name fields keep out the characters they do not take', () => {
  assert.equal(textField('firstName'), 'PERSON_NAME');
  assert.equal(textField('projectOwner'), 'COMPANY_NAME');
  assert.equal(textField('companyFullAddress'), undefined);
  assert.equal(textField('dealerPic'), 'PERSON_NAME');
  assert.equal(textField('repaymentSource'), 'WORDS');
  assert.equal(cleanTextInput('WORDS', 'Project revenue 2025 & rental (PT ABC) #1*'), 'Project revenue  & rental (PT ABC) ');
  assert.equal(cleanTextInput('PERSON_NAME', "Budi&*? O'Neil-Santoso 2."), "Budi O'Neil-Santoso .");
  assert.equal(cleanTextInput('COMPANY_NAME', 'PT Maju & Jaya (Persero) #1 @*?'), 'PT Maju & Jaya (Persero) 1 ');
  assert.equal(sanitizeCompanyName('CV Abc$%^'), 'CV Abc');
  assert.equal(blocksTextKey('PERSON_NAME', '&', false), true);
  assert.equal(blocksTextKey('PERSON_NAME', '7', false), true);
  assert.equal(blocksTextKey('PERSON_NAME', 'a', false), false);
  assert.equal(blocksTextKey('PERSON_NAME', "'", false), false);
  assert.equal(blocksTextKey('COMPANY_NAME', '&', false), false);
  assert.equal(blocksTextKey('COMPANY_NAME', '*', false), true);
  assert.equal(blocksTextKey('COMPANY_NAME', 'Backspace', false), false);
  assert.equal(blocksTextKey('COMPANY_NAME', 'v', true), false);
});
