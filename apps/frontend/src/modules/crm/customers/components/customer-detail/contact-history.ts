/**
 * The history behind the Contacts tab of the customer page: the deeds approved by Legal and the PICs of every application of the customer.
 * Pure functions, no React. `sources` is always newest application first.
 */
import {publishedDeeds} from '@liugong/shared';
import {isSameStakeholder} from '@/modules/crm/fap/legal/components/stakeholders/deed-comparison-summary';

export type HistorySource = {app: any; appNo: string; appDate: any; detail: any};
export type DeedHistoryEntry = {key: string; deed: any; prevDeed: any | null; people: any[]; sources: HistorySource[]; isCurrent: boolean};
export type PicHistoryEntry = {key: string; pic: any; sources: HistorySource[]; isCurrent: boolean};

const PIC_FIELDS = ['picName', 'position', 'phone', 'email', 'currentAddress', 'rt', 'rw', 'village', 'district', 'city', 'province', 'country', 'postalCode'];
/** The fields that make a PIC exist: a PIC with only an address region is an empty form. */
const PIC_FILLED = ['picName', 'position', 'phone', 'email', 'currentAddress'];

const norm = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const amount = (v: unknown) => Number(v || 0) || 0;
const peopleOf = (deed: any): any[] => (Array.isArray(deed?.stakeholders) ? deed.stakeholders : []);

/** The approved deeds of one application, newest deed date first; an amendment stands before the establishment deed of the same day. */
function approvedNewestFirst(detail: any): any[] {
  return [...publishedDeeds(detail?.legal)].sort(
    (a, b) => String(b.deedDate || '').localeCompare(String(a.deedDate || '')) || Number(b.type === 'amendment') - Number(a.type === 'amendment'),
  );
}

/** The same deed: type, number and date. A deed without a number or a date is never the same as another one. */
export function isSameDeed(a: any, b: any): boolean {
  if (!norm(a?.deedNumber) || !norm(a?.deedDate)) return false;
  return norm(a.type) === norm(b?.type) && norm(a.deedNumber) === norm(b?.deedNumber) && norm(a.deedDate) === norm(b?.deedDate);
}

/** The same people: as many, and each one (isSameStakeholder: by ID number) with the same position, shares and deposited capital. */
export function hasSamePeople(a: any[], b: any[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...b];
  return a.every(p => {
    const i = left.findIndex(
      q =>
        isSameStakeholder(p, q) &&
        norm(p.positions) === norm(q.positions) &&
        Math.abs(amount(p.sharePercentage) - amount(q.sharePercentage)) < 0.01 &&
        Math.abs(amount(p.depositedCapital) - amount(q.depositedCapital)) < 0.01,
    );
    if (i < 0) return false;
    left.splice(i, 1);
    return true;
  });
}

/**
 * Every approved deed of every application, newest deed first. The same deed with the same people in several applications is one entry with
 * all of its applications; with other people it stays a separate entry. `prevDeed` is the deed before it in the SAME application.
 */
export function buildDeedHistory(sources: HistorySource[], currentDeedId?: string | null): DeedHistoryEntry[] {
  const entries: DeedHistoryEntry[] = [];
  for (const source of sources) {
    const deeds = approvedNewestFirst(source.detail);
    deeds.forEach((deed, i) => {
      const people = peopleOf(deed);
      const isCurrent = Boolean(currentDeedId) && deed.id === currentDeedId;
      const twin = entries.find(
        e => !e.sources.some(s => s.app.id === source.app.id) && isSameDeed(e.deed, deed) && hasSamePeople(e.people, people),
      );
      if (twin) {
        twin.sources.push(source);
        twin.isCurrent = twin.isCurrent || isCurrent;
      } else {
        entries.push({key: `${source.app.id}:${deed.id ?? i}`, deed, prevDeed: deeds[i + 1] || null, people, sources: [source], isCurrent});
      }
    });
  }
  // the sort is stable: deeds of the same day keep the order of their applications
  return entries.sort(
    (a, b) =>
      String(b.deed.deedDate || '').localeCompare(String(a.deed.deedDate || '')) ||
      Number(b.deed.type === 'amendment') - Number(a.deed.type === 'amendment'),
  );
}

export const isPicFilled = (pic: any) => PIC_FILLED.some(k => norm(pic?.[k]));
export const isSamePic = (a: any, b: any) => PIC_FIELDS.every(k => norm(a?.[k]) === norm(b?.[k]));

/** The PIC of every application that has one, newest first; equal PICs in a row are one entry. The first entry is the one on the card. */
export function buildPicHistory(sources: HistorySource[]): PicHistoryEntry[] {
  const entries: PicHistoryEntry[] = [];
  for (const source of sources) {
    const pic = source.detail?.pic;
    if (!pic || !isPicFilled(pic)) continue;
    const last = entries[entries.length - 1];
    if (last && isSamePic(last.pic, pic)) last.sources.push(source);
    else entries.push({key: source.app.id, pic, sources: [source], isCurrent: entries.length === 0});
  }
  return entries;
}

/** The number of records behind the entries: from 2 on there is older data, so the View history button is shown. */
export const historyCount = (entries: {sources: HistorySource[]}[]) => entries.reduce((n, e) => n + e.sources.length, 0);

export type PicOfApplication = {pic: any; app: any; appNo: string; appDate: any};
