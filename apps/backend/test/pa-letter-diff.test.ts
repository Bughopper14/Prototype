import assert from 'node:assert/strict';
import test from 'node:test';
import {alignLetters, codesToString, letters, newBudget, type ObsToken, type Piece} from '../src/modules/crm/preanalysis/comparison/letter-diff';

/** Words of a text as the reader returns them (one token per word, or glued when `glue`). */
function stream(text: string, glue = false, conf = 1): ObsToken[] {
  const words = glue ? [text.replace(/\s+/g, '')] : text.split(/\s+/).filter(Boolean);
  return words.map((t, i) => ({t, n: letters(t), c: conf, p: 1, b: [0, 0, 0, 0], l: i}));
}

const find = (r: ReturnType<typeof alignLetters>, key: string) => r.pieces.find(p => p.key === key)!;

test('identical text matches every piece', () => {
  const pieces: Piece[] = [
    {key: 'name', text: 'PT Bumi Selaras Energi'},
    {key: 'npwp', text: '031234567012000'},
    {key: 'note', text: 'Kontraktor utama pekerjaan sipil dan elektrikal'},
  ];
  const r = alignLetters(pieces, stream(pieces.map(p => p.text).join(' ')));
  for (const p of r.pieces) assert.equal(p.similarity, 1, p.key);
  assert.equal(r.extras.length, 0);
  assert.equal(find(r, 'name').found, 'PT Bumi Selaras Energi');
});

test('glued words, other spacing and punctuation do not matter', () => {
  const pieces: Piece[] = [
    {key: 'a', text: 'Pangkalan Kerinci, Pelalawan Regency, Riau Province.'},
    {key: 'b', text: 'Parent Company: The core business unit'},
  ];
  const r = alignLetters(pieces, stream('PangkalanKerinci,PelalawanRegency,RiauProvince. -ParentCompany:Thecorebusinessunit', true));
  assert.equal(find(r, 'a').similarity, 1);
  assert.equal(find(r, 'b').similarity, 1);
});

test('a changed amount is found with the document value', () => {
  const pieces: Piece[] = [
    {key: 'equity', text: '3.800.000.000'},
    {key: 'paid', text: '2.000.000.000'},
  ];
  const r = alignLetters(pieces, stream('3.000.000.000 2.000.000.000'));
  assert.equal(find(r, 'equity').found, '3.000.000.000');
  assert.ok(find(r, 'equity').similarity < 1);
  assert.equal(find(r, 'paid').similarity, 1);
});

test('an extra table row is reported as extra text, the other rows still match', () => {
  const pieces: Piece[] = [
    {key: 'm0', text: '2015 Pendirian perusahaan'},
    {key: 'm1', text: '2018 Kontrak pertama dengan PLN'},
  ];
  const r = alignLetters(pieces, stream('2015 Pendirian perusahaan 2020 Akuisisi anak usaha baru 2018 Kontrak pertama dengan PLN'));
  assert.equal(find(r, 'm0').similarity, 1);
  assert.equal(find(r, 'm1').similarity, 1);
  assert.equal(r.extras.length, 1);
  assert.equal(r.extras[0].after, 'm0');
  assert.match(r.extras[0].text, /Akuisisi/);
});

test('a missing row has no found text and the neighbours are not hurt', () => {
  const pieces: Piece[] = [
    {key: 'm0', text: '2015 Pendirian perusahaan'},
    {key: 'm1', text: '2018 Kontrak pertama dengan PLN'},
    {key: 'm2', text: '2021 Ekspansi ke Kalimantan'},
  ];
  const r = alignLetters(pieces, stream('2015 Pendirian perusahaan 2021 Ekspansi ke Kalimantan'));
  assert.equal(find(r, 'm1').matched, 0);
  assert.equal(find(r, 'm1').found, '');
  assert.equal(find(r, 'm0').similarity, 1);
  assert.equal(find(r, 'm2').similarity, 1);
});

test('free text over several pages with a few misreads stays above 0.9', () => {
  const sentence = 'Sinar Mas Forestry operates a fully integrated business model covering the entire forestry value chain from seedling production plantation development harvesting transportation and wood fiber supply to pulp mills ';
  const text = sentence.repeat(40);
  const noisy = text.replace(/forestry/g, (m, i) => (i % 7 === 0 ? 'forestrv' : m)).replace(/ 1/g, ' l');
  const r = alignLetters([{key: 'bg', text}], stream(noisy));
  assert.ok(find(r, 'bg').similarity > 0.97);
});

test('text the system does not have before the first matched piece is extra after nothing', () => {
  const r = alignLetters([{key: 'a', text: 'Dealer Andi Saputra'}], stream('Kolom tambahan di awal Dealer Andi Saputra'));
  assert.equal(find(r, 'a').similarity, 1);
  assert.equal(r.extras[0].after, null);
});

test('an empty expected piece and an empty document', () => {
  const r = alignLetters([{key: 'a', text: ''}, {key: 'b', text: 'Hino'}], stream(''));
  assert.equal(find(r, 'a').similarity, 1);
  assert.equal(find(r, 'b').matched, 0);
  assert.equal(find(r, 'b').similarity, 0);
});

test('a long document (a stretched one) aligns fast', () => {
  const para = (n: number) => `Paragraf ${n} berisi penjelasan panjang tentang proyek nomor ${n} di wilayah operasi dengan unit alat berat dan truk pengangkut kayu `;
  const pieces: Piece[] = Array.from({length: 60}, (_, i) => ({key: `p${i}`, text: para(i).repeat(6)}));
  const doc = pieces.map(p => p.text).join(' ');
  const started = Date.now();
  const r = alignLetters(pieces, stream(doc));
  assert.ok(Date.now() - started < 8000, `took ${Date.now() - started} ms`);
  assert.ok(r.pieces.every(p => p.similarity === 1));
});

test('short fields between matched neighbours are found (a quantity, a rate, Yes)', () => {
  const pieces: Piece[] = [
    {key: 'brand', text: 'LiuGong excavator'},
    {key: 'qty', text: '4'},
    {key: 'next', text: 'Hino truck'},
    {key: 'rate', text: '8.5'},
    {key: 'tail', text: 'Grand Total'},
  ];
  const r = alignLetters(pieces, stream('LiuGong excavator 4 Hino truck 8.5 Grand Total'));
  assert.equal(find(r, 'qty').similarity, 1);
  assert.equal(find(r, 'rate').similarity, 1);
  const changed = alignLetters(pieces, stream('LiuGong excavator 5 Hino truck 8.5 Grand Total'));
  assert.equal(find(changed, 'qty').found, '5');
  assert.ok(find(changed, 'qty').similarity < 1);
});

// ---- the work of one alignment is bounded (a bad scan must not block the API)

/** A pseudo random text of `n` letters (no repeats long enough to anchor), the same for the same seed. */
function noise(n: number, seed: number): string {
  let x = seed;
  let out = '';
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    out += String.fromCharCode(97 + (x >> 8) % 26);
    if (i % 7 === 6) out += ' ';
  }
  return out;
}

test('a huge document with no anchors ends fast and the pieces are marked as not read', () => {
  // 40,000 letters on each side that share nothing: one block search would be 1.6e9 cells
  const pieces: Piece[] = [{key: 'big', text: noise(40000, 1)}];
  const t0 = Date.now();
  const r = alignLetters(pieces, stream(noise(40000, 99)));
  assert.ok(Date.now() - t0 < 3000, `took ${Date.now() - t0} ms`);
  assert.equal(find(r, 'big').skipped, true);
});

test('a small document is never skipped', () => {
  const pieces: Piece[] = [{key: 'a', text: 'PT Bumi Selaras Energi'}];
  const r = alignLetters(pieces, stream('PT Bumi Selaras Energi'));
  assert.equal(find(r, 'a').skipped, false);
});

test('a document of 200,000 letters does not throw (strings are built in chunks)', () => {
  const text = noise(200000, 5);
  const pieces: Piece[] = [{key: 'long', text}];
  const r = alignLetters(pieces, stream(text));
  assert.equal(find(r, 'long').similarity, 1);
  assert.equal(find(r, 'long').skipped, false);
});

test('the work budget of a document is shared by its sections', () => {
  const budget = newBudget(1000);
  const pieces: Piece[] = [{key: 'x', text: noise(2000, 3)}];
  const r = alignLetters(pieces, stream(noise(2000, 4)), budget);
  assert.equal(find(r, 'x').skipped, true);
  assert.equal(budget.cells, 1000);
});

test('codesToString builds long strings', () => {
  const codes = Int32Array.from({length: 300000}, (_, i) => 97 + (i % 26));
  const s = codesToString(codes);
  assert.equal(s.length, 300000);
  assert.equal(s.slice(0, 3), 'abc');
  assert.equal(codesToString(codes, 26, 29), 'abc');
});

test('a word in the middle of a rewritten sentence stays with its field', () => {
  const pieces: Piece[] = [
    {key: 'background', text: 'Didirikan tahun 2016 di Jakarta mengerjakan jaringan transmisi di Kalimantan'},
    {key: 'finco', text: 'Mandiri Tunas Finance'},
  ];
  const r = alignLetters(pieces, stream('Berdiri sejak 2012 di Balikpapan sebagai penyedia alat berat Baru masuk pekerjaan transmisi PLN pada 2021 Mandiri Tunas Finance'));
  assert.equal(r.extras.length, 0);
  assert.ok(find(r, 'background').found.includes('Baru masuk pekerjaan'));
});

test('a longer sentence that wraps onto the next line stays with its field', () => {
  const pieces: Piece[] = [{key: 'role', text: 'Pemilik kebun'}, {key: 'next', text: 'Kontraktor lain tidak ada'}];
  const observed = stream('Pemilik kebun sekaligus pelaksana angkutan buah segar Kontraktor lain tidak ada').map((t, i) => ({...t, l: i < 4 ? 0 : i < 8 ? 1 : 2}));
  const r = alignLetters(pieces, observed);
  assert.equal(r.extras.length, 0);
  assert.ok(find(r, 'role').found.endsWith('buah segar'));
});

test('the columns of a table on the next lines are not part of a field', () => {
  const pieces: Piece[] = [{key: 'sign', text: 'Propose by'}];
  const words = ['Propose', 'by', 'Reviewed', 'by', 'Putri', 'Rahmat'];
  const x = [0.1, 0.18, 0.45, 0.55, 0.1, 0.45];
  const observed = words.map((t, i) => ({t, n: letters(t), c: 1, p: 1, b: [x[i], 0, x[i] + 0.07, 0], l: i < 4 ? 0 : 1}));
  const r = alignLetters(pieces, observed);
  assert.equal(find(r, 'sign').found, 'Propose by');
});
