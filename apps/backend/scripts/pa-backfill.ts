/**
 * Compares the signed Pre-analysis files that were uploaded before the Document Comparison existed (no comparison, no UPLOADED freeze).
 *
 * Usage (from apps/backend):
 *   npx tsx --import ./src/config/load-env.ts scripts/pa-backfill.ts --dry-run [--no-read] [--app A-001-26-00001]
 *   npx tsx --import ./src/config/load-env.ts scripts/pa-backfill.ts            (writes)
 *
 * Back up crm_frozen_preanalysis_* , crm_preanalysis_document_ocr_* and crm_frozen_applications before a real run (see md/plans/plan-2026-12-05.md).
 * Safe to run again: a file that already has a comparison is left alone. Rules: see src/modules/crm/preanalysis/comparison/pa-backfill.ts.
 */
import 'reflect-metadata';
import {NestFactory} from '@nestjs/core';
import {AppModule} from '../src/app.module';
import {PaBackfillService} from '../src/modules/crm/preanalysis/comparison/pa-backfill';

async function main() {
  const args = process.argv.slice(2);
  const app = await NestFactory.createApplicationContext(AppModule, {logger: ['error', 'warn']});
  const dryRun = args.includes('--dry-run');
  const appIndex = args.indexOf('--app');
  const lines = await app.get(PaBackfillService).run({dryRun, read: !args.includes('--no-read'), applicationNumber: appIndex >= 0 ? args[appIndex + 1] : undefined});
  for (const l of lines) console.log([l.application, l.fileName, l.active ? 'active' : 'history', l.rule ?? '-', l.outcome, l.reason ?? '', l.differences !== undefined ? `${l.differences} differences` : '', l.closed ? 'review closed' : ''].filter(Boolean).join(' | '));
  const count = (o: string) => lines.filter(l => l.outcome === o).length;
  const reasons = new Map<string, number>();
  for (const l of lines.filter(x => x.outcome === 'skipped')) reasons.set(l.reason ?? '', (reasons.get(l.reason ?? '') ?? 0) + 1);
  console.log(`\n${dryRun ? 'DRY RUN. ' : ''}files ${lines.length}: done ${count('done')}, would do ${count('would')}, skipped ${count('skipped')}`);
  for (const [r, n] of reasons) console.log(`  skipped ${n}: ${r}`);
  await app.close();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
