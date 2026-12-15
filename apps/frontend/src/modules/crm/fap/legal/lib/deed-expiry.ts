/** Expiry of an amendment deed: the saved date (valid_until, deed date + 5 years) when the deed is stored, otherwise worked out from the deed date. An establishment deed does not expire. */
import {deedValidity} from '@/shared/lib/format';

export function deedExpiry(deed: any): {date: string | null; expired: boolean} {
  if (deed?.type === 'establishment') return {date: null, expired: false};
  const saved = String(deed?.expiryDate || '').slice(0, 10);
  const fallback = deedValidity(deed?.deedDate).expiry;
  const date = saved || (fallback ? `${fallback.getFullYear()}-${String(fallback.getMonth() + 1).padStart(2, '0')}-${String(fallback.getDate()).padStart(2, '0')}` : '');
  if (!date) return {date: null, expired: false};
  const today = new Date();
  const todayText = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return {date, expired: date < todayText};
}
