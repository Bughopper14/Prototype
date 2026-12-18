/** All state, derived values and handlers of LegalEditor; shared with its sections through LegalEditorContext. */
import {ACTIVITY_EVENT} from '@/modules/crm/activity/lib/activity-store';
import {legalDeedList} from '@/modules/crm/fap/legal/components/DeedViews';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {classifyDeeds} from '@/modules/crm/fap/legal/lib/classify-deeds';
import {isDeedReopened} from '@/modules/crm/fap/legal/lib/deed-approver-labels';
import {saveStakeholderScans} from '@/modules/crm/fap/legal/lib/stakeholder-scans';
import {prepareStakeholderRecord, stakeholderEditorValues, stakeholderForSave} from '@/modules/crm/fap/legal/lib/stakeholder-values';
import {findStakeholderRuleErrors, inlineStakeholderKey, type InlineStakeholderFieldKey} from '@/modules/crm/fap/legal/lib/stakeholder-validation';
import {parseBusinessRuleErrors} from '@/shared/lib/scroll-to-error';
import {isFieldMandatory, refreshAttachedRules, rulesOf, setSaveRuleErrors, useAttachedRules, useMandatoryRules, useMasterData, useMinRows, useRowsRules, useTotalLimits} from '@/shared/master-data';
import {SHARE_FIELD, ruleMessage, deedInApproval, legalDeedFields, deedApprovalStatus, DEED_EDIT_AUTHORITY, DEED_FILE_FIELD, DEED_SECTION, FORM_SECTION, fieldCodeOf, fieldInputError, fieldKeyOfCode, fieldRuleError, safeUUID} from '@liugong/shared';
import {otherDeedValues} from '@/modules/crm/fap/legal/lib/other-deed-values';
import {useEffect, useRef, useState} from 'react';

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

/** A stakeholder row nothing was typed in: no name, no ID number, no share. */
const isEmptyPerson = (r: any) =>
  ![r?.firstName, r?.middleName, r?.lastName, r?.name, r?.idNumber, r?.idNumberSecondary].some(v => String(v ?? '').trim()) &&
  !(parseFloat(String(r?.sharePercentage || 0)) > 0);

/** The message of a "different in every row" rule (UNIQUE), the same text the server sends. */
export const DUPLICATE_DEED_NUMBER = ruleMessage({operatorCode: 'UNIQUE'} as any);

export type Step1FieldError = {
  key: string;
  code: string;
  message: string;
  value: unknown;
  seq: number;
};

export type Step2FieldError = {
  personIndex: number;
  personId: string;
  key: string;
  inlineKey: InlineStakeholderFieldKey | null;
  code: string;
  message: string;
  value: unknown;
  seq: number;
};

function step1FieldValue(deed: any, key: string, getDeedCategoryIds: (d: any) => string[]): unknown {
  if (key === 'type') return deed?.type || '';
  if (key === 'remarkCategoryIds') return getDeedCategoryIds(deed).join(',');
  if (key === 'remarks') return deed?.remarks || '';
  if (key === DEED_FILE_FIELD.key) return deed?.documentId || deed?.approval?.documentId || '';
  return deed?.[key] ?? '';
}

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
  const [step1FieldError, setStep1FieldError] = useState<Step1FieldError | null>(null);
  const [step1FieldErrors, setStep1FieldErrors] = useState<Record<string, Step1FieldError>>({});
  const [step2FieldError, setStep2FieldError] = useState<Step2FieldError | null>(null);
  // why a deed from the FAP form could not be stored (shown on its row, so the row never offers an action that cannot work)
  const [autoSaveError, setAutoSaveError] = useState('');
  const [actionMenu, setActionMenu] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null),
    [deleting, setDeleting] = useState<any>(null),
    [viewRemarkDeed, setViewRemarkDeed] = useState<any>(null);
  const isEditingOpen = Boolean(editing);
  useEffect(() => {
    setFormError('');
    setStep1FieldError(null);
    setStep1FieldErrors({});
    setStep2FieldError(null);
    setSaveRuleErrors({});
  }, [editing?.id, isEditingOpen]);
  // Remark categories come from Master Data (crm_master_legal_remark_categories), active items only. deedScope says
  // which deed type a category belongs to: ESTABLISHMENT, AMENDMENT or ALL.
  const master = useMasterData();
  const attachedRules = useAttachedRules();
  const mandatoryRules = useMandatoryRules();
  const {unique: uniqueDeedNumbers} = useRowsRules(fieldCodeOf(FORM_SECTION.FAP_DEEDS, 'deedNumber'));
  const sameDeedNumber = (deed: any): boolean => {
    const no = String(deed?.deedNumber || '').trim().toLowerCase();
    return Boolean(uniqueDeedNumbers && no && deeds.some((d: any) => d.id !== deed?.id && String(d.deedNumber || '').trim().toLowerCase() === no));
  };
  const {exact: shareTotal} = useTotalLimits(SHARE_FIELD);
  const minStakeholders = useMinRows(FORM_SECTION.FAP_STAKEHOLDERS);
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
  const step1ErrorSignature = Object.entries(step1FieldErrors)
    .map(([key, err]) => `${key}:${String(step1FieldValue(editing, key, getDeedCategoryIds) ?? '') === String(err.value ?? '')}`)
    .join('|');
  const step1ErrorEntries = Object.values(step1FieldErrors);
  useEffect(() => {
    if (step1ErrorEntries.length === 0) return;
    const changed = step1ErrorEntries
      .filter(err => !Object.is(step1FieldValue(editing, err.key, getDeedCategoryIds), err.value))
      .map(err => err.key);
    if (changed.length === 0) return;
    setStep1FieldErrors(prev => {
      const next = {...prev};
      for (const k of changed) delete next[k];
      return next;
    });
    if (step1FieldError && changed.includes(step1FieldError.key)) {
      setStep1FieldError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step1ErrorSignature, step1FieldError]);

  const step2TargetRow = step2FieldError ? (Array.isArray(editing?.stakeholders) ? editing.stakeholders[step2FieldError.personIndex] : undefined) : undefined;
  const step2TargetVal = step2FieldError ? step2TargetRow?.[step2FieldError.key] : undefined;
  useEffect(() => {
    if (!step2FieldError) return;
    if (!step2TargetRow || !Object.is(step2TargetVal, step2FieldError.value)) {
      setStep2FieldError(null);
    }
  }, [step2FieldError, step2TargetRow, step2TargetVal]);

  const applyStep1FieldErrors = (
    deed: any,
    entries: Array<{key: string; code: string; message: string; isRule?: boolean}>,
  ) => {
    setFormError('');
    if (entries.length === 0) {
      setStep1FieldError(null);
      setStep1FieldErrors({});
      return;
    }
    const nextMap: Record<string, Step1FieldError> = {};
    const nextSaveRules: Record<string, string> = {};
    entries.forEach((entry, idx) => {
      if (!(entry.key in nextMap)) {
        nextMap[entry.key] = {
          key: entry.key,
          code: entry.code,
          message: entry.message,
          value: step1FieldValue(deed, entry.key, getDeedCategoryIds),
          seq: idx + 1,
        };
      }
      if (entry.isRule) {
        nextSaveRules[entry.code] = entry.message;
      }
    });
    if (Object.keys(nextSaveRules).length > 0) {
      setSaveRuleErrors(nextSaveRules);
    }
    setStep1FieldErrors(nextMap);
    const first = nextMap[entries[0].key];
    setStep1FieldError(prev => ({
      ...first,
      seq: (prev?.seq || 0) + 1,
    }));
  };

  const handlePersistError = (msg: string, deedDraft: any) => {
    const parsedRules = parseBusinessRuleErrors(msg, attachedRules);
    void refreshAttachedRules();
    if (parsedRules.length > 0) {
      setSaveRuleErrors(Object.fromEntries(parsedRules.map(m => [m.code, m.message])));
      const deedRules = parsedRules.filter(m => m.sectionCode === FORM_SECTION.FAP_DEEDS);
      if (deedRules.length > 0) {
        applyStep1FieldErrors(
          deedDraft,
          deedRules.map(r => ({
            key: fieldKeyOfCode(r.code),
            code: r.code,
            message: r.message,
            isRule: true,
          })),
        );
        return;
      }
      const stakeholderRules = parsedRules.filter(m => m.sectionCode === FORM_SECTION.FAP_STAKEHOLDERS);
      if (stakeholderRules.length > 0) {
        const firstRule = stakeholderRules[0];
        const key = fieldKeyOfCode(firstRule.code);
        const rows = Array.isArray(deedDraft?.stakeholders) ? deedDraft.stakeholders : [];
        const matchedIdx = rows.findIndex((r: any) =>
          findStakeholderRuleErrors({person: r, deedType: deedDraft?.type, attachedRules}).some(v => v.code === firstRule.code),
        );
        // the browser finds nothing wrong: the person the server names ("Budi (deed 19)")
        const namedIdx = rows.findIndex((r: any) => (r.firstName || r.name) && firstRule.item.startsWith(`${r.firstName || r.name} (`));
        const personIndex = Math.max(matchedIdx >= 0 ? matchedIdx : namedIdx, 0);
        const targetRow = rows[personIndex];
        if (targetRow) {
          setFormError('');
          setStep2FieldError(prev => ({
            personIndex,
            personId: String(targetRow.id || personIndex),
            key,
            inlineKey: inlineStakeholderKey(key),
            code: firstRule.code,
            message: firstRule.message,
            value: targetRow[key],
            seq: (prev?.seq || 0) + 1,
          }));
          return;
        }
      }
    }
    setFormError(msg);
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
    setFormError('');
    setEditing({
      id: safeUUID(),
      type: nextType,
      isNew: true,
      initialStep: 1,
      createdAt: new Date().toISOString(),
      remarkCategoryIds: nextType === 'establishment' && establishmentDeedCat ? [establishmentDeedCat.id] : [],
      remarkCategoryId: nextType === 'establishment' && establishmentDeedCat ? establishmentDeedCat.id : '',
      stakeholders: [],
    });
  };
  const validateDeedStep1 = (deed: any = editing, checkMandatory = false): boolean => {
    if (!deed || editorLocked || disabled) return false;
    const deedRequired = (key: string) =>
      checkMandatory && isFieldMandatory(mandatoryRules, fieldCodeOf(FORM_SECTION.FAP_DEEDS, key));
    // the deeds a rule can compare with (Master Data > Business Rules), this deed with the values as typed
    const otherValues = otherDeedValues([deed, ...deeds.filter((x: any) => x.id !== deed.id)]);
    const valueOfDeedCompare = (codeOrKey: string) =>
      codeOrKey.includes('@') ? otherValues[codeOrKey] : deed?.[fieldKeyOfCode(codeOrKey)];

    const foundErrors: Array<{key: string; code: string; message: string; isRule?: boolean}> = [];

    const typeCode = fieldCodeOf(FORM_SECTION.FAP_DEEDS, 'type');
    if (deedRequired('type') && !deed.type) {
      foundErrors.push({key: 'type', code: typeCode, message: 'Deed type is mandatory and must be selected.'});
    } else if (deed.type) {
      const typeRuleErr = fieldRuleError(typeCode, rulesOf(attachedRules, typeCode), deed.type, valueOfDeedCompare);
      if (typeRuleErr) {
        foundErrors.push({key: 'type', code: typeCode, message: typeRuleErr, isRule: true});
      }
    }

    for (const f of legalDeedFields) {
      const code = fieldCodeOf(FORM_SECTION.FAP_DEEDS, f.key);
      const v = deed[f.key];
      // a deed number may repeat unless a "different in every row" rule (UNIQUE) is on Deed Number (Master Data > Business Rules)
      if (f.key === 'deedNumber' && sameDeedNumber(deed)) {
        foundErrors.push({key: 'deedNumber', code, message: DUPLICATE_DEED_NUMBER, isRule: true});
        continue;
      }
      const isEmpty = v === undefined || v === null || String(v).trim() === '';
      if (deedRequired(f.key) && isEmpty) {
        foundErrors.push({key: f.key, code, message: `${f.label} is mandatory and must be filled.`});
        continue;
      }
      if (isEmpty) continue;
      const inputErr = fieldInputError(f.key, v);
      if (inputErr) {
        foundErrors.push({key: f.key, code, message: inputErr});
        continue;
      }
      const ruleErr = fieldRuleError(code, rulesOf(attachedRules, code), v, valueOfDeedCompare);
      if (ruleErr) {
        foundErrors.push({key: f.key, code, message: ruleErr, isRule: true});
      }
    }

    const catCode = fieldCodeOf(FORM_SECTION.FAP_DEEDS, 'remarkCategoryIds');
    const catIds = getDeedCategoryIds(deed);
    if (deedRequired('remarkCategoryIds') && catIds.length === 0) {
      foundErrors.push({
        key: 'remarkCategoryIds',
        code: catCode,
        message: 'What does this deed cover? Choose at least one category.',
      });
    } else if (catIds.length > 0) {
      const catRuleErr = fieldRuleError(catCode, rulesOf(attachedRules, catCode), catIds, valueOfDeedCompare);
      if (catRuleErr) {
        foundErrors.push({key: 'remarkCategoryIds', code: catCode, message: catRuleErr, isRule: true});
      }
    }

    const remarksCode = fieldCodeOf(FORM_SECTION.FAP_DEEDS, 'remarks');
    const plainRemarks = String(deed.remarks || '')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim();
    if (deedRequired('remarks') && !plainRemarks) {
      foundErrors.push({
        key: 'remarks',
        code: remarksCode,
        message: 'Notes / Deed Remarks is mandatory and must be filled.',
      });
    } else if (plainRemarks) {
      const remarksRuleErr = fieldRuleError(
        remarksCode,
        rulesOf(attachedRules, remarksCode),
        deed.remarks || '',
        valueOfDeedCompare,
      );
      if (remarksRuleErr) {
        foundErrors.push({key: 'remarks', code: remarksCode, message: remarksRuleErr, isRule: true});
      }
    }

    if (foundErrors.length > 0) {
      applyStep1FieldErrors(deed, foundErrors);
      return false;
    }

    setStep1FieldError(null);
    setStep1FieldErrors({});
    setFormError('');
    return true;
  };

  /** Validates filled fields of non-empty stakeholders on this deed; redirects to the first invalid inline or "More" field. */
  const validateDeedStep2Rules = (deed: any = editing): boolean => {
    if (!deed || editorLocked || disabled) return false;
    const rawPeople = Array.isArray(deed.stakeholders) ? deed.stakeholders : [];
    for (let i = 0; i < rawPeople.length; i++) {
      const r = rawPeople[i];
      if (!r || isEmptyPerson(r)) continue;
      const violations = findStakeholderRuleErrors({
        person: r,
        deedType: deed.type,
        attachedRules,
      });
      if (violations.length > 0) {
        const first = violations[0];
        if (first.isRule) {
          setSaveRuleErrors({[first.code]: first.message});
        }
        setFormError('');
        setStep2FieldError(prev => ({
          personIndex: i,
          personId: String(r.id || i),
          key: first.key,
          inlineKey: first.inlineKey,
          code: first.code,
          message: first.message,
          value: first.value,
          seq: (prev?.seq || 0) + 1,
        }));
        return false;
      }
    }
    setStep2FieldError(null);
    return true;
  };

  /**
   * Persists the edited deed draft (along with its stakeholders and pending ID scans).
   * Shared by Save Deed (an incomplete deed can be saved; closes the drawer), Send again (needs the people and the share total of
   * the rules) and Save Stakeholder (which saves incrementally and keeps the drawer open on step 2).
   */
  const persistEditingDeed = async (
    deedDraft: any,
    options?: {requireFullShares?: boolean; closeEditor?: boolean; checkMandatory?: boolean},
  ): Promise<{ok: boolean; savedDeedId?: string; savedDeed?: any}> => {
    const {requireFullShares = true, closeEditor = true, checkMandatory = false} = options || {};
    if (!deedDraft || editorLocked || disabled) return {ok: false};
    if (!validateDeedStep1(deedDraft, checkMandatory)) return {ok: false};
    if (!validateDeedStep2Rules(deedDraft)) return {ok: false};

    const rawPeople = Array.isArray(deedDraft.stakeholders) ? deedDraft.stakeholders : [];
    if (requireFullShares) {
      // how many stakeholders a deed needs and what their shares add up to are business rules (Master Data)
      const totalShare =
        Math.round(
          rawPeople.reduce((s: number, r: any) => s + (parseFloat(String(r.sharePercentage || 0)) || 0), 0) * 100,
        ) / 100;
      const minPeople = minStakeholders(deedDraft.type);
      if (rawPeople.length < minPeople) {
        setFormError(`Add at least ${minPeople} ${minPeople === 1 ? 'stakeholder' : 'stakeholders'} to this deed.`);
        return {ok: false};
      }
      if (rawPeople.length > 0 && shareTotal !== null && Math.abs(totalShare - shareTotal) >= 0.01) {
        setFormError(`Total share ownership across people on this deed must equal ${shareTotal}%.`);
        return {ok: false};
      }
    }

    setFormError('');
    setStep1FieldError(null);
    setStep1FieldErrors({});
    setSaveRuleErrors({});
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
                    stakeholders: Array.isArray(currentDeed.stakeholders)
                      ? currentDeed.stakeholders.map(stakeholderEditorValues)
                      : preparedPeople,
                  }
                : {
                    ...saved,
                    initialStep: deedDraft.initialStep,
                    fixAndSend: deedDraft.fixAndSend,
                    stakeholders: preparedPeople,
                  },
            );
          }
        }
      } catch (e: any) {
        console.error('Save legal deed error:', e);
        const msg = e.message || 'Failed to save deed to database.';
        handlePersistError(msg, deedDraft);
        return {ok: false};
      }
    } else {
      onStakeholdersChange(nextLegal, currentStakeholders);
      if (!closeEditor) {
        setEditing({
          ...saved,
          initialStep: deedDraft.initialStep,
          fixAndSend: deedDraft.fixAndSend,
          stakeholders: preparedPeople,
        });
      }
    }

    if (closeEditor) setEditing(null);
    return {ok: true, savedDeedId: resolvedDeed?.id || deedId, savedDeed: resolvedDeed};
  };

  const saveDeed = async () => {
    // a deed is saved as it is; only sending it for approval needs the people and shares of the rules (user decision 2026-12-11).
    // A row nothing was typed in (the empty row step 2 starts with) is not saved as a stakeholder.
    const people = Array.isArray(editing?.stakeholders) ? editing.stakeholders : [];
    const res = await persistEditingDeed(editing ? {...editing, stakeholders: people.filter((r: any) => !isEmptyPerson(r))} : editing, {
      requireFullShares: false,
      closeEditor: true,
    });
    return res.ok;
  };

  const saveAndSendDeed = async (): Promise<boolean> => {
    if (!editing || !application?.id) return false;
    const saved = await persistEditingDeed(editing, {requireFullShares: true, closeEditor: false, checkMandatory: true});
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
      window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
      setEditing(null);
      return true;
    } catch (e: any) {
      handlePersistError(e?.message || 'Deed saved, but could not be sent for review.', editing);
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
      },
    );
    return res.ok;
  };
  const removeDeed = () => {
    if (!deleting || locked(deleting) || isDeedReopened(application, deleting)) return;
    if (application?.id && deleting.deedNumber) {
      storedAuto.current.add(`${application.id}:${String(deleting.deedNumber).trim().toLowerCase()}`);
    }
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
          }
          window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
        })
        .catch(e => {
          // the server refused the delete: the deed comes back on screen, and the user is told why
          if (before.wasSelected) onStakeholdersChange(before.value, before.rows);
          else onChange(before.value);
          notify?.(e?.message || 'The deed could not be deleted.', 'error');
        });
    }
    setDeleting(null);
  };
  const editingCategoryIds = editing ? getDeedCategoryIds(editing) : [];
  const isDuplicateDeedNumber = sameDeedNumber(editing);
  // Required deed fields are checked on save against the mandatory rules
  const complete = Boolean(editing && !isDuplicateDeedNumber);
  const isTypeMandatory = isFieldMandatory(mandatoryRules, 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.TYPE');
  const isRemarksMandatory = isFieldMandatory(mandatoryRules, 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.REMARKS');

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
    step1FieldError,
    setStep1FieldError,
    step1FieldErrors,
    setStep1FieldErrors,
    step2FieldError,
    setStep2FieldError,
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
