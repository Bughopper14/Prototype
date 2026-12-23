/** Printing the official FAP sheet: the Ctrl+P hotkey and the print button (which saves first). */
import {useCallback, useEffect} from 'react';
import {ACTIVITY_EVENT} from '@/modules/crm/activity/lib/activity-store';
import {printFapDocument} from '@/modules/crm/fap/lib/print';
import {api} from '@/shared/lib/api';
import {getPrintDateIso, isCustomPrintDate} from '@/shared/lib/print-date';

/** Who printed the FAP form and when, for the Activity tab. The print goes on when it cannot be recorded. */
function logFapPrint(applicationId?: string) {
  if (!applicationId || applicationId === 'new') return;
  api(`/applications/${applicationId}/fap-print`, 'POST', isCustomPrintDate() ? {footerDate: getPrintDateIso()} : {})
    .then(() => window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT)))
    .catch(e => console.error('The FAP print could not be recorded:', e));
}

export function usePrintFap({
  a,
  draft,
  tab,
  setError,
  setBusy,
  save,
}: {
  a: any;
  draft: any;
  tab: number;
  setError: (s: string) => void;
  setBusy: (v: boolean) => void;
  save: () => Promise<unknown>;
}) {
  const handlePrintFap = useCallback(async () => {
    if (draft.isNew) {
      setError('Please save the new application before printing the FAP document.');
      return;
    }
    const inlineErrors = Array.from(
      document.querySelectorAll<HTMLElement>(
        '.fap-detail-form-col .input-validation-error[role="alert"], .business-sections .input-validation-error[role="alert"]',
      ),
    ).filter(el => el.offsetParent !== null && (el.textContent || '').trim() !== '');
    if (inlineErrors.length > 0) {
      const firstErr = inlineErrors[0];
      const msg = (firstErr.textContent || '').trim();
      setError(`Cannot print while the form has validation errors: ${msg}`);
      firstErr.scrollIntoView({behavior: 'smooth', block: 'center'});
      return;
    }
    const missingRequired = Array.from(
      document.querySelectorAll<HTMLElement>('.fap-detail-form-col .field, .business-sections .field'),
    ).filter(wrapper => {
      if (!wrapper.querySelector('.required-star')) return false;
      const input = wrapper.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea');
      if (!input || input.disabled) return false;
      return !String(input.value || '').trim();
    });
    if (missingRequired.length > 0) {
      const ok = window.confirm(
        `${missingRequired.length} required field(s) are still empty. Continue printing the FAP form anyway?`,
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      const saved = await save();
      if (saved === false) return;
      // before the dialog: print() waits until it is closed
      logFapPrint(a.id);
      printFapDocument(a.fapNumber || draft.fapNumber);
    } catch (err: any) {
      console.error('Auto-save before print error:', err);
      setError('Failed to save data to database before printing: ' + (err.message || ''));
    } finally {
      setBusy(false);
    }
  }, [a?.id, a?.fapNumber, draft?.isNew, draft?.fapNumber, save, setBusy, setError]);

  // Ctrl+P / Cmd+P on the FAP form saves & validates first via handlePrintFap(); on documents tab it prints the sheet
  useEffect(() => {
    const handlePrintHotkey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && (tab === 0 || tab === 6)) {
        e.preventDefault();
        if (tab === 0) {
          void handlePrintFap();
        } else {
          printFapDocument(a?.fapNumber || draft?.fapNumber, 'system');
        }
      }
    };
    window.addEventListener('keydown', handlePrintHotkey);
    return () => window.removeEventListener('keydown', handlePrintHotkey);
  }, [tab, handlePrintFap, a?.fapNumber, draft?.fapNumber]);

  return {handlePrintFap};
}
