/** Look-alike characters of a scan (ocr-equal.ts): what is forgiven, and that a real change never is. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {ocrEqual, withoutThinWords} from '../src/modules/crm/preanalysis/comparison/ocr-equal';

test('look-alike letters and digits of a scan are the same text', () => {
  assert.ok(ocrEqual('001/PREANA/MKT/XII/2026', '00 1 /PREANA/M KT/XI 1/2026'));
  assert.ok(ocrEqual('001/AF/XII/2026', '001/AF/X11/2026'));
  assert.ok(ocrEqual('Financial lease 36 bulan', 'Financia 1 lease 36 bu lan'));
  assert.ok(ocrEqual('Kolektibilitas 1', 'Kolektibilitas l'));
  assert.ok(ocrEqual('Rp 50.000.000', 'Rp 5O.OOO.OOO'));
});

test('a dash or a comma read as a thin 1, or lost, is the same text', () => {
  assert.ok(ocrEqual('Jakarta Selatan, DKI Jakarta', 'Jakarta Selatan 1 DKI Jakarta'));
  assert.ok(ocrEqual('GI 150 kV Karang Joang - Balikpapan - Pekerjaan sipil', 'GI 1 50 kV Karang Joang 1 Balikpapan 1 Pekerjaan sipil'));
  assert.ok(ocrEqual('C. TRANSMISI SULAWESI - No Records', 'C TRANSMISI SULAWESI 1 No Records'));
  assert.ok(ocrEqual('Tower 1-20 - Balikpapan', 'Tower 1-20 Balikpapan'));
});

test('a real change is never forgiven', () => {
  // another digit
  assert.ok(!ocrEqual('7.000.000.000', '7.500.000.000'));
  assert.ok(!ocrEqual('2019', '2018'));
  // a digit more or less
  assert.ok(!ocrEqual('2019', '201'));
  assert.ok(!ocrEqual('Tower 1-20', 'Tower 1-200'));
  // other words
  assert.ok(!ocrEqual('Budi Santoso', 'Budi Santosa'));
  assert.ok(!ocrEqual('Mandiri Tunas Finance', 'Mandiri Tunas Finance dan BCA Finance'));
  // a 1 where the system has no punctuation is not a dash
  assert.ok(!ocrEqual('Tower 20', 'Tower 120'));
  // XII and XI are different numbers
  assert.ok(!ocrEqual('001/AF/XII/2026', '001/AF/XI/2026'));
});

test('words a scan makes of a lone dash are left out of the figures of free text', () => {
  assert.equal(withoutThinWords('Not Yet Started 1 Tahap 1 sampai 40'), 'Not Yet Started Tahap sampai 40');
});
