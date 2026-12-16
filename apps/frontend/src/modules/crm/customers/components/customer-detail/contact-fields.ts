/** What the Contacts tab of the customer page shows of an owner or board member (a stakeholder of the deed): field values as text. */
import {formatFieldDisplayValue} from '@/shared/master-data';
import {documentFileBadgeInfo, stakeholderFields, storedDocumentUrl} from '@liugong/shared';
import {canStakeholderSign, isSameStakeholder, stakeholderFullName} from '@/modules/crm/fap/legal/components/stakeholders/deed-comparison-summary';
import {formatKtpDisplay} from './detail-helpers';
import {formatShortDate} from '@/modules/crm/customers/lib/customer-format';

const FIELD = new Map(stakeholderFields.map(f => [f.key, f]));

/** The display text of one stakeholder field ('' when empty): master names for IDs (position, regions ...), labels for choices. */
export function personValue(person: any, key: string, master: any): string {
  const f = FIELD.get(key);
  const raw = person?.[key];
  if (!f) return String(raw ?? '').trim();
  return formatFieldDisplayValue(f, raw, master, new Set());
}

export const personName = (person: any) => stakeholderFullName(person, '—');
export const personCanSign = (person: any) => canStakeholderSign(person);
export const isPassportPerson = (person: any) => String(person?.idType || '').toUpperCase().startsWith('PASSPORT');

/** "Individual, Male": the line under the name. */
export function personKindLine(person: any, master: any): string {
  return [personValue(person, 'stakeholderType', master), personValue(person, 'gender', master)].filter(Boolean).join(', ');
}

/** The first ID (KTP or Passport) and the second (NPWP or KITAS), each with its label. */
export function personIds(person: any): {label: string; value: string}[] {
  const passport = isPassportPerson(person);
  const first = String(person?.idNumber || '').trim();
  const second = String(person?.idNumberSecondary || '').trim();
  return [
    first ? {label: passport ? 'Passport' : 'KTP', value: passport ? first : formatKtpDisplay(first)} : null,
    second ? {label: passport ? 'KITAS' : 'NPWP', value: passport ? second : npwpDots(second)} : null,
  ].filter(Boolean) as {label: string; value: string}[];
}

/** A 15-digit NPWP as 09.876.543.2-101.234; any other NPWP (the 16-digit one) as it is. */
export function npwpDots(raw: unknown): string {
  const s = String(raw ?? '').trim();
  const d = s.replace(/\D/g, '');
  return d.length === 15 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}.${d.slice(8, 9)}-${d.slice(9, 12)}.${d.slice(12)}` : s;
}

export function rupiah(raw: unknown): string {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? `Rp ${n.toLocaleString('id-ID')}` : '';
}

export function sharePct(person: any): number | null {
  const n = Number(person?.sharePercentage);
  return person?.sharePercentage === null || person?.sharePercentage === undefined || !Number.isFinite(n) ? null : n;
}

/** "Jakarta, 11 May 1980 (46 years 7 months)". */
export function personBirth(person: any): string {
  const place = String(person?.placeOfBirth || '').trim();
  const day = person?.dateOfBirth ? formatShortDate(person.dateOfBirth) : '';
  let age = '';
  const born = person?.dateOfBirth ? new Date(person.dateOfBirth) : null;
  if (born && !isNaN(born.getTime())) {
    const now = new Date();
    let months = (now.getFullYear() - born.getFullYear()) * 12 + now.getMonth() - born.getMonth();
    if (now.getDate() < born.getDate()) months -= 1;
    if (months >= 0) age = `${Math.floor(months / 12)} years ${months % 12} months`;
  }
  const text = [place, day].filter(Boolean).join(', ');
  return text ? `${text}${age ? ` (${age})` : ''}` : '';
}

/** Street, RT/RW, village, district, city and province as one line; a part the street line already holds is not added again. */
export function personAddress(person: any, master: any): string {
  const street = String(person?.address || '').trim();
  const has = (part: string) => street.toLowerCase().includes(part.toLowerCase());
  const rtRw = [person?.rt, person?.rw].some(v => String(v ?? '').trim()) && !/\bRT\b/i.test(street) ? `RT/RW ${person?.rt || '-'}/${person?.rw || '-'}` : '';
  const regions = ['village', 'district', 'cityRegency', 'province']
    .map(k => personValue(person, k, master))
    .filter(v => v && v !== 'Others' && !has(v));
  return [street, rtRw, ...regions].filter(Boolean).join(', ');
}

export type PersonDoc = {key: string; docLabel: string; fileName: string; url: string; mime?: string; badge: {kind: string; label: string}};

/** The identity files on the stakeholder (KTP, NPWP, Passport, KITAS). */
export function personDocs(person: any): PersonDoc[] {
  const out: PersonDoc[] = [];
  const add = (key: string, docLabel: string, rawUrl?: string, rawName?: string, mime?: string) => {
    const url = storedDocumentUrl(rawUrl) || rawUrl || '';
    if (!url) return;
    const fileName = rawName || `${docLabel}_document`;
    out.push({key, docLabel, fileName, url, mime, badge: documentFileBadgeInfo(fileName, mime)});
  };
  add('ktp', 'KTP', person?.ktpUrl, person?.ktpFileName, person?.ktpMime);
  add('npwp', 'NPWP', person?.npwpUrl, person?.npwpFileName, person?.npwpMime);
  add('passport', 'Passport', person?.passportUrl, person?.passportFileName, person?.passportMime);
  add('kitas', 'KITAS', person?.kitasUrl, person?.kitasFileName, person?.kitasMime);
  if (!out.length && (person?.fileUrl || person?.document_path)) {
    const passport = isPassportPerson(person);
    add(passport ? 'passport' : 'ktp', passport ? 'Passport' : 'KTP', person.fileUrl || person.document_path, person.file_name);
  }
  return out;
}

/**
 * The identity files of a person: on the stakeholder itself, else on the same person in the newest other deed that has them (an amendment
 * deed does not always carry the KTP again). `deeds` newest first.
 */
export function personDocsFromDeeds(person: any, deeds: any[]): PersonDoc[] {
  const own = personDocs(person);
  if (own.length) return own;
  for (const deed of deeds) {
    const same = (Array.isArray(deed?.stakeholders) ? deed.stakeholders : []).find((s: any) => isSameStakeholder(s, person));
    const docs = same ? personDocs(same) : [];
    if (docs.length) return docs;
  }
  return [];
}
