/** The sign-off list (propose / review / approve by): editing it and highlighting it in the document. */
import {useMemo} from 'react';
import {useMasterData} from '@/shared/master-data';
import {roleFieldKey, roleKey, roleLabel} from '@/features/pre-analysis/lib/signatory-roles';
import type {SignatoryItem, PreAnalysisData} from '@/features/pre-analysis/lib/types';
import type {PreAnalysisViewState} from '@/features/pre-analysis/hooks/usePreAnalysisView';
import type {PreviewSyncState} from '@/features/pre-analysis/hooks/usePreviewSync';
import type {PreAnalysisDataState} from '@/features/pre-analysis/hooks/usePreAnalysisData';

export function useSignatories(
  {setOpenSections}: PreAnalysisViewState,
  {highlightElement, scrollToPreviewElement}: PreviewSyncState,
  {data, setData}: PreAnalysisDataState,
) {
  const highlightAllSignatureDates = () => {
    setOpenSections(prev => ({...prev, sec7: true}));
    const dateInput = document.querySelector('input[name="signatureDate"]') as HTMLElement;
    if (dateInput) {
      highlightElement(dateInput);
    }

    currentSignatories.forEach((_, idx) => {
      const cellId =
        idx === 0
          ? 'preana-preview-cell-proposedBy'
          : idx === 1
            ? 'preana-preview-cell-reviewedBy'
            : idx === 2
              ? 'preana-preview-cell-approvedBy'
              : `preana-preview-cell-signatory-${idx}`;
      const el = document.getElementById(cellId);
      if (el) highlightElement(el);
      const dateEl = document.getElementById(`preana-preview-sig-date-${idx}`);
      if (dateEl) highlightElement(dateEl);
    });

    const firstCell =
      document.getElementById('preana-preview-cell-proposedBy') ||
      document.getElementById('preana-preview-cell-signatory-0') ||
      document.getElementById('preana-preview-sec-7');
    if (firstCell) {
      firstCell.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    }
  };

  const triggerSignatorySync = (idx: number) => {
    setOpenSections(prev => ({...prev, sec7: true}));

    // Highlight left side (form input card)
    const cardEl =
      document.getElementById(`preana-form-signatory-${idx}`) ||
      (document.querySelector(`[data-field="signatory-${idx}"]`) as HTMLElement);
    if (cardEl) {
      cardEl.scrollIntoView({behavior: 'smooth', block: 'center'});
      highlightElement(cardEl);
      const nameInput = cardEl.querySelector('input[type="text"]') as HTMLElement;
      if (nameInput) {
        highlightElement(nameInput);
      }
    }

    // Highlight right side (Digital Twin preview columns)
    const headEl = document.getElementById(`preana-preview-cell-sign-head-${idx}`);
    const signEl = document.getElementById(`preana-preview-cell-sign-${idx}`);
    const cellId =
      idx === 0
        ? 'preana-preview-cell-proposedBy'
        : idx === 1
          ? 'preana-preview-cell-reviewedBy'
          : idx === 2
            ? 'preana-preview-cell-approvedBy'
            : `preana-preview-cell-signatory-${idx}`;
    const infoEl =
      document.getElementById(cellId) || document.getElementById(`preana-preview-cell-signatory-${idx}`);

    if (headEl) highlightElement(headEl);
    if (signEl) highlightElement(signEl);
    if (infoEl) {
      highlightElement(infoEl);
      infoEl.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    } else if (signEl) {
      signEl.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    }
  };

  // the roles come from Master Data (Signatory Roles)
  const masterRoles = (useMasterData().preanSignatoryRoles || []).filter(x => x.active);

  const currentSignatories = useMemo<SignatoryItem[]>(() => {
    if (data.signatories && Array.isArray(data.signatories) && data.signatories.length > 0) {
      return data.signatories;
    }
    // a form without signatories starts with the first three active roles of Master Data
    return masterRoles.slice(0, 3).map((role, i) => {
      const typed = String((data as unknown as Record<string, unknown>)[roleFieldKey(role.value)] || '').split('\n');
      return {id: `sig-${i + 1}`, role: roleLabel(role), name: typed[0] || '', position: typed.slice(1).join('\n'), date: ''};
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.signatories, data.proposedBy, data.reviewedBy, data.approvedBy, masterRoles.length]);

  const updateSignatories = (newList: SignatoryItem[]) => {
    const patch: Partial<PreAnalysisData> = {
      signatories: newList,
    };
    // the field of each master role (proposedBy, reviewedBy, approvedBy: the ones a workflow can require) holds the people who sign in that role
    for (const role of masterRoles) {
      const signers = newList.filter(sig => roleKey(sig.role) === roleKey(role.name));
      (patch as Record<string, unknown>)[roleFieldKey(role.value)] = signers.map(sig => `${sig.name}\n${sig.position}`.trim()).join('\n');
    }

    setData(prev => ({
      ...prev,
      ...patch,
    }));
  };

  const handleUpdateSignatory = (idx: number, patch: Partial<SignatoryItem>) => {
    const updated = currentSignatories.map((sig, i) => (i === idx ? {...sig, ...patch} : sig));
    updateSignatories(updated);
  };

  const handleAddSignatory = () => {
    // the next role nobody signs in yet, else the first one
    const used = new Set(currentSignatories.map(sig => roleKey(sig.role)));
    const next = masterRoles.find(role => !used.has(roleKey(role.name))) ?? masterRoles[0];
    const defaultRole = next ? roleLabel(next) : '';
    const newSig: SignatoryItem = {
      id: 'sig-' + Date.now(),
      role: defaultRole,
      name: '',
      position: '',
      date: '',
    };
    const updated = [...currentSignatories, newSig];
    updateSignatories(updated);
    setTimeout(() => {
      const newIdx = updated.length - 1;
      const el =
        document.getElementById(`preana-form-signatory-${newIdx}`) ||
        document.querySelector(`[data-field="signatory-${newIdx}"]`);
      if (el) {
        el.scrollIntoView({behavior: 'smooth', block: 'center'});
        highlightElement(el as HTMLElement);
      }
      scrollToPreviewElement(`preana-preview-cell-signatory-${newIdx}`);
    }, 100);
  };

  const handleRemoveSignatory = (idx: number) => {
    if (currentSignatories.length <= 1) return;
    const updated = currentSignatories.filter((_, i) => i !== idx);
    updateSignatories(updated);
  };

  return {
    currentSignatories,
    handleAddSignatory,
    highlightAllSignatureDates,
    triggerSignatorySync,
    handleUpdateSignatory,
    handleRemoveSignatory,
  };
}

export type SignatoriesState = ReturnType<typeof useSignatories>;
