/** All state, derived values and handlers of LegalEditor; shared with its sections through LegalEditorContext. */
import {legalDeedList} from '@/modules/crm/fap/legal/components/DeedViews';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {classifyDeeds} from '@/modules/crm/fap/legal/lib/classify-deeds';
import {isDeedReopened} from '@/modules/crm/fap/legal/lib/deed-approver-labels';
import {saveStakeholderScans} from '@/modules/crm/fap/legal/lib/stakeholder-scans';
import {prepareStakeholderRecord, stakeholderEditorValues, stakeholderForSave} from '@/modules/crm/fap/legal/lib/stakeholder-values';
import {isFieldMandatory, useMandatoryRules, useMasterData} from '@/shared/master-data';
import {deedInApproval, legalDeedFields, deedApprovalStatus, DEED_EDIT_AUTHORITY, DEED_SECTION, FORM_SECTION, safeUUID} from '@liugong/shared';
import {useEffect, useRef, useState} from 'react';
import {deedNoLabel} from '@/modules/crm/fap/legal/lib/deed-number';

export type LegalEditorProps = {
  value: any;
  application: any;
  stakeholders: any[];
  onChange: (v: any) => void;
  onStakeholdersChange: (legal: any, rows: any[]) => void;
  disabled: boolean;
  user: any;
  onOpenApproval: (id: string) => void;
  /** Open this deed's editor (or stakeholder list) as soon as it is set, e.g. from the review dialog or header button. */
  editRequest?: {id: string; what: 'deed' | 'stakeholders' | 'add'} | null;
  onEditRequestHandled?: () => void;
  /** Called with the deed id once an editor opened through editRequest has been closed (saved or cancelled). */
  onEditFinished?: (deedId: string) => void;
  notify?: (msg: string, tone?: 'info' | 'error') => void;
  /** The application as stored now, after scanned documents were filed under it (its checklist changed). */
  onDocumentsChanged?: (application: any) => void;
  /** Syncs full saved application state (legal, stakeholders, approval, checklist) back to workspace without resetting FAP form draft. */
  onApplicationUpdated?: (application: any) => void;
};

export function useLegalEditor({
  value,
  application,
  stakeholders,
  onChange,
  onStakeholdersChange,
  disabled,
  user,
  onOpenApproval,
  editRequest,
  onEditRequestHandled,
  onEditFinished,
  notify,
  onDocumentsChanged,
  onApplicationUpdated,
}: LegalEditorProps) {
  const [formError, setFormError] = useState('');
  // why a deed from the FAP form could not be stored (shown on its row, so the row never offers an action that cannot work)
  const [autoSaveError, setAutoSaveError] = useState('');
  const [actionMenu, setActionMenu] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null),
    [deleting, setDeleting] = useState<any>(null),
    [viewRemarkDeed, setViewRemarkDeed] = useState<any>(null);
  useEffect(() => setFormError(''), [editing?.id]);
  // Remark categories come from Master Data (crm_master_legal_remark_categories), active items only. deedScope says
  // which deed type a category belongs to: ESTABLISHMENT, AMENDMENT or ALL.
  const master = useMasterData();
  const mandatoryRules = useMandatoryRules();
  const remarkCategories = (master.remarkCategoryId || [])
    .map((x: any) => ({
      id: x.value,
      name: x.name,
      remarks: '',
      deedScope: x.deedScope || 'ALL',
      active: x.active !== false,
    }));
  const activeRemarkCategories = remarkCategories.filter(x => x.active);
  const establishmentDeedCat = activeRemarkCategories.find(x => x.deedScope === 'ESTABLISHMENT');
  const amendmentRemarkCategories = activeRemarkCategories.filter(x => x.deedScope !== 'ESTABLISHMENT');
  const getDeedCategoryIds = (d: any): string[] => {
    if (Array.isArray(d?.remarkCategoryIds) && d.remarkCategoryIds.length > 0) return d.remarkCategoryIds;
    if (d?.remarkCategoryId) return [d.remarkCategoryId];
    return d?.type === 'establishment' && establishmentDeedCat ? [establishmentDeedCat.id] : [];
  };
  const deeds = legalDeedList(value, application),
    selectedId =
      value.selectedDeedId ||
      deeds.find(x => x.type === (value.selectedDeed || 'establishment'))?.id ||
      deeds[0]?.id,
    parties = editing?.parties || {};
  // A deed and its stakeholders are one record: once the deed is submitted or approved nobody edits either of them, administrators included (the
  // server refuses it too, `frozen`); it opens again only when rejected. New deeds are added while the FAP form can be edited.
  const locked = (d: any) =>
    disabled ||
    (!isDeedReopened(application, d) && (!!d?.frozen || deedInApproval(d) || deedApprovalStatus(d) === 'APPROVED')) ||
    !hasAuthority(user, DEED_EDIT_AUTHORITY);
  const [returnToReview, setReturnToReview] = useState<string | null>(null);
  useEffect(() => {
    if (!editRequest) return;
    if (editRequest.what === 'add') {
      openAdd();
      onEditRequestHandled?.();
      return;
    }
    const target = deeds.find(d => d.id === editRequest.id);
    if (target) {
      setReturnToReview(target.id);
      if (editRequest.what === 'stakeholders') {
        onChange({...value, selectedDeedId: target.id});
        setEditing({...structuredClone(target), stakeholders: rowsFor(target), initialStep: 2});
      } else setEditing({...structuredClone(target), stakeholders: rowsFor(target), initialStep: 1});
    } else onEditFinished?.(editRequest.id);
    onEditRequestHandled?.();
  }, [editRequest]);
  // Every editor opened from the review dialog is closed again: hand the user back to it
  useEffect(() => {
    if (returnToReview && !editing) {
      const id = returnToReview;
      setReturnToReview(null);
      onEditFinished?.(id);
    }
  }, [returnToReview, editing]);
  // The deeds the FAP form generates (establishment / latest amendment) exist only on screen until the legal data is saved. They are stored as soon as they
  // appear, so the database always has the deed that is shown (approval works on the stored deed). Each one is tried once per application.
  const storedAuto = useRef(new Set<string>());
  useEffect(() => {
    // a submitted stage takes no new deed (the server refuses it): nothing is stored then
    if (!application?.id || application.isNew || disabled || application.fapFormLocked || application.fapStageApproved) return;
    const pending = deeds.filter(
      d =>
        String(d.id).startsWith('system-') &&
        String(d.deedNumber || '').trim() &&
        String(d.deedDate || '').trim() &&
        !locked(d) &&
        !storedAuto.current.has(`${application.id}:${String(d.deedNumber).trim().toLowerCase()}`),
    );
    if (!pending.length) return;
    for (const d of pending) storedAuto.current.add(`${application.id}:${String(d.deedNumber).trim().toLowerCase()}`);
    const realized = pending.map(d => ({...d, id: safeUUID(), source: 'Sistem', stakeholders: (Array.isArray(d.stakeholders) ? d.stakeholders : []).map(stakeholderForSave)}));
    api(`/applications/${application.id}/page-legal`, 'PUT', {legal: {...value, deeds: [...(Array.isArray(value.deeds) ? value.deeds : []), ...realized]}})
      .then(res => {
        setAutoSaveError('');
        if (res?.legal) {
          onChange(res.legal);
          onApplicationUpdated?.(res);
        }
      })
      .catch(e => {
        // tried again the next time (the key is taken back), and the user is told
        for (const d of pending) storedAuto.current.delete(`${application.id}:${String(d.deedNumber).trim().toLowerCase()}`);
        setAutoSaveError(e?.message || 'The deed from the FAP form could not be saved.');
        notify?.(e?.message || 'The deed from the FAP form could not be saved. It will be tried again.', 'error');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [application?.id, application?.customer?.establishmentActNo, application?.customer?.establishmentDate, application?.latestDeedNo, application?.latestDeedDate, deeds.length]);
  const editorLocked = locked(editing);
  const rowsFor = (x: any): any[] =>
    Array.isArray(x?.stakeholders) ? x.stakeholders : Array.isArray(stakeholders) ? stakeholders : [];
  const findSavedDeed = (legalData: any, deedId: string, refDeed?: any) => {
    const list = legalData?.deeds;
    if (!Array.isArray(list)) return undefined;
    const refNumber = String(refDeed?.deedNumber || '')
      .trim()
      .toLowerCase();
    return (
      list.find((d: any) => d.id === deedId) ||
      (refNumber
        ? list.find((d: any) => String(d.deedNumber || '').trim().toLowerCase() === refNumber)
        : undefined) ||
      (refDeed?.type ? list.find((d: any) => d.type === refDeed.type) : undefined) ||
      list[0]
    );
  };

  const updateRows = async (deedId: string, rows: any[]) => {
    // The API gets the rows normalised for storage; the screen keeps what the user typed
    const savedRows = rows.map(stakeholderForSave);
    const hydrated = deeds.map(x => ({
      ...x,
      stakeholders: Array.isArray(x.stakeholders) ? x.stakeholders : [],
    }));
    const updated = hydrated.map(x => (x.id === deedId ? {...x, stakeholders: rows} : x));
    const nextLegal = {...value, deeds: updated, selectedDeedId: deedId};
    onStakeholdersChange(nextLegal, rows);
    if (application?.id && !application.isNew) {
      try {
        let res = await api(`/applications/${application.id}/page-legal`, 'PUT', {
          legal: {
            ...nextLegal,
            deeds: updated.map(x => (x.id === deedId ? {...x, stakeholders: savedRows} : x)),
          },
          stakeholders: savedRows,
        });
        if (res && res.legal) {
          if (await saveStakeholderScans(rows, notify)) {
            res = await api(`/applications/${application.id}`);
            onDocumentsChanged?.(res);
          }
          onChange(res.legal);
          onApplicationUpdated?.(res);
          // The server may give a browser-built deed its stored id: find it by id, number or type
          const currentDeed = findSavedDeed(res.legal, deedId, deeds.find(d => d.id === deedId));
          if (currentDeed && Array.isArray(currentDeed.stakeholders)) {
            onStakeholdersChange(res.legal, currentDeed.stakeholders);
          }
          notify?.('Stakeholders updated and saved to database successfully');
        }
      } catch (e: any) {
        console.error('Save legal stakeholders error:', e);
        setFormError(e.message || 'Failed to save stakeholders to database.');
        notify?.(e.message || 'Failed to save the stakeholders. They are not stored yet.');
        throw e;
      }
    }
  };
  const openAdd = () => {
    if (disabled || application.fapStageApproved) return;
    const hasEstablishment = deeds.some(x => x.type === 'establishment');
    const nextType = hasEstablishment ? 'amendment' : 'establishment';
    const sourceDeed = hasEstablishment ? activeAmendmentDeed || primaryEstablishmentDeed || deeds[0] || null : null;
    const rawSourceRows = sourceDeed?.stakeholders || stakeholders || [];
    const copiedStakeholders = hasEstablishment
      ? rawSourceRows.map((r: any) => ({...stakeholderEditorValues(r), id: safeUUID()}))
      : [];
    setFormError('');
    setEditing({
      id: safeUUID(),
      type: nextType,
      isNew: true,
      initialStep: 1,
      copiedFromDeedNumber:
        hasEstablishment && copiedStakeholders.length > 0 ? String(sourceDeed?.deedNumber || '').trim() : '',
      createdAt: new Date().toISOString(),
      remarkCategoryIds: nextType === 'establishment' && establishmentDeedCat ? [establishmentDeedCat.id] : [],
      remarkCategoryId: nextType === 'establishment' && establishmentDeedCat ? establishmentDeedCat.id : '',
      stakeholders: [],
    });
  };
  const validateDeedStep1 = (deed: any = editing): boolean => {
    if (!deed || editorLocked || disabled) return false;
    const cleanNum = String(deed.deedNumber || '')
      .trim()
      .toLowerCase();
    const isDuplicate = Boolean(
      cleanNum &&
        deeds.some(
          (d: any) =>
            d.id !== deed.id &&
            String(d.deedNumber || '')
              .trim()
              .toLowerCase() === cleanNum,
        ),
    );
    if (isDuplicate) {
      setFormError('This deed number has already been entered in this application.');
      return false;
    }
    const deedRequired = (key: string) => isFieldMandatory(mandatoryRules, FORM_SECTION.DEEDS, key);
    if (deedRequired('type') && !deed.type) {
      setFormError('Deed type is mandatory and must be selected.');
      return false;
    }
    for (const f of legalDeedFields) {
      const v = deed[f.key];
      if (deedRequired(f.key) &&(v === undefined || v === null || String(v).trim() === '')) {
        setFormError(`${f.label} is mandatory and must be filled.`);
        return false;
      }
    }
    const estDeed = deeds.find((x: any) => x.type === 'establishment' && x.id !== deed.id);
    const estDate =
      estDeed?.deedDate || value.establishmentDate || application.customer?.establishmentDate;
    if (
      deed.type === 'amendment' &&
      deed.deedDate &&
      estDate &&
      String(deed.deedDate).slice(0, 10) < String(estDate).slice(0, 10)
    ) {
      setFormError(
        `Amendment deed date (${String(deed.deedDate).slice(0, 10)}) cannot be before the establishment deed date (${String(estDate).slice(0, 10)}).`,
      );
      return false;
    }
    if (deedRequired('remarkCategoryIds') && getDeedCategoryIds(deed).length === 0) {
      setFormError('What does this deed cover? Choose at least one category.');
      return false;
    }
    if (
      deedRequired('remarks') &&
      !String(deed.remarks || '')
        .replace(/<[^>]*>/g, '')
        .trim()
    ) {
      setFormError('Notes / Deed Remarks is mandatory and must be filled.');
      return false;
    }
    setFormError('');
    return true;
  };

  /**
   * Persists the edited deed draft (along with its stakeholders and pending ID scans).
   * Shared by both Save Deed (which requires 100% total shares and closes the drawer)
   * and Save Stakeholder (which saves incrementally and keeps the drawer open on step 2).
   */
  const persistEditingDeed = async (
    deedDraft: any,
    options?: {requireFullShares?: boolean; closeEditor?: boolean; successMessage?: string},
  ): Promise<{ok: boolean; savedDeedId?: string; savedDeed?: any}> => {
    const {requireFullShares = true, closeEditor = true, successMessage} = options || {};
    if (!deedDraft || editorLocked || disabled) return {ok: false};
    if (!validateDeedStep1(deedDraft)) return {ok: false};

    const rawPeople = Array.isArray(deedDraft.stakeholders) ? deedDraft.stakeholders : [];
    if (requireFullShares) {
      const totalShare =
        Math.round(
          rawPeople.reduce((s: number, r: any) => s + (parseFloat(String(r.sharePercentage || 0)) || 0), 0) * 100,
        ) / 100;
      if (rawPeople.length === 0 || Math.abs(totalShare - 100) >= 0.01) {
        setFormError('Total share ownership across people on this deed must equal 100%.');
        return {ok: false};
      }
    }

    setFormError('');
    const deedId =
      !deedDraft.id || String(deedDraft.id).startsWith('system-') ? safeUUID() : deedDraft.id;
    const catsToSave = getDeedCategoryIds(deedDraft);
    const cleanRemarks = (deedDraft.remarks || '')
      .replace(/<\/ol>\s*<ol[^>]*>/gi, '')
      .replace(/<\/ul>\s*<ul[^>]*>/gi, '');
    const preparedPeople = rawPeople.map((r: any) => prepareStakeholderRecord(r, {defaultId: safeUUID()}));
    const currentStakeholders = preparedPeople.map(stakeholderForSave);
    const saved: any = {
      ...deedDraft,
      id: deedId,
      documentId: deedDraft.documentId ?? deedDraft.approval?.documentId ?? null,
      remarks: cleanRemarks,
      remarkCategoryIds: catsToSave,
      remarkCategoryId: catsToSave[0] || '',
      stakeholders: currentStakeholders,
    };
    delete saved.isNew;
    delete saved.initialStep;
    delete saved.fixAndSend;
    delete saved.copiedFromDeedNumber;

    const matchesDraft = (x: any) => x.id === deedDraft.id || x.id === deedId;
    const updatedDeeds = deeds.some(matchesDraft)
      ? deeds.map(x => (matchesDraft(x) ? saved : x))
      : [...deeds, saved];
    const nextLegal = {...value, deeds: updatedDeeds, selectedDeedId: deedId};
    let resolvedDeed: any = saved;

    if (application?.id && !application.isNew) {
      try {
        let res = await api(`/applications/${application.id}/page-legal`, 'PUT', {legal: nextLegal});
        if (res && res.legal) {
          if (await saveStakeholderScans(preparedPeople, notify)) {
            res = await api(`/applications/${application.id}`);
            onDocumentsChanged?.(res);
          }
          const currentDeed = findSavedDeed(res.legal, deedId, deedDraft);
          resolvedDeed = currentDeed || saved;
          if (currentDeed && Array.isArray(currentDeed.stakeholders)) {
            onStakeholdersChange(res.legal, currentDeed.stakeholders);
          } else {
            onChange(res.legal);
          }
          onApplicationUpdated?.(res);
          if (!closeEditor) {
            setEditing(
              currentDeed
                ? {
                    ...structuredClone(currentDeed),
                    initialStep: deedDraft.initialStep,
                    fixAndSend: deedDraft.fixAndSend,
                    copiedFromDeedNumber: deedDraft.copiedFromDeedNumber,
                    stakeholders: Array.isArray(currentDeed.stakeholders)
                      ? currentDeed.stakeholders.map(stakeholderEditorValues)
                      : preparedPeople,
                  }
                : {
                    ...saved,
                    initialStep: deedDraft.initialStep,
                    fixAndSend: deedDraft.fixAndSend,
                    copiedFromDeedNumber: deedDraft.copiedFromDeedNumber,
                    stakeholders: preparedPeople,
                  },
            );
          }
          if (successMessage) notify?.(successMessage);
        }
      } catch (e: any) {
        console.error('Save legal deed error:', e);
        const msg = e.message || 'Failed to save deed to database.';
        setFormError(msg);
        if (!closeEditor) notify?.(msg);
        return {ok: false};
      }
    } else {
      onStakeholdersChange(nextLegal, currentStakeholders);
      if (!closeEditor) {
        setEditing({
          ...saved,
          initialStep: deedDraft.initialStep,
          fixAndSend: deedDraft.fixAndSend,
          copiedFromDeedNumber: deedDraft.copiedFromDeedNumber,
          stakeholders: preparedPeople,
        });
      }
      if (successMessage) notify?.(successMessage);
    }

    if (closeEditor) setEditing(null);
    return {ok: true, savedDeedId: resolvedDeed?.id || deedId, savedDeed: resolvedDeed};
  };

  const saveDeed = async () => {
    const labelName =
      editing?.type === 'amendment'
        ? `Amendment deed${editing?.deedNumber ? ` ${deedNoLabel(editing.deedNumber)}` : ''}`
        : `Establishment deed${editing?.deedNumber ? ` ${deedNoLabel(editing.deedNumber)}` : ''}`;
    const res = await persistEditingDeed(editing, {
      requireFullShares: true,
      closeEditor: true,
      successMessage: `${labelName} saved to Drafts.`,
    });
    return res.ok;
  };

  const saveAndSendDeed = async (): Promise<boolean> => {
    if (!editing || !application?.id) return false;
    const saved = await persistEditingDeed(editing, {requireFullShares: true, closeEditor: false});
    if (!saved.ok || !saved.savedDeedId) return false;
    const masterApproves = ((application?.approvalPlaces || []) as any[]).some(
      p => p.scope === 'SECTION' && p.sectionCode === DEED_SECTION,
    );
    try {
      const updated = masterApproves
        ? await api(
            `/applications/${application.id}/sections/${encodeURIComponent(DEED_SECTION)}/rows/${encodeURIComponent(saved.savedDeedId)}/submit-approval`,
            'POST',
            {},
          )
        : await api(
            `/applications/${application.id}/deeds/${encodeURIComponent(saved.savedDeedId)}/approval`,
            'POST',
            {action: 'SUBMIT', revision: saved.savedDeed?.approval?.revision || 1},
          );
      if (updated?.legal) {
        const refreshedDeed = findSavedDeed(updated.legal, saved.savedDeedId, saved.savedDeed);
        if (refreshedDeed && Array.isArray(refreshedDeed.stakeholders)) {
          onStakeholdersChange(updated.legal, refreshedDeed.stakeholders);
        } else {
          onChange(updated.legal);
        }
      }
      onApplicationUpdated?.(updated);
      setEditing(null);
      const labelName =
        editing?.type === 'amendment'
          ? `Amendment deed${editing?.deedNumber ? ` ${deedNoLabel(editing.deedNumber)}` : ''}`
          : `Establishment deed${editing?.deedNumber ? ` ${deedNoLabel(editing.deedNumber)}` : ''}`;
      notify?.(masterApproves ? `${labelName} saved and sent for review.` : `${labelName} saved and submitted.`);
      return true;
    } catch (e: any) {
      setFormError(e?.message || 'Deed saved, but could not be sent for review.');
      return false;
    }
  };

  const saveEditingStakeholder = async (personIndex: number, nextPerson: any): Promise<boolean> => {
    if (!editing || editorLocked || disabled) return false;
    const rawPeople = Array.isArray(editing.stakeholders) ? editing.stakeholders : [];
    const nextPeople = rawPeople.map((r: any, i: number) => (i === personIndex ? nextPerson : r));
    const res = await persistEditingDeed(
      {...editing, stakeholders: nextPeople},
      {
        requireFullShares: false,
        closeEditor: false,
        successMessage: 'Stakeholder saved to database successfully.',
      },
    );
    return res.ok;
  };
  const removeDeed = () => {
    if (!deleting || locked(deleting) || isDeedReopened(application, deleting)) return;
    if (application?.id && deleting.deedNumber) {
      storedAuto.current.add(`${application.id}:${String(deleting.deedNumber).trim().toLowerCase()}`);
    }
    const deletedLabel =
      deleting.type === 'amendment'
        ? `Amendment deed${deleting.deedNumber ? ` ${deedNoLabel(deleting.deedNumber)}` : ''}`
        : `Establishment deed${deleting.deedNumber ? ` ${deedNoLabel(deleting.deedNumber)}` : ''}`;
    const appKey = application?.id || 'app';
    const systemAlias = deleting.type === 'establishment' ? `system-establishment-${appKey}` : `system-amendment-${appKey}`;
    const nextHiddenIds = [...new Set([...(value.hiddenDeedIds || []), deleting.id, systemAlias])];
    const remaining = deeds.filter(x => x.id !== deleting.id),
      nextId = remaining[0]?.id,
      legal = {
        ...value,
        deeds: remaining,
        hiddenDeedIds: nextHiddenIds,
        selectedDeedId: nextId,
      };
    const nextRows = nextId ? rowsFor(remaining[0]) : [];
    const before = {value, rows: stakeholders, wasSelected: deleting.id === selectedId};
    if (deleting.id === selectedId) onStakeholdersChange(legal, nextRows);
    else onChange(legal);
    if (application?.id && !application.isNew) {
      api(`/applications/${application.id}/page-legal`, 'PUT', {legal, stakeholders: nextRows})
        .then(res => {
          if (res?.legal) {
            onChange({...res.legal, hiddenDeedIds: nextHiddenIds});
            onApplicationUpdated?.(res);
            notify?.(`${deletedLabel} deleted.`);
          }
        })
        .catch(e => {
          // the server refused the delete: the deed comes back on screen, and the user is told why
          if (before.wasSelected) onStakeholdersChange(before.value, before.rows);
          else onChange(before.value);
          notify?.(e?.message || 'The deed could not be deleted.');
        });
    }
    setDeleting(null);
  };
  const editingCategoryIds = editing ? getDeedCategoryIds(editing) : [];
  const cleanEditingDeedNumber = String(editing?.deedNumber || '')
    .trim()
    .toLowerCase();
  const isDuplicateDeedNumber = Boolean(
    cleanEditingDeedNumber &&
    deeds.some(
      (d: any) =>
        d.id !== editing?.id &&
        String(d.deedNumber || '')
          .trim()
          .toLowerCase() === cleanEditingDeedNumber,
    ),
  );
  // Required deed fields are checked on save against the mandatory rules
  const complete = Boolean(editing && !isDuplicateDeedNumber);
  const isTypeMandatory = isFieldMandatory(mandatoryRules, FORM_SECTION.DEEDS, 'type');
  const isRemarksMandatory = isFieldMandatory(mandatoryRules, FORM_SECTION.DEEDS, 'remarks');

  // Classify deeds into Drafts, Waiting for review, Active deeds, and History
  const {
    establishmentDeeds,
    amendmentDeeds,
    matchedEst,
    primaryEstablishmentDeed,
    sortedAmendments,
    latestAmendmentDeed,
    activeAmendmentDeed,
    draftDeeds,
    waitingDeeds,
    activeDeeds,
    activeIdSet,
    historicalDeeds,
    replacedByMap,
  } = classifyDeeds(deeds, application);

  return {
    value,
    application,
    stakeholders,
    onChange,
    onStakeholdersChange,
    disabled,
    user,
    onOpenApproval,
    formError,
    setFormError,
    actionMenu,
    setActionMenu,
    editing,
    setEditing,
    deleting,
    setDeleting,
    viewRemarkDeed,
    setViewRemarkDeed,
    establishmentDeedCat,
    isTypeMandatory,
    isRemarksMandatory,
    master,
    remarkCategories,
    amendmentRemarkCategories,
    getDeedCategoryIds,
    deeds,
    selectedId,
    parties,
    locked,
    editorLocked,
    rowsFor,
    updateRows,
    safeUUID,
    openAdd,
    validateDeedStep1,
    saveDeed,
    saveAndSendDeed,
    saveEditingStakeholder,
    onDocumentsChanged,
    onApplicationUpdated,
    notify,
    removeDeed,
    editingCategoryIds,
    cleanEditingDeedNumber,
    isDuplicateDeedNumber,
    complete,
    establishmentDeeds,
    amendmentDeeds,
    matchedEst,
    primaryEstablishmentDeed,
    sortedAmendments,
    latestAmendmentDeed,
    activeAmendmentDeed,
    draftDeeds,
    waitingDeeds,
    activeDeeds,
    activeIdSet,
    historicalDeeds,
    replacedByMap,
    autoSaveError,
  };
}
