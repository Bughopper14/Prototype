/** Shared manual override for the "on <date>" text printed in FAP and Pre-Analysis document footers. */
import {useEffect, useState} from 'react';
import {formatDate} from './format';

const EVENT = 'print-footer-date-changed';
let customIso = '';

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalIso(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function getPrintDateIso(): string {
  return customIso || todayIso();
}

export function isCustomPrintDate(): boolean {
  return Boolean(customIso);
}

export function getPrintFooterDate(): string {
  const d = customIso ? parseLocalIso(customIso) : new Date();
  return formatDate(d ?? new Date());
}

export function setPrintDateIso(iso: string) {
  const clean = iso.trim();
  customIso = clean && parseLocalIso(clean) ? clean : '';
  window.dispatchEvent(new Event(EVENT));
}

export function usePrintDate() {
  const [state, setState] = useState(() => ({
    iso: getPrintDateIso(),
    label: getPrintFooterDate(),
    isCustom: isCustomPrintDate(),
  }));
  useEffect(() => {
    const sync = () =>
      setState({
        iso: getPrintDateIso(),
        label: getPrintFooterDate(),
        isCustom: isCustomPrintDate(),
      });
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return {...state, setIso: setPrintDateIso};
}
