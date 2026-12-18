/** Add / edit / fix deed slide-over right drawer with 2 steps: 1. Deed details, 2. People on this deed (+ More detail & KTP OCR). */
import {DeedEditorStepDetails} from '@/modules/crm/fap/legal/components/legal-editor/DeedEditorStepDetails';
import {DeedEditorStepPeople} from '@/modules/crm/fap/legal/components/legal-editor/DeedEditorStepPeople';
import {DeedEditorStepPersonDetail} from '@/modules/crm/fap/legal/components/legal-editor/DeedEditorStepPersonDetail';
import {useLegalEditorContext} from '@/modules/crm/fap/legal/components/legal-editor/LegalEditorContext';
import {getDeedRejectionDetails} from '@/modules/crm/fap/legal/lib/deed-approver-labels';
import {date} from '@/shared/lib/format';
import {useAttachedRules, useTotalLimits} from '@/shared/master-data';
import {FORM_SECTION, SHARE_FIELD} from '@liugong/shared';
import {saveErrorShownAtFields, scrollToSaveError} from '@/shared/lib/scroll-to-error';
import {Check, ChevronRight, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {deedNoLabel} from '@/modules/crm/fap/legal/lib/deed-number';

export function DeedEditorModal() {
  const {
    application,
    formError,
    setFormError,
    step1FieldError,
    setStep1FieldError,
    setStep1FieldErrors,
    step2FieldError,
    setStep2FieldError,
    editing,
    setEditing,
    deeds,
    editorLocked,
    validateDeedStep1,
    saveDeed,
    saveEditingStakeholder,
    isDuplicateDeedNumber,
    safeUUID,
  } = useLegalEditorContext();

  const [step, setStep] = useState<1 | 2>(1);
  const [editingPersonIndex, setEditingPersonIndex] = useState<number | null>(null);
  const [personSnapshot, setPersonSnapshot] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [personFooterNode, setPersonFooterNode] = useState<HTMLElement | null>(null);
  const openedIdRef = useRef<string | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const [errorAtFields, setErrorAtFields] = useState(false);

  useEffect(() => {
    if (step1FieldError && step !== 1) {
      setEditingPersonIndex(null);
      setPersonSnapshot(null);
      setStep(1);
    }
  }, [step1FieldError, step]);

  useEffect(() => {
    if (!step2FieldError) return;
    if (step !== 2) {
      setStep(2);
    }
    const list = Array.isArray(editing?.stakeholders) ? editing.stakeholders : [];
    if (step2FieldError.inlineKey === null && list[step2FieldError.personIndex]) {
      if (editingPersonIndex !== step2FieldError.personIndex) {
        setPersonSnapshot(structuredClone(list[step2FieldError.personIndex]));
        setEditingPersonIndex(step2FieldError.personIndex);
      }
    } else if (step2FieldError.inlineKey !== null && editingPersonIndex !== null) {
      setEditingPersonIndex(null);
      setPersonSnapshot(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step2FieldError?.seq]);

  // checked again once the rules were read again after the refusal: the field shows the message then, and the banner would repeat it
  const attachedRules = useAttachedRules();
  useEffect(() => {
    setErrorAtFields(saveErrorShownAtFields(formError));
  }, [formError, step, attachedRules]);

  useEffect(() => {
    if (!formError) return;
    const fieldShown = saveErrorShownAtFields(formError) || /^Business rule:/i.test(formError.trim());
    scrollToSaveError(formError, fieldShown ? null : errorRef.current);
  }, [formError, errorAtFields]);

  useEffect(() => {
    if (!editing) {
      openedIdRef.current = null;
      setStep(1);
      setEditingPersonIndex(null);
      setPersonSnapshot(null);
      setSaving(false);
      return;
    }
    const openKey = `${editing.id}:${editing.initialStep || 1}:${editing.fixAndSend ? 'fix' : 'edit'}`;
    if (openedIdRef.current !== openKey) {
      openedIdRef.current = openKey;
      const desiredStep: 1 | 2 = editing.initialStep === 2 ? 2 : 1;
      if (desiredStep === 2 && (!Array.isArray(editing.stakeholders) || editing.stakeholders.length === 0) && !editorLocked) {
        setEditing((prev: any) =>
          prev
            ? {
                ...prev,
                stakeholders: [
                  {
                    id: safeUUID(),
                    name: '',
                    firstName: '',
                    middleName: '',
                    lastName: '',
                    positions: '',
                    sharePercentage: 0,
                    stakeholderType: 'INDIVIDUAL',
                    representativeType: 'SHAREHOLDER',
                    citizenship: 'INDONESIAN',
                    idType: 'KTP_NPWP',
                  },
                ],
              }
            : prev,
        );
      }
      setStep(desiredStep);
      setEditingPersonIndex(null);
      setPersonSnapshot(null);
      setSaving(false);
    }
  }, [editing, editorLocked, safeUUID, setEditing]);

  const {max: maxTotal} = useTotalLimits(SHARE_FIELD);
  if (!editing) return null;

  const isExisting = deeds.some((x: any) => x.id === editing.id);
  const storedDeed = deeds.find((x: any) => x.id === editing.id) || editing;
  const rejectInfo = getDeedRejectionDetails(application, storedDeed);
  const isFixMode = Boolean(!editorLocked && (editing.fixAndSend || rejectInfo));

  const eyebrow = isFixMode
    ? 'REJECTED DEED'
    : isExisting
      ? editorLocked
        ? 'DEED DETAILS'
        : 'EDIT DEED'
      : 'NEW DEED';

  const typeWords = editing.type === 'establishment' ? 'establishment deed' : 'amendment deed';
  const title = isFixMode
    ? `Fix ${typeWords}`
    : isExisting
      ? `${editing.type === 'establishment' ? 'Establishment deed' : 'Amendment deed'}${editing.deedNumber ? ` ${deedNoLabel(editing.deedNumber)}` : ''}`
      : `Add ${typeWords}`;

  const people: any[] = Array.isArray(editing.stakeholders) ? editing.stakeholders : [];
  const totalShares =
    Math.round(people.reduce((sum, r) => sum + (parseFloat(String(r.sharePercentage || 0)) || 0), 0) * 100) / 100;
  // over the "at most" total: the server refuses the save. Fewer people or shares that do not add up yet can be saved; only sending
  // the deed for approval needs them (user decision 2026-12-11)
  const isOverTotal = maxTotal !== null && totalShares > maxTotal + 0.005;

  const goStep2 = () => {
    // Allow moving to People even while mandatory fields are still empty, but block & redirect if any filled value violates a business rule.
    if (!editorLocked && !validateDeedStep1(editing, false)) return;
    setFormError('');
    setStep1FieldError(null);
    setStep1FieldErrors({});
    setStep2FieldError(null);
    if (!people.length && !editorLocked) {
      setEditing((prev: any) =>
        prev
          ? {
              ...prev,
              stakeholders: [
                {
                  id: safeUUID(),
                  name: '',
                  firstName: '',
                  middleName: '',
                  lastName: '',
                  positions: '',
                  sharePercentage: 0,
                  stakeholderType: 'INDIVIDUAL',
                  representativeType: 'SHAREHOLDER',
                  citizenship: 'INDONESIAN',
                  idType: 'KTP_NPWP',
                },
              ],
            }
          : prev,
      );
    }
    setStep(2);
    setEditingPersonIndex(null);
  };

  const handleOpenMore = (idx: number) => {
    setFormError('');
    setPersonSnapshot(structuredClone(people[idx]));
    setEditingPersonIndex(idx);
  };

  const handleCancelPerson = () => {
    setFormError('');
    if (editingPersonIndex !== null && personSnapshot) {
      setEditing((prev: any) => {
        if (!prev) return prev;
        const list = Array.isArray(prev.stakeholders) ? prev.stakeholders : [];
        return {...prev, stakeholders: list.map((r: any, i: number) => (i === editingPersonIndex ? personSnapshot : r))};
      });
    }
    setEditingPersonIndex(null);
    setPersonSnapshot(null);
  };

  const handleSaveDeedClick = async () => {
    setSaving(true);
    try {
      await saveDeed();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="modal-scrim deed-drawer-scrim deed-editor-scrim"
      onClick={() => {
        if (!saving) setEditing(null);
      }}
    >
      <aside
        className="deed-drawer deed-editor-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={e => e.stopPropagation()}
      >
        <header className="deed-drawer-head">
          <div className="deed-drawer-head-main">
            <span className={`deed-drawer-eyebrow${isFixMode ? ' is-rejected' : ''}`}>{eyebrow}</span>
            <div className="deed-drawer-title-row">
              <h2 className="deed-editor-drawer-title">{title}</h2>
              {isFixMode && (
                <span className="legal-status-pill rejected">
                  <i aria-hidden="true" />
                  Rejected
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            disabled={saving}
            onClick={() => setEditing(null)}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </header>

        {/* 2-Step Stepper */}
        <div className="deed-editor-stepper">
          <button
            type="button"
            className={`deed-step-item${step === 1 ? ' is-current' : ' is-done'}`}
            disabled={saving}
            onClick={() => {
              setFormError('');
              setEditingPersonIndex(null);
              setStep(1);
            }}
          >
            <span className="deed-step-dot">{step === 1 ? '1' : <Check size={12} strokeWidth={3} />}</span>
            <span>Deed details</span>
          </button>
          <span className={`deed-step-line${step === 2 ? ' is-done' : ''}`} aria-hidden="true" />
          <button
            type="button"
            className={`deed-step-item${step === 2 ? ' is-current' : ''}`}
            disabled={saving}
            onClick={() => {
              if (step === 1) goStep2();
              else setEditingPersonIndex(null);
            }}
          >
            <span className="deed-step-dot">2</span>
            <span>People on this deed</span>
          </button>
        </div>

        <div className="deed-drawer-body">
          {isFixMode && rejectInfo && editingPersonIndex === null && (
            <div className="deed-rejected-banner" role="note">
              <strong>{rejectInfo.headline}</strong>
              {rejectInfo.remarks && <p className="deed-rejected-reason">&ldquo;{rejectInfo.remarks}&rdquo;</p>}
              <span>
                {rejectInfo.at ? `${date(rejectInfo.at)}. ` : ''}Update the deed details or stakeholders, save, then submit again.
              </span>
            </div>
          )}

          {formError && !errorAtFields && !/^Business rule:/i.test(formError.trim()) && (
            <div ref={errorRef} className="error" role="alert">
              {formError}
            </div>
          )}

          {step === 1 ? (
            <DeedEditorStepDetails />
          ) : editingPersonIndex !== null && people[editingPersonIndex] ? (
            <DeedEditorStepPersonDetail
              personIndex={editingPersonIndex}
              person={people[editingPersonIndex]}
              allPeople={people}
              onChangePerson={nextPerson => {
                setEditing((prev: any) => {
                  if (!prev) return prev;
                  const list = Array.isArray(prev.stakeholders) ? prev.stakeholders : [];
                  return {
                    ...prev,
                    stakeholders: list.map((r: any, i: number) => (i === editingPersonIndex ? nextPerson : r)),
                  };
                });
              }}
              onDone={async nextPerson => {
                if (editingPersonIndex === null) return false;
                setSaving(true);
                try {
                  const ok = await saveEditingStakeholder(editingPersonIndex, nextPerson);
                  if (ok) {
                    setEditingPersonIndex(null);
                    setPersonSnapshot(null);
                  }
                  return ok;
                } finally {
                  setSaving(false);
                }
              }}
              onCancel={handleCancelPerson}
              footerHost={personFooterNode}
            />
          ) : (
            <DeedEditorStepPeople onOpenMore={handleOpenMore} />
          )}
        </div>

        {/* Sticky Drawer Footer */}
        {editingPersonIndex !== null ? (
          <footer className="deed-drawer-foot" ref={setPersonFooterNode} />
        ) : (
          <footer className="deed-drawer-foot">
            <div className="deed-editor-foot-row">
              <div>
                {step === 2 && !editorLocked && isOverTotal && (
                  <span className="deed-shares-fix-hint">Fix the total to save</span>
                )}
              </div>
              <div className="deed-drawer-foot-buttons">
                {step === 1 ? (
                  <>
                    <button type="button" className="r1-btn-outline" disabled={saving} onClick={() => setEditing(null)}>
                      {editorLocked ? 'Close' : 'Cancel'}
                    </button>
                    {isFixMode && !isDuplicateDeedNumber ? (
                      <>
                        <button type="button" className="r1-btn-outline" disabled={saving} onClick={goStep2}>
                          People on this deed
                          <ChevronRight size={14} />
                        </button>
                        <button
                          type="button"
                          className="r1-btn-navy"
                          disabled={saving}
                          onClick={handleSaveDeedClick}
                        >
                          {saving ? 'Saving...' : 'Save deed'}
                        </button>
                      </>
                    ) : (
                      <button type="button" className="r1-btn-navy" disabled={saving} onClick={goStep2}>
                        Next: people on this deed
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="r1-btn-outline"
                      disabled={saving}
                      onClick={() => {
                        setFormError('');
                        setStep(1);
                      }}
                    >
                      Back
                    </button>
                    {!editorLocked && (
                      <button
                        type="button"
                        className="r1-btn-navy"
                        disabled={isOverTotal || isDuplicateDeedNumber || saving}
                        onClick={handleSaveDeedClick}
                      >
                        {saving ? 'Saving...' : 'Save deed'}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </footer>
        )}
      </aside>
    </div>,
    document.body,
  );
}
