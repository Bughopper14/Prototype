// Run: cd apps/backend && npx tsx --test ../frontend/test/wilayah.test.ts
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {detectedRegionHint, snapWilayahToMaster} from '../src/shared/master-data/wilayah';

const it = (value: string, name: string, parentValue?: string) => ({value, name, active: true, parentValue});
const master: any = {
  province: [it('P1', 'DKI Jakarta'.replace('DKI', 'Daerah Khusus Ibukota')), it('P2', 'Jawa Barat'), it('P3', 'Jawa Timur'), it('P4', 'Sumatera Utara')],
  city: [it('C1', 'Kota Jakarta Selatan', 'P1'), it('C2', 'Kabupaten Bogor', 'P2'), it('C3', 'Kabupaten Deli Serdang', 'P4')],
  district: [it('D1', 'Cibinong', 'C2'), it('D2', 'Pancoran', 'C1'), it('D3', 'Sunggal', 'C3')],
  village: [it('V1', 'Sukamaju', 'D1'), it('V2', 'Sukamaju', 'D3'), it('V3', 'Duren Tiga', 'D2')],
};

test('a misread province (DK JKRTA) snaps to the master province', () => {
  assert.equal(snapWilayahToMaster({province: 'DK JKRTA'}, master).province, 'P1');
});

test('an ambiguous province (JAWA) is cleared, not guessed', () => {
  assert.equal(snapWilayahToMaster({province: 'JAWA'}, master).province, '');
});

test('everything below an unmatched level is cleared (no village search over the whole list)', () => {
  const out = snapWilayahToMaster({province: 'Jawa Barat', city: 'Kab. Xyzxyz', district: 'Cibinong', village: 'Sukamaju'}, master);
  assert.deepEqual([out.province, out.city, out.district, out.village], ['P2', '', '', '']);
});

test('a village name that exists in two provinces is cleared when the district above is unknown', () => {
  const out = snapWilayahToMaster({village: 'Sukamaju'}, master);
  assert.equal(out.village, '');
});

test('the same village is kept under its matched parents', () => {
  const out = snapWilayahToMaster({province: 'Jawa Barat', city: 'Kab. Bogor', district: 'Cibinong', village: 'Sukamaju'}, master);
  assert.deepEqual([out.province, out.city, out.district, out.village], ['P2', 'C2', 'D1', 'V1']);
});

test('a unique name without the level above is kept (the upward lookup fills the rest)', () => {
  assert.equal(snapWilayahToMaster({district: 'Pancoran'}, master).district, 'D2');
});

test('detected region hint', () => {
  assert.equal(detectedRegionHint('DI JKT', 'Daerah Khusus Ibukota Jakarta'), 'Detected as: DI JKT');
  assert.equal(detectedRegionHint('DI JKT', ''), 'Detected as: DI JKT (no match, choose from the list)');
  assert.equal(detectedRegionHint('JAWA BARAT', 'Jawa Barat'), '');
  assert.equal(detectedRegionHint('  ', 'Jawa Barat'), '');
  assert.equal(detectedRegionHint(undefined, ''), '');
});
