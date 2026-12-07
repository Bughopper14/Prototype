// one-off tool (not a test): aligns a generated print of the Pre-analysis with its form and lists the pieces below 0.98.
// Run from apps/backend:  npx tsx scripts/dev/pa-align-report.mts [R|S|M|L] [read.json]   (needs md/preanalysis/test-set, git-ignored)
import fs from 'node:fs';
import path from 'node:path';
import {paDocumentSections} from '../../src/modules/crm/preanalysis/comparison/pa-doc-fields';
import {alignDocument} from '../../src/modules/crm/preanalysis/comparison/align-document';
const base = path.resolve(import.meta.dirname, '../../../../md/preanalysis/test-set');
const [size, readFile] = [process.argv[2] || 'M', process.argv[3] || path.join(base, `_read_${process.argv[2] || 'M'}.json`)];
const {form} = JSON.parse(fs.readFileSync(path.join(base, `data_${size}.json`), 'utf8'));
const names = {projectStatus: form.projectStatus ? 'Others' : '', recommendation: !form.recommendation ? '' : size === 'M' ? 'Not Recommend to Full Documentation' : 'Recommended to Full Documentation', investmentOptions: {TENOR: 'Tenor', RATE: 'Rate', 'DOWN-PAYMENT': 'Down Payment'}};
const read = JSON.parse(fs.readFileSync(readFile, 'utf8'));
const secs = paDocumentSections(form, names);
const pieces = secs.flatMap(s => s.pieces).filter(p => p.kind !== 'image' && !p.printedLabel).map(p => ({key: p.key, text: p.text}));
const r = alignDocument(secs, read.tokens, read.sections);
const bad = r.pieces.filter(p => p.total && p.similarity < 0.98);
console.log(size, 'pieces', pieces.length, 'words read', read.tokens.length, 'exact', r.pieces.filter(p => p.total && p.similarity >= 0.999).length, 'below 0.98:', bad.length);
console.log(bad.slice(0, 25).map(p => `${p.key} ${p.similarity.toFixed(2)} expected[${pieces.find(x => x.key === p.key)!.text.slice(0, 40)}] found[${p.found.slice(0, 50)}]`).join('\n'));
console.log('extras:', r.extras.filter(e => e.letters >= 3).slice(0, 25).map(e => `${e.after}: ${e.text.slice(0, 80)}`).join('\n'));
