/**
 * The reader (the text layer of a printed Pre-analysis) and the expected text (pa-doc-fields.ts) must agree on a real print of the document.
 * The fixtures are in test/fixtures/pa (data_<size>.json = the form, _read_<size>.json = what the reader returned, positions removed). R and S are
 * committed and always run. M (7 pages) and L (10 pages) are git-ignored: they run on a PC that has them and are skipped elsewhere
 * (how to make them again: test/fixtures/pa/README.txt, git-ignored).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {alignDocument} from '../src/modules/crm/preanalysis/comparison/align-document';
import {paDocumentSections} from '../src/modules/crm/preanalysis/comparison/pa-doc-fields';

const fixtures = path.resolve(__dirname, 'fixtures/pa');

for (const size of ['R', 'S', 'M', 'L']) {
  const dataFile = path.join(fixtures, `data_${size}.json`);
  const readFile = path.join(fixtures, `_read_${size}.json`);
  test(`every piece of the printed ${size} document is read and matches`, {skip: !fs.existsSync(dataFile) || !fs.existsSync(readFile)}, () => {
    const {form} = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    const read = JSON.parse(fs.readFileSync(readFile, 'utf8'));
    const names = {
      projectStatus: form.projectStatus ? 'Others' : '',
      recommendation: !form.recommendation ? '' : size === 'M' ? 'Not Recommend to Full Documentation' : 'Recommended to Full Documentation',
      investmentOptions: {TENOR: 'Tenor', RATE: 'Rate', 'DOWN-PAYMENT': 'Down Payment'},
    };
    const sections = paDocumentSections(form, names);
    const result = alignDocument(sections, read.tokens, read.sections);
    const wrong = result.pieces.filter(p => p.total && p.similarity < 0.98).map(p => `${p.key} ${p.similarity.toFixed(2)}`);
    assert.deepEqual(wrong, []);
    assert.equal(result.merged.length, 0);
  });
}
