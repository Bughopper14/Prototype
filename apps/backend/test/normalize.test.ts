import assert from 'node:assert/strict';
import test from 'node:test';
import {htmlToPlain, num, numOrNull, numText, parseAmount, pct, str, toIsoDate} from '../src/core/domain/normalize';

test('parseAmount: Indonesian and international formats', () => {
  const cases: [unknown, number | null][] = [
    ['1.500.000', 1500000],
    ['1.500.000.000', 1500000000],
    ['1,500,000', 1500000],
    ['1,500,000.50', 1500000.5],
    ['1.500.000,50', 1500000.5],
    ['12,5', 12.5],
    ['11.5', 11.5],
    ['11.5% Flat', 11.5],
    ['36 Bulan', 36],
    ['Rp 1.000', 1000],
    ['Rp. 2.500.000,-', 2500000],
    ['Rp. 500', 500],
    ['IDR 1,000', 1000],
    ['1.500', 1500],
    ['1,500', 1500],
    ['0,500', 0.5],
    ['0.500', 0.5],
    ['12345.678', 12345.678],
    ['.5', 0.5],
    ['5.', 5],
    ['-1.000', -1000],
    ['Rp -2,5', -2.5],
    ['1500000.00', 1500000],
    [42, 42],
    [-3.5, -3.5],
    ['', null],
    ['   ', null],
    [null, null],
    [undefined, null],
    ['abc', null],
    ['-', null],
    ['.', null],
    ['36-48', null],
    [NaN, null],
    [Infinity, null],
  ];
  for (const [input, expected] of cases) assert.equal(parseAmount(input), expected, `parseAmount(${JSON.stringify(input)})`);
});

test('parseAmount: machine text keeps the dot as decimal point', () => {
  assert.equal(parseAmount('11.500', {machine: true}), 11.5);
  assert.equal(parseAmount('2.500', {machine: true}), 2.5);
  assert.equal(parseAmount('1500000.00', {machine: true}), 1500000);
  assert.equal(parseAmount('-4.25', {machine: true}), -4.25);
  assert.equal(parseAmount('', {machine: true}), null);
});

test('toIsoDate: numeric formats', () => {
  assert.equal(toIsoDate('2026-12-04'), '2026-12-04');
  assert.equal(toIsoDate('2026-1-4'), '2026-01-04');
  assert.equal(toIsoDate('2026/12/04'), '2026-12-04');
  assert.equal(toIsoDate('2026-12-04T00:00:00.000Z'), '2026-12-04');
  assert.equal(toIsoDate('04/12/2026'), '2026-12-04');
  assert.equal(toIsoDate('4-12-2026'), '2026-12-04');
  assert.equal(toIsoDate('04.12.2026'), '2026-12-04');
  assert.equal(toIsoDate(' 04/12/2026 '), '2026-12-04');
});

test('toIsoDate: month names in English and Indonesian', () => {
  assert.equal(toIsoDate('04 Dec 2026'), '2026-12-04');
  assert.equal(toIsoDate('04-Dec-2026'), '2026-12-04');
  assert.equal(toIsoDate('4 December 2026'), '2026-12-04');
  assert.equal(toIsoDate('4 Desember 2026'), '2026-12-04');
  assert.equal(toIsoDate('17 Agustus 2020'), '2020-08-17');
  assert.equal(toIsoDate('17 Agu 2020'), '2020-08-17');
  assert.equal(toIsoDate('1 Mei 2021'), '2021-05-01');
  assert.equal(toIsoDate('1 okt 2021'), '2021-10-01');
  assert.equal(toIsoDate('15 Jan. 2019'), '2019-01-15');
});

test('toIsoDate: not a date gives null', () => {
  for (const v of ['', '   ', null, undefined, 'abc', '31/02/2026', '2026-13-01', '00/01/2026', '5 Foo 2026', '12/2026', '04/12/26']) assert.equal(toIsoDate(v), null, String(v));
  assert.equal(toIsoDate('29/02/2024'), '2024-02-29');
  assert.equal(toIsoDate('29/02/2025'), null);
});

test('htmlToPlain: tags, entities and lines', () => {
  assert.equal(htmlToPlain('<p>Hello &amp; <b>world</b></p><p>Next&nbsp;line</p>'), 'Hello & world\nNext line');
  assert.equal(htmlToPlain('a<br>b<br/>c'), 'a\nb\nc');
  assert.equal(htmlToPlain('<ul><li>one</li><li>two</li></ul>'), 'one\ntwo');
  assert.equal(htmlToPlain('<table><tr><td>a</td><td>b</td></tr></table>'), 'a b');
  assert.equal(htmlToPlain('&lt;tag&gt; &quot;q&quot; &#39;s&#39;'), '<tag> "q" \'s\'');
  assert.equal(htmlToPlain('&amp;lt;'), '&lt;');
  assert.equal(htmlToPlain('<p>a</p>\n\n\n<p>b</p>'), 'a\nb');
  assert.equal(htmlToPlain(''), '');
  assert.equal(htmlToPlain(null), '');
  assert.equal(htmlToPlain('  <p> </p> '), '');
});

test('htmlToPlain: one line', () => {
  assert.equal(htmlToPlain('<p>a  b</p><p>c</p>', {lines: false}), 'a b c');
  assert.equal(htmlToPlain('x&nbsp;&nbsp;y', {lines: false}), 'x y');
});

test('str / num / numOrNull / numText / pct', () => {
  assert.equal(str(null), '');
  assert.equal(str(undefined), '');
  assert.equal(str(0), '0');
  assert.equal(num('12'), 12);
  assert.equal(num(null), 0);
  assert.equal(num('x'), 0);
  assert.equal(numOrNull(null), null);
  assert.equal(numOrNull('7'), 7);
  assert.equal(numText(''), '');
  assert.equal(numText(null), '');
  assert.equal(numText('7.50'), '7.5');
  assert.equal(pct(1, 3), 33.33);
  assert.equal(pct(5, 0), 0);
  assert.equal(pct(1, 2), 50);
});

test('htmlToPlain keeps text between a < and a > that is not a tag (C-8)', () => {
  assert.equal(htmlToPlain('x <5 and y> 3', {lines: false}), 'x <5 and y> 3');
  assert.equal(htmlToPlain('<p>a &lt; b</p><p>c</p>'), 'a < b\nc');
  assert.equal(htmlToPlain('<br/>x<b>y</b>', {lines: false}), 'xy');
});
