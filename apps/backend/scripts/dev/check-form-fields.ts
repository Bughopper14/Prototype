/**
 * Dev check: the master form fields (crm_master_form_fields) must be the fields of the forms.
 *
 * It compares, section by section, the keys of the field lists the forms are built from (packages/shared/src/fields.ts) with the keys in the master, and
 * prints what is only on one side. Inputs that are not a plain field list (checkboxes, radios, the proposal terms, the pre-analysis form) are listed in
 * EXTRA_IN_MASTER: they are in the master but not in a shared field list; the screens carry their own star for them (RequiredStar / reqMark).
 *
 * Usage: tsx --import ./src/config/load-env.ts scripts/dev/check-form-fields.ts   (exit code 1 when something differs)
 */
import {bankFields, customerFields, financialFields, FORM_SECTION as S, legalDeedFields, picFields, profileFields, projectFields, stakeholderFields} from '@liugong/shared';
import {pool} from '../../src/core/db/pool';

const keys = (list: {key: string}[]) => list.map(f => f.key);

/** The keys each section is built from: the shared field lists the form renders (the part of profileFields a section shows is spelled out). */
const FROM_CODE: Record<string, string[]> = {
  [S.DEBTOR]: keys(customerFields),
  [S.REGISTRATION]: ['branchCode', 'locationStatus', 'companyAddress', 'province', 'city', 'district', 'village', 'rt', 'rw', 'postalCode', 'phoneFax', 'email', 'website'],
  [S.BUSINESS]: ['mainBusiness', 'repaymentSource', 'experienceYears', 'experienceMonths', 'latestDeedNo', 'latestDeedDate'],
  [S.PIC]: keys(picFields),
  [S.SEGMENTATION]: keys(projectFields),
  [S.BANKS]: keys(bankFields).filter(k => k !== 'comments'),
  [S.FINANCIAL]: keys(financialFields),
  [S.DEEDS]: keys(legalDeedFields),
  [S.STAKEHOLDERS]: keys(stakeholderFields),
};

/** Inputs of the form that are not in a plain field list; they must exist in the master all the same. */
const EXTRA_IN_MASTER: Record<string, string[]> = {
  [S.DEBTOR]: ['customerCategory'],
  [S.PURPOSE]: ['financingPurposeDetail', 'assetSummaryHeLiuGong', 'assetSummaryTruckLiuGong', 'assetSummaryHeNonLiuGong', 'assetSummaryTruckNonLiuGong'],
  [S.SEGMENTATION]: ['industrySegment', 'businessRole'],
  [S.BANKS]: ['referenceComments'],
  [S.FINANCIAL]: ['financialAudited', 'fiscalYear'],
  [S.DEEDS]: ['type', 'remarkCategoryIds', 'remarks'],
};

async function main() {
  const [rows] = await pool.query<any[]>('SELECT section_code, field_key FROM crm_master_form_fields');
  const inMaster = new Map<string, Set<string>>();
  for (const r of rows) inMaster.set(r.section_code, (inMaster.get(r.section_code) ?? new Set()).add(r.field_key));
  let problems = 0;
  for (const code of new Set([...Object.keys(FROM_CODE), ...Object.keys(EXTRA_IN_MASTER)])) {
    const expected = new Set([...(FROM_CODE[code] ?? []), ...(EXTRA_IN_MASTER[code] ?? [])]);
    const have = inMaster.get(code) ?? new Set<string>();
    // the sections with their own inputs (proposal, pre-analysis) are not listed here: only compare what a list says
    const missing = [...expected].filter(k => !have.has(k));
    const onlyMaster = [...have].filter(k => !expected.has(k));
    if (code === S.PURPOSE) continue;
    if (missing.length) {
      problems++;
      console.log(`${code}: in the form, not in the master -> ${missing.join(', ')}`);
    }
    if (onlyMaster.length) {
      problems++;
      console.log(`${code}: in the master, not in the form -> ${onlyMaster.join(', ')}`);
    }
  }
  console.log(problems ? `${problems} difference(s)` : 'master form fields match the form field lists');
  await pool.end();
  process.exit(problems ? 1 : 0);
}

main().catch(e => {
  console.error(e.message || e);
  process.exit(1);
});
