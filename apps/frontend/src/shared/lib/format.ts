/**
 * Formatters. Existing exports: money, date, calculateAgeYearsMonths, deedValidity/deriveDeedSync.
 * Shared formatters (each documents its placeholder, so a local copy can be replaced without changing what the user sees):
 *  - formatDate(v, {placeholder = '-'})                 "05 Dec 2026" (en-GB)
 *  - formatDateTime(v, {placeholder = '', year = true, separator = ', '})   "05 Dec 2026, 14:30" / year:false, separator:' ' -> "05 Dec 14:30"
 *  - formatShortDateTime(v, placeholder = '')           "05 Dec, 14:30" (day, short month, time)
 *  - formatBytes(bytes, {style = 'kb', placeholder = '-'})  style 'kb': "512 KB" / "1.5 MB"; 'units': "1.5 KB" with Bytes/KB/MB/GB; 'b': "1.5 KB" with B/KB/MB
 *  - formatIdr(v, placeholder = '-')                    "Rp 1.500.000" (id-ID grouping); empty, 0 or not a number gives the placeholder
 *  - formatNumberId(v)                                  "1.500.000", "0" when empty or not a number
 *  - formatFullRp(amount) / formatCompactRp(amount)     "Rp 1.500.000" / "Rp 1,5 M" ("Jt" for millions); not positive gives "Rp 0"
 *  - formatPercent(v)                                   "25" or "12.5": whole numbers without decimals, else up to 2 decimals without trailing zeros
 * An invalid date gives the placeholder (the old copies sometimes printed "Invalid Date").
 */
import {normalizeBirthDate} from './dates';

export const money = (n: any, compact = false) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
    ...(compact ? {notation: 'compact' as const} : {}),
  })
    .format(Number(n) || 0)
    .replace('IDR', 'Rp');

export const date = (d: any) =>
  d ? new Date(d).toLocaleDateString('en-GB', {day: '2-digit', month: 'short', year: 'numeric'}) : '—';

const toValidDate = (v: unknown): Date | null => {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : new Date(v as string | number);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** "05 Dec 2026". Empty or invalid input gives `placeholder` (default '-'; the old `date` export uses an em dash). */
export function formatDate(v: unknown, opts: {placeholder?: string} = {}): string {
  const d = toValidDate(v);
  if (!d) return opts.placeholder ?? '-';
  return d.toLocaleDateString('en-GB', {day: '2-digit', month: 'short', year: 'numeric'});
}

/** "05 Dec 2026, 14:30" (24 hour clock). year:false drops the year; separator joins date and time. */
export function formatDateTime(v: unknown, opts: {placeholder?: string; year?: boolean; separator?: string} = {}): string {
  const d = toValidDate(v);
  if (!d) return opts.placeholder ?? '';
  const day = d.toLocaleDateString('en-GB', {day: '2-digit', month: 'short', ...(opts.year === false ? {} : {year: 'numeric' as const})});
  const time = d.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', hour12: false});
  return `${day}${opts.separator ?? ', '}${time}`;
}

/** "05 Dec, 14:30": day, short month, time (no year). */
export function formatShortDateTime(v: unknown, placeholder = ''): string {
  const d = toValidDate(v);
  if (!d) return placeholder;
  return d.toLocaleString('en-GB', {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'});
}

/**
 * Human readable file size. Empty, zero or negative input gives `placeholder` (default '-').
 *  style 'kb' (default): under 1 MB in whole KB (at least 1), else one decimal MB.
 *  style 'units': Bytes / KB / MB / GB with one decimal, trailing .0 dropped.
 *  style 'b': B / KB / MB with one decimal.
 */
export function formatBytes(bytes?: number | null, opts: {style?: 'kb' | 'units' | 'b'; placeholder?: string} = {}): string {
  const placeholder = opts.placeholder ?? '-';
  if (!bytes || bytes <= 0) return placeholder;
  const style = opts.style ?? 'kb';
  if (style === 'units') {
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }
  if (style === 'b') {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** "Rp 1.500.000". Empty, 0 or not a number gives `placeholder` (default '-'). */
export function formatIdr(v: unknown, placeholder = '-'): string {
  const num = Number(v);
  if (!v || Number.isNaN(num)) return placeholder;
  return `Rp ${num.toLocaleString('id-ID')}`;
}

/** "1.500.000" (no currency); empty or not a number gives "0". */
export function formatNumberId(v: unknown): string {
  if (v === null || v === undefined || v === '') return '0';
  const num = typeof v === 'number' ? v : Number(v);
  if (Number.isNaN(num)) return '0';
  return num.toLocaleString('id-ID');
}

/** "Rp 1.500.000"; zero, negative or not a number gives "Rp 0". */
export function formatFullRp(amount: number): string {
  if (!amount || amount <= 0) return 'Rp 0';
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

/** "Rp 2,5 M" (billions), "Rp 1,5 Jt" (millions), else the full number; zero, negative or not a number gives "Rp 0". */
export function formatCompactRp(amount: number): string {
  if (!amount || amount <= 0) return 'Rp 0';
  if (amount >= 1_000_000_000) return `Rp ${(amount / 1_000_000_000).toLocaleString('id-ID', {maximumFractionDigits: 1})} M`;
  if (amount >= 1_000_000) return `Rp ${(amount / 1_000_000).toLocaleString('id-ID', {maximumFractionDigits: 1})} Jt`;
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

/** Share percentage: 25 gives "25", 12.5 gives "12.5", 33.333 gives "33.33"; empty or not finite gives "0". */
export function formatPercent(v: unknown): string {
  const n = Number(v || 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

export function calculateAgeYearsMonths(dobString?: string | null): {years: number; months: number} {
  if (!dobString) return {years: 0, months: 0};
  const normalized = normalizeBirthDate(dobString) || String(dobString).slice(0, 10);
  const parts = normalized.split('-').map(Number);
  if (parts.length !== 3 || parts.some(n => isNaN(n) || n === 0)) return {years: 0, months: 0};
  const [y, m, d] = parts;
  const dob = new Date(y, m - 1, d);
  if (isNaN(dob.getTime())) return {years: 0, months: 0};
  const today = new Date();
  let years = today.getFullYear() - dob.getFullYear();
  let months = today.getMonth() - dob.getMonth();
  if (today.getDate() < dob.getDate()) {
    months--;
  }
  if (months < 0) {
    years--;
    months += 12;
  }
  return {years: Math.max(0, years), months: Math.max(0, months)};
}
/** Derive synced deed fields from legal.deeds list.
 *  - establishmentActNo / establishmentDate  → from establishment deed (type='establishment')
 *  - latestDeedNo / latestDeedDate           → from latest deed (most recent amendment, or establishment if no amendment)
 *  - experienceYears / experienceMonths       → today - establishmentDate
 */

export function deriveDeedSync(
  legal: any,
  application?: any,
): {
  establishmentActNo: string;
  establishmentDate: string;
  latestDeedNo: string;
  latestDeedDate: string;
  experienceYears: number;
  experienceMonths: number;
  latestDeed: any | null;
  latestStakeholders: any[];
} {
  const deeds: any[] = Array.isArray(legal?.deeds)
    ? legal.deeds
    : Array.isArray(application?.legal?.deeds)
      ? application.legal.deeds
      : [];
  // establishment deed
  const estDeed = deeds.find((d: any) => d.type === 'establishment');
  const estActNo = estDeed?.deedNumber || application?.customer?.establishmentActNo || '';
  const estDateRaw = estDeed?.deedDate || application?.customer?.establishmentDate || '';
  const estDate = String(estDateRaw || '').slice(0, 10);
  // latest deed: most recent amendment by deedDate, else the establishment deed, else the first deed
  const amendments = deeds.filter((d: any) => d.type === 'amendment' && d.deedDate);
  const latestAmendment =
    amendments.slice().sort((a: any, b: any) => String(b.deedDate).localeCompare(String(a.deedDate)))[0] ||
    deeds.find((d: any) => d.type === 'amendment') ||
    null;
  const latestDeed = latestAmendment || estDeed || deeds[0] || null;
  const latestNo = latestDeed?.deedNumber || application?.latestDeedNo || '';
  const latestDate = String(latestDeed?.deedDate || '').slice(0, 10) || application?.latestDeedDate || '';
  // shareholders shown on the FAP come from the latest deed, else the application's list
  const latestStakeholders =
    Array.isArray(latestDeed?.stakeholders) && latestDeed.stakeholders.length > 0
      ? latestDeed.stakeholders
      : Array.isArray(application?.stakeholders)
        ? application.stakeholders
        : [];
  // experience from establishment date
  const {years, months} = calculateAgeYearsMonths(estDate);
  return {
    establishmentActNo: estActNo,
    establishmentDate: estDate,
    latestDeedNo: latestNo,
    latestDeedDate: latestDate,
    experienceYears: years,
    experienceMonths: months,
    latestDeed,
    latestStakeholders,
  };
}

export function deedValidity(deedDate: any) {
  if (!deedDate) return {status: 'Date not filled', active: null, expiry: null};
  const parts = String(deedDate).slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(x => !x))
    return {status: 'Date not filled', active: null, expiry: null};
  const expiry = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(expiry.getTime())) return {status: 'Date not filled', active: null, expiry: null};
  expiry.setFullYear(expiry.getFullYear() + 5);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  expiry.setHours(0, 0, 0, 0);
  const active = today <= expiry;
  return {status: active ? 'Active' : 'Inactive', active, expiry};
}
