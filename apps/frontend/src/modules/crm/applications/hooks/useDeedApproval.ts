/** Open the approval of a deed and poll the application while the Stakeholders tab is open. */
import {legalDeedList} from '@/modules/crm/fap/legal/components/DeedViews';
import {api} from '@/shared/lib/api';
import {deedData, deedApprovalStatus} from '@liugong/shared';
import {useEffect, useRef} from 'react';

export function useDeedApproval({
  setApprovalDeedId,
  tab,
  draft,
  setDraft,
  setBusy,
  setError,
  canLegal,
  a,
  onChange,
}: {
  setApprovalDeedId: React.Dispatch<React.SetStateAction<string | null>>;
  tab: number;
  draft: any;
  setDraft: React.Dispatch<any>;
  setBusy: React.Dispatch<React.SetStateAction<boolean>>;
  setError: React.Dispatch<React.SetStateAction<string>>;
  canLegal: boolean;
  a: any;
  onChange: (a: any) => void;
}) {
  async function openDeedApproval(id: string) {
    setError('');
    setBusy(true);
    try {
      if (canLegal) {
        const target = legalDeedList(draft.legal || {}, a).find(d => d.id === id);
        if (!target) throw Error('Deed not found.');
        // The draft is only saved before a submission; approvers have no edit rights and nothing to save
        if (['NOT_STARTED', 'REJECTED'].includes(deedApprovalStatus(target))) {
          const deed = deedData({
            ...target,
            stakeholders: Array.isArray(target.stakeholders) ? target.stakeholders : draft.stakeholders || [],
          });
          // A deed that is already stored and was not changed is not written again (closing the editor alone must not save anything)
          const stored = ((a?.legal?.deeds || []) as any[]).find(d => d.id === id);
          const unchanged =
            !!stored &&
            JSON.stringify(deed) ===
              JSON.stringify(
                deedData({
                  ...stored,
                  stakeholders: Array.isArray(stored.stakeholders) ? stored.stakeholders : a?.stakeholders || [],
                }),
              );
          if (!unchanged) {
            const v = await api(`/applications/${a.id}/deeds/${id}/draft`, 'PUT', {deed});
            onChange(v);
            setDraft(structuredClone(v));
          }
        }
      }
      setApprovalDeedId(id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  // The stakeholders tab follows the approval of the deeds: it only asks while a deed waits for an approval and the page is in view (a full reload of the
  // application is heavy). The latest application is kept in a ref so the timer sees what is on screen now.
  const latest = useRef(a);
  latest.current = a;
  useEffect(() => {
    if (tab !== 1) return;
    const timer = setInterval(() => {
      const waiting = ((latest.current?.legal?.deeds || []) as any[]).some(d => deedApprovalStatus(d) === 'IN_APPROVAL');
      if (!waiting || document.visibilityState !== 'visible') return;
      api('/applications/' + a.id)
        .then(onChange)
        .catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
  }, [tab, a.id]);

  return {openDeedApproval};
}
