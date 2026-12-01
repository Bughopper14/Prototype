/** Add / edit deed slide-over right drawer with 2 steps: 1. Deed details, 2. People on this deed (+ More detail & KTP OCR). */
import {DeedEditorStepDetails} from '@/features/legal/components/legal-editor/DeedEditorStepDetails';
import {DeedEditorStepPeople} from '@/features/legal/components/legal-editor/DeedEditorStepPeople';
import {DeedEditorStepPersonDetail} from '@/features/legal/components/legal-editor/DeedEditorStepPersonDetail';
import {useLegalEditorContext} from '@/features/legal/components/legal-editor/LegalEditorContext';
import {Check, ChevronRight, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

export function DeedEditorModal() {
  const {
    formError,
    setFormError,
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
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const isOpen = Boolean(editing);
    if (!isOpen || !wasOpenRef.current) {
      setStep(1);
      setEditingPersonIndex(null);
      setPersonSnapshot(null);
      setSaving(false);
    }
    wasOpenRef.current = isOpen;
  }, [editing]);

  if (!editing) return null;

  const isExisting = deeds.some((x: any) => x.id === editing.id);
  const eyebrow = isExisting ? (editorLocked ? 'DEED DETAILS' : 'EDIT DEED') : 'NEW DEED';
  const title = isExisting
    ? `${editing.type === 'establishment' ? 'Establishment deed' : 'Amendment deed'}${editing.deedNumber ? ` No. ${editing.deedNumber}` : ''}`
    : editing.type === 'establishment'
      ? 'Add establishment deed'
      : 'Add amendment deed';

  const people: any[] = Array.isArray(editing.stakeholders) ? editing.stakeholders : [];
  const totalShares =
    Math.round(people.reduce((sum, r) => sum + (parseFloat(String(r.sharePercentage || 0)) || 0), 0) * 100) / 100;
  const isTotalValid = people.length > 0 && Math.abs(totalShares - 100) < 0.01;

  const goStep2 = () => {
    if (!validateDeedStep1()) return;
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
            <span className="deed-drawer-eyebrow">{eyebrow}</span>
            <h2 className="deed-editor-drawer-title">{title}</h2>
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
            }}
          >
            <span className="deed-step-dot">2</span>
            <span>People on this deed</span>
          </button>
        </div>

        <div className="deed-drawer-body">
          {step === 1 && formError && (
            <div className="error" role="alert">
              {formError}
            </div>
          )}
          {step === 2 && editingPersonIndex === null && formError && (
            <div className="error" role="alert">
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
            />
          ) : (
            <DeedEditorStepPeople onOpenMore={handleOpenMore} />
          )}
        </div>

        {/* Drawer Footer (hidden while editing person detail which has its own Cancel / Done bar) */}
        {editingPersonIndex === null && (
          <footer className="deed-drawer-foot">
            <div className="deed-editor-foot-row">
              <div>
                {step === 2 && !isTotalValid && !editorLocked && (
                  <span className="deed-shares-fix-hint">Fix the total to save</span>
                )}
              </div>
              <div className="deed-drawer-foot-buttons">
                {step === 1 ? (
                  <>
                    <button type="button" className="button" onClick={() => setEditing(null)}>
                      {editorLocked ? 'Close' : 'Cancel'}
                    </button>
                    <button type="button" className="button primary" onClick={goStep2}>
                      Next: people on this deed
                      <ChevronRight size={14} />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="button"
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
                        className="button primary"
                        disabled={!isTotalValid || isDuplicateDeedNumber || saving}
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
