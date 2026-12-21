/**
 * The text of the printed Pre-analysis document, piece by piece, in print order, built from the form the screens use (PreAnalysisData, read from
 * the frozen rows). It mirrors the preview components in apps/frontend/src/modules/crm/preanalysis/components/preview/*: what they print is what is
 * built here. When a preview changes (a label, an order, a format), change this file too; `test/pa-doc-fields.test.ts` compares it with the
 * text of a real print (md/preanalysis/a015-doc-text.txt).
 *
 * A piece has a `key` (the id the screen uses to find the field: the preview cell id without its prefix, or `<list>-<row>-<column>`),
 * a `label` (what the form calls it) and `section` (1 to 7). A piece with `printedLabel: true` is the row label printed in the left column of the
 * document ("Project Name"); the reader drops those, so the comparison leaves them out.
 */

import {projectStartText} from '@liugong/shared';
import {htmlToPlain, str} from '../../../../core/domain/normalize';
import {PA_SECTION_NAMES} from '@liugong/shared';
import {letters} from './letter-diff';

export type DocKind = 'text' | 'rich' | 'number' | 'date' | 'tick' | 'fixed' | 'image';
export type DocPiece = {
  key: string;
  label: string;
  section: string;
  kind: DocKind;
  text: string;
  printedLabel?: boolean;
  group?: string;
  /** a label the system document does not print (its part is switched off) but a signed sheet may: text under it is cut off from the field above */
  paperOnly?: boolean;
  /** a short text field that holds a sentence, not a name, a number, a date or a code: the usual slips of a scan are forgiven (ocr-equal slipEqual) */
  sentence?: boolean;
  /** printed only under a title of its own (the piece `<key>:label`): a signed document without that title does not hold it */
  ownTitle?: boolean;
  /** placed on the document (the reader needs it to find the text around it) but never compared nor listed: the signatory dates (user, 2026-12-16) */
  notCompared?: boolean;
  /** nothing found for it on the document is no difference: the TOTAL 0 of an empty unit table (both sides empty, user 2026-12-18) */
  emptyOnDocumentOk?: boolean;
};
export type DocSection = {id: string; title: string; pieces: DocPiece[]};
export type DocNames = {projectStatus?: string; recommendation?: string; investmentOptions?: Record<string, string>};

type Form = Record<string, any>;


/** Saved rich text as the document prints it: the text of the markup, lines kept (renderRichHtml / stripHtmlTags). */
export const plain = (v: unknown): string => htmlToPlain(v);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 04-Dec-2026 (formatPreviewDate). A date typed in another way, or one that is not a date, is printed as it is. */
export function previewDate(raw: unknown): string {
  const s = str(raw).trim();
  if (!s) return '';
  let y = 0;
  let m = 0;
  let d = 0;
  let hit: RegExpExecArray | null;
  if ((hit = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) [y, m, d] = [+hit[1], +hit[2], +hit[3]];
  else if ((hit = /^(\d{1,2})[-/ .]+([A-Za-z]{3})[A-Za-z]*[-/ .]+(\d{4})$/.exec(s))) [y, m, d] = [+hit[3], MONTHS.findIndex(x => x.toLowerCase() === hit![2].toLowerCase()) + 1, +hit[1]];
  else if ((hit = /^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})$/.exec(s))) [y, m, d] = [+hit[3], +hit[2], +hit[1]];
  else {
    const t = Date.parse(s);
    if (Number.isNaN(t)) return s;
    const dt = new Date(t);
    [y, m, d] = [dt.getFullYear(), dt.getMonth() + 1, dt.getDate()];
  }
  if (!y || m < 1 || m > 12) return s;
  return `${String(d).padStart(2, '0')}-${MONTHS[m - 1]}-${y}`;
}

/** 04 / 12 / 2026 (formatSignatureDateDisplay). */
export function signatureDate(raw: unknown): string {
  const s = str(raw).trim().replace(/\s*([/-])\s*/g, '$1');
  let hit: RegExpExecArray | null;
  if ((hit = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return `${hit[3]} / ${hit[2]} / ${hit[1]}`;
  if ((hit = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s))) return `${hit[1].padStart(2, '0')} / ${hit[2].padStart(2, '0')} / ${hit[3]}`;
  return str(raw);
}

/** Plain digits get thousand separators as in the PDF (130.000.000.000); anything else is shown as typed (formatAmount). */
export function amount(raw: unknown): string {
  const v = str(raw).trim();
  return /^\d{4,}$/.test(v) ? v.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : v;
}

function plafonNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isNaN(val) ? 0 : val;
  if (!val || typeof val !== 'string') return 0;
  let clean = val.replace(/Rp\s*/gi, '').trim();
  if (clean.includes('.') && clean.includes(',')) clean = clean.replace(/\./g, '').replace(',', '.');
  else if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) clean = clean.replace(/\./g, '');
  } else if (clean.includes(',')) {
    const parts = clean.split(',');
    clean = parts.length > 2 || (parts.length === 2 && parts[1].length === 3) ? clean.replace(/,/g, '') : clean.replace(',', '.');
  }
  const n = parseFloat(clean);
  return Number.isNaN(n) ? 0 : n;
}

/** 1.500.000.000,00 (formatPlafonCurrency). */
function plafonCurrency(n: number): string {
  if (Number.isNaN(n) || n === 0) return '0,00';
  return n.toLocaleString('id-ID', {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

type Project = {projectName: string; location: string; scope: string; startMonth: string; startYear: string};
type Group = {headName: string; projects: Project[]};

const project = (p: any): Project => ({projectName: str(p?.projectName), location: str(p?.location), scope: str(p?.scope), startMonth: str(p?.startMonth), startYear: str(p?.startYear)});

/** ensureProjectGroups of the form: groups of head projects, a flat list becomes group A. */
function projectGroups(list: any): Group[] {
  const empty = project({});
  if (!Array.isArray(list) || !list.length) return [{headName: '', projects: [empty]}];
  if (list[0] && ('projects' in list[0] || 'headName' in list[0]))
    return list.map((g: any) => ({
      headName: str(g.headName),
      projects: Array.isArray(g.projects) && g.projects.length ? g.projects.map(project) : [empty],
    }));
  return [{headName: '', projects: list.map(project)}];
}

const hasProject = (p: Project) => !!(p && (p.projectName.trim() || p.location.trim() || p.scope.trim() || p.startYear));

/** One piece per head project of renderProjectGroupListPreview: the head with all its projects, read and compared as one value. */
function projectListPieces(prefix: string, label: string, list: any): {key: string; label: string; text: string}[] {
  const groups = projectGroups(list).filter(g => g.headName.trim() || g.projects.some(hasProject));
  return groups.map((g, gi) => {
    const letter = String.fromCharCode(65 + gi);
    const projects = g.projects.filter(hasProject);
    const lines: string[] = [];
    if (g.headName.trim() || groups.length > 1) lines.push(`${letter}. ${g.headName.trim() || `Head Project ${letter}`}`);
    projects.forEach((p, pi) => {
      const parts = [p.projectName, p.location, p.scope, projectStartText(p, prefix === 'investmentProjectPlans')].filter(Boolean);
      lines.push(`${projects.length > 1 ? `${pi + 1}. ` : ''}${parts.join(' - ')}`);
    });
    return {key: `${prefix}-${gi}`, label, text: lines.join(' ')};
  });
}

type SlikEntity = {name: string; kind: 'current' | 'history' | 'investment'; letter: string};

function slikEntities(form: Form): SlikEntity[] {
  const out: SlikEntity[] = [];
  const add = (list: any, kind: SlikEntity['kind']) =>
    projectGroups(list).forEach((g, i) => {
      const letter = String.fromCharCode(65 + i);
      if (g.headName.trim()) out.push({name: g.headName.trim(), kind, letter});
    });
  // a review is listed for a head project that has a name, as in the document
  add(form.currentProjects, 'current');
  add(form.historyProjects, 'history');
  add(form.investmentProjectPlans, 'investment');
  return out;
}

function entityReview(form: Form, idx: number, entities: SlikEntity[]) {
  const target = entities[idx];
  const reviews: Record<string, any> = form.entitySlikReviews || {};
  const name = target?.name || '';
  let existing = target ? reviews[`${target.kind}_${target.letter}`] : undefined;
  if (!existing) existing = Object.values(reviews).find((r: any) => r?.entityName && r.entityName.trim().toLowerCase() === name.trim().toLowerCase());
  if (existing) return {...existing, entityName: name};
  const first = idx === 0;
  const lenderExposures = first ? form.lenderExposures || [] : [];
  const hasRecord = lenderExposures.length > 0;
  return {
    entityName: name,
    hasRecord,
    noRecordRemarks: !hasRecord && idx === entities.length - 1 ? form.applicantPefindoCheck || '' : '',
    lenderExposures,
    pefindoNotes: first ? form.pefindoNotes || '' : '',
    pefindoTerms: first ? form.pefindoTerms || '' : '',
  };
}

/**
 * The letters of the printed labels: a text that is only a label (one the reader did not recognise, a photo that splits "RECOMMENDATION:") is
 * never part of a value. "No." of the title block is left out: a lone "No" on the sheet is an answer (a tick), not that label.
 */
export function strayLabelTexts(sections: DocSection[]): Set<string> {
  return new Set(sections.flatMap(s => s.pieces).filter(p => p.printedLabel && p.key !== 'preAnalysisNo:label').map(p => letters(p.text)));
}

/** Section titles of the printed sheet, from the one list in @liugong/shared. */
export const SECTION_TITLES: Record<string, string> = Object.fromEntries(PA_SECTION_NAMES.map(s => [s.id, s.title]));

export function paDocumentSections(form: Form, names: DocNames = {}): DocSection[] {
  const sections: DocSection[] = Object.entries(SECTION_TITLES).map(([id, title]) => ({id, title, pieces: []}));
  const at = (id: string) => sections.find(s => s.id === id)!.pieces;
  const add = (section: string, key: string, label: string, kind: DocKind, text: string, extra: Partial<DocPiece> = {}) => at(section).push({key, label, section, kind, text, ...extra});
  const row = (section: string, key: string, label: string, kind: DocKind, text: string, printed: string, extra: Partial<DocPiece> = {}) => {
    add(section, `${key}:label`, `${label} (label)`, 'fixed', printed, {printedLabel: true});
    add(section, key, label, kind, text, extra);
  };
  const sentence = {sentence: true};

  // 1. general information (the title block comes before it). "No. :" is the printed label of the number, so the number on a signed sheet is the
  // Pre-analysis number row also when the system has none yet (user, 2026-12-16)
  row('1', 'preAnalysisNo', 'Pre-analysis number', 'text', str(form.preAnalysisNo), 'No. :');
  row('1', 'customerProjectName', 'Customer / Project', 'text', str(form.customerProjectName), 'Customer / Project');
  row('1', 'taxId', 'Tax ID (NPWP)', 'text', str(form.taxId), 'Tax ID (NPWP)');
  row('1', 'fapNumber', 'FAP No', 'text', str(form.fapNumber), 'FAP No');
  row('1', 'leadSource', 'Lead Source', 'text', str(form.leadSource), 'Lead Source');
  row('1', 'customerArea', 'Customer Area', 'text', str(form.customerArea), 'Customer Area');
  row('1', 'dealerPic', 'Dealer PIC', 'text', str(form.dealerPic), 'Dealer PIC');
  row('1', 'lmiPic', 'LMI PIC', 'text', str(form.lmiPic), 'LMI PIC');
  row('1', 'lfiPic', 'LFI PIC', 'text', str(form.lfiPic), 'LFI PIC');
  row('1', 'customerPic', 'Customer PIC', 'text', str(form.customerPic), 'Customer PIC');
  row('1', 'preAnalysisDate', 'Pre-Analysis Date', 'date', previewDate(form.preAnalysisDate), 'Pre-Analysis Date');
  row('1', 'equity', 'Equity', 'number', amount(form.equity), 'Equity');
  row('1', 'paidUpCapital', 'Paid up Capital', 'number', amount(form.paidUpCapital), 'Paid up Capital');
  row('1', 'sourceOfRepayment', 'Source of Repayment', 'rich', plain(form.sourceOfRepayment), 'Source of Repayment');

  // 2. project information
  row('2', 'projectName', 'Project Name', 'text', str(form.projectName), 'Project Name');
  row('2', 'projectLocation', 'Project Location', 'text', str(form.projectLocation), 'Project Location');
  row('2', 'projectAddress', 'Project Address', 'text', str(form.projectAddress), 'Project Address');
  const lists: [string, string, string, string][] = [
    ['currentProjects', 'Existing Project', 'currentProjects', 'Existing Project'],
    ['historyProjects', 'History Project', 'historyProjects', 'History Project'],
    ['investmentProjectPlans', 'New Project', 'investmentProjectPlans', 'New Project'],
  ];
  for (const [key, label, prefix, printed] of lists) {
    add('2', `${key}:label`, `${label} (label)`, 'fixed', printed, {printedLabel: true});
    for (const p of projectListPieces(prefix, label, form[key])) add('2', p.key, p.label, 'text', p.text, {group: key, ...sentence});
  }
  row('2', 'customerRole', 'Role of Customer', 'rich', plain(form.customerRole), 'Role of Customer');
  row('2', 'otherContractors', 'Other Contractor work in the same bowheer', 'rich', plain(form.otherContractors), 'Other Contractor work in the same bowheer');
  row('2', 'projectOwner', 'Project Owner', 'rich', plain(form.projectOwner), 'Project Owner');
  row('2', 'projectOwnerMainBusiness', 'Main Business of Project Owner', 'text', str(form.projectOwnerMainBusiness), 'Main Business of Project Owner', sentence);
  row('2', 'bowheerInfo', 'Bowheer Information', 'rich', plain(form.bowheerInfo), 'Bowheer Information');
  row('2', 'projectStatus', 'Project Status', 'text', `${names.projectStatus || ''}${form.projectStatusRemarks ? ` - ${form.projectStatusRemarks}` : ''}`, 'Project Status', sentence);
  add('2', 'investmentPlan:label', 'Investment Plan (label)', 'fixed', 'Investment Plan', {printedLabel: true});
  const selected: string[] = form.investmentPlanSelected || [];
  if (selected.length)
    selected.forEach((code, i) => {
      const remark = (form.investmentPlanRemarks || {})[code] || '';
      add('2', `investmentPlan-${i}`, `Investment plan: ${names.investmentOptions?.[code] || code}`, 'text', `${names.investmentOptions?.[code] || code}${remark ? ` - ${remark}` : ''}`, {group: 'investmentPlan', ...sentence});
    });
  else if (str(form.investmentPlan).trim()) add('2', 'investmentPlan', 'Investment Plan', 'rich', plain(form.investmentPlan));
  row('2', 'financingSchemeRequested', 'Financing Scheme Requested', 'rich', plain(form.financingSchemeRequested), 'Financing Scheme Requested');

  // 3. customer and group background
  const ubos = (Array.isArray(form.uboInfo) ? form.uboInfo : []).filter((u: any) => u.name || u.dateOfBirth);
  add('3', 'uboInfo:label', 'UBO (label)', 'fixed', 'UBO (Ultimate Beneficiary Owner)', {printedLabel: true});
  // printed as one line per UBO: name (date of birth)
  ubos.forEach((u: any, i: number) =>
    add('3', `uboInfo-${i}-name`, `UBO ${i + 1}`, 'text', `${str(u.name) || '-'}${u.dateOfBirth ? ` (${previewDate(u.dateOfBirth)})` : ''}`, {group: 'uboInfo'}),
  );
  row('3', 'companyBackground', 'Company Background', 'rich', plain(form.companyBackground), 'Company Background');
  // switched off in the system, the part can still be on a signed sheet: its label is kept to cut there, the text under it is extra text
  add('3', 'uboInformation:label', 'UBO Information (label)', 'fixed', 'UBO Information (Group Shareholding Structure & Legal Profile)', {printedLabel: true, ...(form.showUboInformation === false ? {paperOnly: true} : {})});
  // always a field, empty when the system prints none: UBO text only the signed document has is that field, not extra text (user, 2026-12-07)
  add('3', 'uboInformation', 'UBO Information', 'rich', form.showUboInformation !== false ? plain(form.uboInformation) : '', {ownTitle: true});
  add('3', 'milestones:label', 'Company Milestones (label)', 'fixed', 'Company Milestones', {printedLabel: true});
  add('3', 'milestones:head', 'Company Milestones (header)', 'fixed', 'Year Milestone');
  (form.milestones || []).forEach((m: any, i: number) => {
    add('3', `milestones-${i}-year`, `Milestone ${i + 1}, year`, 'text', str(m.year), {group: 'milestones'});
    add('3', `milestones-${i}-text`, `Milestone ${i + 1}, milestone`, 'text', str(m.milestone), {group: 'milestones', ...sentence});
  });
  row('3', 'existingFincoBackup', 'Existing Finco Backup', 'rich', plain(form.existingFincoBackup), 'Existing Finco Backup');

  // 4. equipment
  row('4', 'equipmentJobFit', 'Equipment-to-Job Fit', 'text', str(form.equipmentJobFit), 'Equipment-to-Job Fit', sentence);
  row('4', 'utilizationDuration', 'Utilization vs Project Duration', 'rich', plain(form.utilizationDuration), 'Utilization vs Project Duration');
  add('4', 'unitComposition:label', 'Current Unit Composition (label)', 'fixed', 'Current Unit Composition', {printedLabel: true});
  add('4', 'unitComposition:head', 'Current Unit Composition (header)', 'fixed', 'Asset Category Brand Qty');
  const units: any[] = form.unitComposition || [];
  units.forEach((u, i) => {
    add('4', `unitComposition-${i}-category`, `Unit ${i + 1}, asset category`, 'text', str(u.kategoriAset), {group: 'unitComposition'});
    add('4', `unitComposition-${i}-brand`, `Unit ${i + 1}, brand`, 'text', str(u.brand), {group: 'unitComposition'});
    add('4', `unitComposition-${i}-qty`, `Unit ${i + 1}, qty`, 'number', str(u.qty), {group: 'unitComposition'});
  });
  // the printed table always ends with its TOTAL row; the number is printed only when a unit has a quantity (user 2026-12-21: the same as the print)
  const hasQty = units.some(u => str(u.qty).trim() !== '');
  add('4', 'unitComposition-total', 'Unit composition, total', 'number', hasQty ? `TOTAL ${units.reduce((s, u) => s + (Number(u.qty) || 0), 0)}` : 'TOTAL', {group: 'unitComposition', emptyOnDocumentOk: !hasQty});
  row('4', 'priorLiugongExperience', 'Prior LiuGong Experience', 'rich', plain(form.priorLiugongExperience), 'Prior LiuGong Experience');
  row('4', 'serviceAgreementFmc', 'Have Service Agreement / FMC', 'rich', plain(form.serviceAgreementFmc), 'Have Service Agreement / FMC');

  // 5. delivery and QA
  row('5', 'deliveryStatus', 'Delivery Status', 'text', str(form.deliveryStatus), 'Delivery Status', sentence);
  row('5', 'deliveryDate', 'Delivery Date', 'date', previewDate(form.deliveryDate), 'Delivery Date');
  row('5', 'qaIlinkComment', 'QA Comment', 'text', str(form.qaDocumentName || form.qaIlinkComment), 'QA Comment - iLink/GPS Performance Check', sentence);
  row('5', 'qaConclusion', 'QA Conclusion', 'rich', plain(form.qaConclusion), 'QA Conclusion');

  // 6. cross-check with the dealer / LMI
  row('6', 'dealerCheck', 'Dealer Check', 'rich', plain(form.dealerCheck), 'Dealer Check');
  row('6', 'topDealerToCustomer', 'TOP from Dealer to Customer', 'rich', plain(form.topDealerToCustomer), 'TOP from Dealer to Customer');
  row('6', 'topLmiToDealer', 'TOP from LMI to Dealer', 'rich', plain(form.topLmiToDealer), 'TOP from LMI to Dealer');
  row('6', 'lmiArCheck', 'LMI Internal AR Check', 'rich', plain(form.lmiArCheck), 'LMI Internal AR Check');
  add('6', 'slik:label', 'SLIK/Bureau Highlight (label)', 'fixed', 'SLIK/Bureau Highlight', {printedLabel: true});
  const entities = slikEntities(form);
  entities.forEach((entity, idx) => {
    const review = entityReview(form, idx, entities);
    const name = (entity.name || '').toUpperCase();
    const g = {group: `slik-${idx}`};
    if (review.hasRecord) {
      add('6', `slik-${idx}-title`, `SLIK ${String.fromCharCode(65 + idx)}, entity`, 'text', `${String.fromCharCode(65 + idx)}. ${name} :`, g);
      if (plain(form.slikPefindoHighlight)) add('6', `slik-${idx}-highlight`, `SLIK ${String.fromCharCode(65 + idx)}, highlight`, 'rich', plain(form.slikPefindoHighlight), g);
      add('6', `slik-${idx}-head`, `SLIK ${String.fromCharCode(65 + idx)}, header`, 'fixed', 'Row Labels Sum of plafon Interest Rate', g);
      (review.lenderExposures || []).forEach((l: any, li: number) => {
        // one value per line of the table: lender, plafond and rate are read and compared together
        const plafond = str(l.plafond).trim() ? plafonCurrency(plafonNumber(l.plafond)) : '';
        add('6', `slik-${idx}-lender-${li}`, `SLIK ${String.fromCharCode(65 + idx)}, lender ${li + 1}`, 'text', [str(l.lender), plafond, str(l.rate)].filter(Boolean).join(' '), g);
      });
      add('6', `slik-${idx}-total`, `SLIK ${String.fromCharCode(65 + idx)}, grand total`, 'number', `Grand Total ${plafonCurrency((review.lenderExposures || []).reduce((s: number, l: any) => s + plafonNumber(l.plafond), 0))} -`, g);
      if (plain(review.pefindoNotes)) add('6', `slik-${idx}-notes`, `SLIK ${String.fromCharCode(65 + idx)}, notes`, 'rich', plain(review.pefindoNotes), g);
      if (review.pefindoTerms) add('6', `slik-${idx}-terms`, `SLIK ${String.fromCharCode(65 + idx)}, terms`, 'rich', plain(review.pefindoTerms), g);
    } else {
      add('6', `slik-${idx}-title`, `SLIK ${String.fromCharCode(65 + idx)}, entity`, 'text', `${String.fromCharCode(65 + idx)}. ${name} - No Records`, g);
      add('6', `slik-${idx}-noRecord`, `SLIK ${String.fromCharCode(65 + idx)}, remarks`, 'rich', plain(review.noRecordRemarks), g);
    }
  });

  // 7. preliminary assessment, recommendation, suggestions, competition, sign-off
  add('7', 'assessment:head', 'Assessment table (header)', 'fixed', 'Aspect Assessment Notes');
  add('7', 'goodProject:label', 'Good Project (label)', 'fixed', 'Good Project?', {printedLabel: true});
  add('7', 'goodProject', 'Good Project?', 'tick', form.goodProject ? 'Yes' : 'No', {group: 'assessment'});
  add('7', 'goodProjectNote', 'Good Project, notes', 'text', str(form.goodProjectNote), {group: 'assessment', ...sentence});
  add('7', 'goodCustomer:label', 'Good Customer (label)', 'fixed', 'Good Customer?', {printedLabel: true});
  add('7', 'goodCustomer', 'Good Customer?', 'tick', form.goodCustomer ? 'Yes' : 'No', {group: 'assessment'});
  add('7', 'goodCustomerNote', 'Good Customer, notes', 'text', str(form.goodCustomerNote), {group: 'assessment', ...sentence});
  add('7', 'briefNote:label', 'Brief Note (label)', 'fixed', 'Brief Note:', {printedLabel: true});
  add('7', 'briefNote', 'Brief Note', 'rich', plain(form.briefNote));
  add('7', 'recommendation:label', 'Recommendation (label)', 'fixed', 'RECOMMENDATION:', {printedLabel: true});
  add('7', 'recommendation', 'Recommendation', 'text', (names.recommendation || '').toUpperCase());
  add('7', 'suggestions:label', 'Suggestion (label)', 'fixed', 'Suggestion:', {printedLabel: true});
  (form.suggestions || []).forEach((s: unknown, i: number) => add('7', `suggestions-${i}`, `Suggestion ${i + 1}`, 'rich', str(s), {group: 'suggestions'}));
  add('7', 'competition:label', 'Competition Information (label)', 'fixed', 'Competition Information', {printedLabel: true});
  add('7', 'competition:head', 'Competition (header)', 'fixed', 'Finco Rate (effective) Purpose');
  (form.competitionTable || []).forEach((c: any, i: number) => {
    add('7', `competitionTable-${i}-finco`, `Competitor ${i + 1}, finco`, 'text', str(c.finco), {group: 'competitionTable'});
    add('7', `competitionTable-${i}-rate`, `Competitor ${i + 1}, rate`, 'text', str(c.rate), {group: 'competitionTable'});
    add('7', `competitionTable-${i}-purpose`, `Competitor ${i + 1}, purpose`, 'text', str(c.purpose), {group: 'competitionTable'});
  });
  // sign-off: three signatories per row; the cells are read one by one: the heads, the stamp boxes, then name, position and date of each signatory
  // a form without signatories still prints the grid: one empty box for each of the first three signatory roles (the roles come from Master
  // Data and are not part of the frozen form, so their heads are not compared)
  const sigs: any[] = form.signatories?.length ? form.signatories : [{}, {}, {}];
  for (let start = 0; start < sigs.length; start += 3) {
    const chunk = sigs.slice(start, start + 3);
    chunk.forEach((s, i) => add('7', `signatory-${start + i}-role`, `Signatory ${start + i + 1}, role`, 'text', str(s.role), {group: 'signoff'}));
    chunk.forEach((_s, i) => add('7', `signatory-${start + i}-stamp`, `Signatory ${start + i + 1}, stamp box`, 'fixed', '( Signature / Stamp )', {group: 'signoff'}));
    chunk.forEach((s, i) => {
      add('7', `signatory-${start + i}-name`, `Signatory ${start + i + 1}, name`, 'text', str(s.name), {group: 'signoff'});
      add('7', `signatory-${start + i}-position`, `Signatory ${start + i + 1}, position`, 'text', str(s.position), {group: 'signoff'});
      // the date of the box: on the document so the reader can place the cells, but not compared (user, 2026-12-16)
      const date = signatureDate(s.signatureDate);
      add('7', `signatory-${start + i}-date`, `Signatory ${start + i + 1}, date`, 'date', date ? `Date: ${date}` : '', {group: 'signoff', notCompared: true});
    });
  }
  return sections;
}
