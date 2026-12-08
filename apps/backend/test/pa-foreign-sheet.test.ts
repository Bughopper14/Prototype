/** A signed document whose content is far from the system's (2026-12-08, the sheet of another company): nothing is cut or moved to another field. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {alignDocument} from '../src/modules/crm/preanalysis/comparison/align-document';
import type {DocPiece, DocSection} from '../src/modules/crm/preanalysis/comparison/pa-doc-fields';
import type {ObsToken} from '../src/modules/crm/preanalysis/comparison/letter-diff';

const piece = (key: string, text: string, extra: Partial<DocPiece> = {}): DocPiece => ({key, label: key, section: '1', kind: 'text', text, ...extra});

/** One token per word; `lines`: [text, x, y] of every line the reader found. */
function read(lines: [string, number, number][]): ObsToken[] {
  return lines.flatMap(([text, x, y], l) => text.split(' ').map((t, i) => ({t, n: t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), p: 1, l, c: 0.99, b: [x + i * 0.06, y, x + i * 0.06 + 0.05, y + 0.01]}) as unknown as ObsToken));
}

const found = (sections: DocSection[], tokens: ObsToken[]) => new Map(alignDocument(sections, tokens, []).pieces.map(p => [p.key, p.found]));

test('a text with its own title takes nothing when the paper does not print the title', () => {
  const sections: DocSection[] = [
    {id: '1', title: '', pieces: [
      piece('companyBackground', 'PT Handalan is a family company in Kalimantan'),
      piece('uboInformation:label', 'UBO Information (Group Shareholding Structure & Legal Profile)', {kind: 'fixed', printedLabel: true}),
      piece('uboInformation', 'Shareholders of the group in Kalimantan since 2019', {kind: 'rich', ownTitle: true}),
    ]},
  ];
  const got = found(sections, read([['Didirikan tahun 2016 di Jakarta. Transmisi PLN di Kalimantan sejak 2019.', 0.1, 0.1]]));
  assert.equal(got.get('uboInformation'), '');
  assert.match(got.get('companyBackground')!, /sejak 2019\.$/);
});

test('more head projects in the system than on paper: the rest of the paper head is not given to the next one', () => {
  const sections: DocSection[] = [
    {id: '1', title: '', pieces: [
      piece('currentProjects-0', 'A. PT Handalan 1. Harvesting - Riau - Start from 2022', {group: 'currentProjects'}),
      piece('currentProjects-1', 'B. PT Pangan Sejahtera 1. FMCG distribution - Jakarta - Start from 2022', {group: 'currentProjects'}),
    ]},
  ];
  const got = found(sections, read([
    ['A. Transmisi Balikpapan', 0.1, 0.1],
    ['1. Tower 1-20 - Balikpapan - Pondasi - Start from November 2025', 0.1, 0.12],
    ['2. Tower 21-40 - Samboja - Erection - Start from December 2025', 0.1, 0.14],
    ['3. Gudang material - Balikpapan - Logistik - Start from February 2025', 0.1, 0.16],
  ]));
  assert.equal(got.get('currentProjects-1'), '');
  assert.match(got.get('currentProjects-0')!, /February 2025$/);
});

test('a table with other content on paper is read row by row, column by column', () => {
  const sections: DocSection[] = [
    {id: '1', title: '', pieces: [
      piece('milestones:head', 'Year Milestone', {kind: 'fixed'}),
      ...['2008|Company founded in Medan', '2012|First sawit contract', '2022|Group restructuring'].flatMap((row, i) => {
        const [year, text] = row.split('|');
        return [piece(`milestones-${i}-year`, year, {group: 'milestones'}), piece(`milestones-${i}-text`, text, {group: 'milestones'})];
      }),
    ]},
  ];
  const got = found(sections, read([
    ['Year', 0.2, 0.1], ['Milestone', 0.4, 0.1],
    ['2016', 0.2, 0.12], ['Pendirian perusahaan', 0.4, 0.12],
    ['2019', 0.2, 0.14], ['Kontrak PLN pertama', 0.4, 0.14],
  ]));
  assert.deepEqual([got.get('milestones-0-year'), got.get('milestones-0-text')], ['2016', 'Pendirian perusahaan']);
  assert.deepEqual([got.get('milestones-1-year'), got.get('milestones-1-text')], ['2019', 'Kontrak PLN pertama']);
  assert.deepEqual([got.get('milestones-2-year'), got.get('milestones-2-text')], ['', '']);
});

test('a head project keeps its head on a line of its own', () => {
  const sections: DocSection[] = [{id: '1', title: '', pieces: [piece('historyProjects-0', 'A. PT Bumi 1. Harvesting - Riau - Start from 2022', {group: 'historyProjects'})]}];
  const got = found(sections, read([['A. Gardu induk', 0.1, 0.1], ['GI 150 kV Karang Joang, Balikpapan, Start from 2022', 0.12, 0.12]]));
  assert.equal(got.get('historyProjects-0'), 'A. Gardu induk\nGI 150 kV Karang Joang, Balikpapan, Start from 2022');
});

test('SLIK entities of another company are read entity by entity, part by part', () => {
  const lenders = ['PT Astra Sedaya Finance 11.737.642.751,00 6.5', 'PT Bank Central Asia Tbk 13.533.553.504,00 9.5', 'PT Bank Nano Syariah 6.163.669.402,00'];
  const g = (i: number) => ({group: `slik-${i}`});
  const sections: DocSection[] = [{id: '1', title: '', pieces: [
    piece('slik-0-title', 'A. PT HANDALAN PUTRAMAS SANTOSA (HPS) :', g(0)),
    piece('slik-0-highlight', 'No Records Payment - New Established Company', {...g(0), kind: 'rich'}),
    piece('slik-0-head', 'Row Labels Sum of plafon Interest Rate', {...g(0), kind: 'fixed'}),
    ...lenders.map((t, i) => piece(`slik-0-lender-${i}`, t, g(0))),
    piece('slik-0-total', 'Grand Total 31.434.865.657,00 -', {...g(0), kind: 'number'}),
    piece('slik-0-notes', 'Based on Pefindo Checking on 4 Sept 2026', {...g(0), kind: 'rich'}),
    piece('slik-1-title', 'B. PT PANGAN SEJAHTERA SANTOSA (PASS) - No Records', g(1)),
    piece('slik-1-noRecord', 'Payment history is clean for the whole group', {...g(1), kind: 'rich'}),
  ]}];
  const got = found(sections, read([
    ['A. TRANSMISI BALIKPAPAN:', 0.285, 0.1], ['Kolektibilitas 1 di semua fasilitas', 0.286, 0.11],
    ['Row Labels', 0.29, 0.12], ['Sum of plafon', 0.71, 0.12], ['Interest Rate', 0.87, 0.12],
    ['Bank Mandiri', 0.29, 0.13], ['2.000.000.000,00', 0.7, 0.13], ['9.5', 0.93, 0.13],
    ['Grand Total', 0.29, 0.14], ['2.000.000.000,00', 0.7, 0.14],
    ['Tidak ada tunggakan', 0.283, 0.15],
    ['B. GARDU INDUK - No Records', 0.283, 0.16], ['Tidak ada catatan negatif', 0.295, 0.17],
  ]));
  assert.equal(got.get('slik-0-title'), 'A. TRANSMISI BALIKPAPAN:');
  assert.equal(got.get('slik-0-highlight'), 'Kolektibilitas 1 di semua fasilitas');
  assert.equal(got.get('slik-0-lender-0'), 'Bank Mandiri 2.000.000.000,00 9.5');
  assert.deepEqual([got.get('slik-0-lender-1'), got.get('slik-0-lender-2')], ['', '']);
  assert.equal(got.get('slik-0-total'), 'Grand Total 2.000.000.000,00');
  assert.equal(got.get('slik-0-notes'), 'Tidak ada tunggakan');
  assert.equal(got.get('slik-1-title'), 'B. GARDU INDUK - No Records');
  assert.equal(got.get('slik-1-noRecord'), 'Tidak ada catatan negatif');
});

test('other suggestions on paper: one printed bullet is one suggestion, no word is shared', () => {
  // the brief note above is printed over the whole width of the page
  const note = 'Layak dibiayai dengan financial lease 36 bulan karena proyek PLN dengan termin bulanan yang sudah berjalan';
  const sections: DocSection[] = [{id: '1', title: '', pieces: [
    piece('briefNote', note),
    ...['Corporate Guarantee from PT PASS', 'Personal Guarantee from Hansen Santosa', 'Project limited only for Sinarmas'].map((t, i) => piece(`suggestions-${i}`, t, {group: 'suggestions', kind: 'rich'})),
  ]}];
  const got = found(sections, read([[note, 0.04, 0.08], ['Jaminan fidusia atas unit', 0.05, 0.1], ['Asuransi all risk', 0.05, 0.11]]));
  assert.deepEqual([0, 1, 2].map(i => got.get(`suggestions-${i}`)), ['Jaminan fidusia atas unit', 'Asuransi all risk', '']);
});

/** The sign-off grid as a scan reads it: a line per cell, three boxes to a row, a fourth box under the first. */
const signGridPaper = (): [string, number, number][] => [
  ['Propose by', 0.04, 0.36], ['Reviewed by:', 0.35, 0.36], ['Approved by:', 0.66, 0.36],
  ['(Signature/Stamp)', 0.14, 0.42], ['(Signature/Stamp)', 0.45, 0.42], ['(Signature/Stamp)', 0.75, 0.42],
  ['Putri Simanjuntak', 0.04, 0.46], ['Rahmat Hidayat', 0.35, 0.46], ['Hendra Wijaya', 0.66, 0.46],
  ['Account Officer', 0.04, 0.475], ['Credit Analyst', 0.35, 0.475], ['Head of Credit', 0.66, 0.475],
  ['Date: 08 12 2026', 0.04, 0.49], ['Date: 08 12 2026', 0.35, 0.49], ['Date: 08 12 2026', 0.66, 0.49],
  ['Checked by:', 0.04, 0.52], ['(Signature/Stamp)', 0.14, 0.56], ['Extra', 0.04, 0.6], ['Legal', 0.04, 0.615], ['Date: 08 12 2026', 0.04, 0.63],
];
const signPieces = (people: {role: string; name: string; position: string}[], date: string) =>
  people.flatMap((s, i) => [
    piece(`signatory-${i}-role`, s.role, {group: 'signoff'}),
    piece(`signatory-${i}-stamp`, '( Signature / Stamp )', {group: 'signoff', kind: 'fixed'}),
    piece(`signatory-${i}-name`, s.name, {group: 'signoff'}),
    piece(`signatory-${i}-position`, s.position, {group: 'signoff'}),
    piece(`signatory-${i}-date`, date, {group: 'signoff', kind: 'date'}),
  ]);

test('other signatories on paper: every box is read in its own place, a box only the paper has is kept apart', () => {
  const people = [
    {role: 'Propose by :', name: 'Amanda Cynthia', position: 'Senior Account Manager'},
    {role: 'Reviewed by :', name: 'Maria Regina', position: 'Dept. Head'},
    {role: 'Approved by :', name: 'Jembar Ganda E', position: 'Director'},
  ];
  const sections: DocSection[] = [{id: '1', title: '', pieces: [piece('briefNote', 'Layak dibiayai'), ...signPieces(people, '')]}];
  const al = alignDocument(sections, read([['Layak dibiayai', 0.04, 0.3], ...signGridPaper()]), []);
  const got = new Map(al.pieces.map(p => [p.key, p.found]));
  assert.deepEqual([0, 1, 2].map(i => got.get(`signatory-${i}-name`)), ['Putri Simanjuntak', 'Rahmat Hidayat', 'Hendra Wijaya']);
  assert.deepEqual([0, 1, 2].map(i => got.get(`signatory-${i}-position`)), ['Account Officer', 'Credit Analyst', 'Head of Credit']);
  assert.equal(got.get('signatory-1-date'), 'Date: 08 12 2026');
  const box = al.extras.find(e => e.signatory !== undefined);
  assert.deepEqual([box?.signatory, box?.lines], [3, ['Checked by:', 'Extra', 'Legal', 'Date: 08 12 2026']]);
});

test('no signatory in the system: the boxes the form prints empty take the names of the paper', () => {
  const empty = [0, 1, 2].map(() => ({role: '', name: '', position: ''}));
  const sections: DocSection[] = [{id: '1', title: '', pieces: [piece('briefNote', 'Layak dibiayai'), ...signPieces(empty, '')]}];
  const got = found(sections, read([['Layak dibiayai', 0.04, 0.3], ...signGridPaper()]));
  assert.deepEqual([0, 1, 2].map(i => got.get(`signatory-${i}-name`)), ['Putri Simanjuntak', 'Rahmat Hidayat', 'Hendra Wijaya']);
  assert.equal(got.get('signatory-2-position'), 'Head of Credit');
});
