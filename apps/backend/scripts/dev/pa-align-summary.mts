// one-off tool (not a test): summary of the alignment of every _read_<size>_*.json of the generated set.
// Run from apps/backend:  npx tsx scripts/dev/pa-align-summary.mts S   (form from test/fixtures/pa; the scan reads _read_<size>_*.json from md/preanalysis/test-set, git-ignored)
import fs from 'node:fs';
import path from 'node:path';
import {alignDocument} from '../../src/modules/crm/preanalysis/comparison/align-document';
import {paDocumentSections} from '../../src/modules/crm/preanalysis/comparison/pa-doc-fields';
const size = process.argv[2]; const base = path.resolve(import.meta.dirname, '../../../../md/preanalysis/test-set');
const {form} = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../../test/fixtures/pa', `data_${size}.json`), 'utf8'));
const names = {projectStatus: 'Others', recommendation: size === 'M' ? 'Not Recommend to Full Documentation' : 'Recommended to Full Documentation', investmentOptions: {TENOR: 'Tenor', RATE: 'Rate', 'DOWN-PAYMENT': 'Down Payment'}};
const secs = paDocumentSections(form, names);
for (const f of fs.readdirSync(base).filter(x => x.startsWith(`_read_${size}_`)).sort()) {
  const read = JSON.parse(fs.readFileSync(path.join(base, f), 'utf8'));
  const r = alignDocument(secs, read.tokens, read.sections);
  const real = r.pieces.filter(p => p.total);
  const short = real.filter(p => p.total <= 40);
  const ex = (a: typeof real) => a.filter(p => p.similarity >= 0.999).length;
  const ok9 = (a: typeof real) => a.filter(p => p.similarity >= 0.9).length;
  console.log(f.replace('_read_', '').replace('.json', '').padEnd(22), `pieces ${real.length}  exact ${ex(real)} (${Math.round(100 * ex(real) / real.length)}%)  >=0.9 ${ok9(real)} (${Math.round(100 * ok9(real) / real.length)}%)  short fields exact ${ex(short)}/${short.length}  pages ${read.pages} sections ${read.sections.map((s: any) => s.id).join('')} merged[${r.merged}] conf ${read.quality.avg_confidence}`);
}
