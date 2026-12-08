/**
 * Puts the QA file of every Pre-analysis form that already has one into the document checklist of its application (PREANALYSIS-QA row; the row is added to the
 * application's checklist when its workflow has none). Files attached from now on are put there when the form is saved (FormFileChecklist).
 *
 * Usage (from apps/backend):
 *   npx tsx --import ./src/config/load-env.ts scripts/pa-qa-checklist-backfill.ts --dry-run [--app A-001-26-00001]
 *   npx tsx --import ./src/config/load-env.ts scripts/pa-qa-checklist-backfill.ts            (writes)
 *
 * Back up the database first (mysqldump). Safe to run again: a form whose QA file is already the active file of its row is left alone.
 */
import 'reflect-metadata';
import {NestFactory} from '@nestjs/core';
import {AppModule} from '../src/app.module';
import {CrmDatabase} from '../src/core/db/crm-database';
import {CRM} from '../src/core/db/crm-tables';
import {FormFileChecklist} from '../src/modules/crm/documents/form-file-checklist';
import {PA_QA_DOCUMENT} from '../src/modules/crm/applications/constants';

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const only = args.includes('--app') ? args[args.indexOf('--app') + 1] : undefined;
  const app = await NestFactory.createApplicationContext(AppModule, {logger: ['error', 'warn']});
  const db = app.get(CrmDatabase);
  const checklist = app.get(FormFileChecklist);
  const [forms] = await db.pool.query<any[]>(
    `SELECT f.application_id,a.application_number,f.qa_document_path AS path,COALESCE(f.updated_by,f.created_by,1) AS by_user,
            EXISTS(SELECT 1 FROM ${CRM.applicationDocumentFiles} x WHERE x.application_id=f.application_id AND x.storage_path=f.qa_document_path AND x.deleted_at IS NULL AND x.is_active=1) AS filed
     FROM ${CRM.preanalysisForms} f JOIN ${CRM.applications} a ON a.id=f.application_id
     WHERE f.qa_document_path IS NOT NULL AND a.deleted_at IS NULL ${only ? 'AND a.application_number=?' : ''} ORDER BY a.application_number`,
    only ? [only] : [],
  );
  let done = 0;
  for (const f of forms) {
    if (Number(f.filed)) {
      console.log(`${f.application_number} | ${f.path} | already in the checklist`);
      continue;
    }
    if (dryRun) {
      console.log(`${f.application_number} | ${f.path} | would be put in the checklist`);
      continue;
    }
    await checklist.sync(f.application_id, PA_QA_DOCUMENT, f.path, Number(f.by_user));
    done++;
    console.log(`${f.application_number} | ${f.path} | put in the checklist`);
  }
  console.log(`\n${dryRun ? 'DRY RUN. ' : ''}forms with a QA file: ${forms.length}, ${dryRun ? 'checked' : `done ${done}`}`);
  await app.close();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
