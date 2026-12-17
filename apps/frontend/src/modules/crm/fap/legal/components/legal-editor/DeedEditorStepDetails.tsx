/** Step 1 of DeedEditorModal: deed type toggle, core fields, categories, deed file upload, and notes. */
import {DeedRemarksTinyMCE} from '@/modules/crm/fap/legal/components/DeedRemarksTinyMCE';
import {DocumentPreviewPanel} from '@/modules/crm/fap/legal/components/legal-editor/DocumentPreviewPanel';
import {useLegalEditorContext} from '@/modules/crm/fap/legal/components/legal-editor/LegalEditorContext';
import {DUPLICATE_DEED_NUMBER} from '@/modules/crm/fap/legal/hooks/useLegalEditor';
import {normalizeRemarksToHtml} from '@/modules/crm/fap/legal/lib/remarks-html';
import {api} from '@/shared/lib/api';
import {isFieldMandatory, useMandatoryRules, useRowsLimit, useUploadRules} from '@/shared/master-data';
import {UploadError} from '@/shared/ui/UploadError';
import {Fields} from '@/shared/ui/Fields';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {RequiredAsterisk, RequiredStar} from '@/shared/ui/RequiredStar';
import {COMPARE_SCOPES, compareKey, DEED_FILE_FIELD, deedOfScope, describeRule, documentFileBadgeInfo, fieldCodeOf, FORM_SECTION, legalDeedFields, UPLOAD_DOCUMENT} from '@liugong/shared';
import {Check, Upload} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {formatBytes} from '@/shared/lib/format';

/** The fields of the deeds a rule can compare with, by the key it reads them with ("<field code>@ESTABLISHMENT_DEED"). */
function otherDeedValues(deeds: any[]): Record<string, unknown> {
  return Object.fromEntries(
    COMPARE_SCOPES.flatMap(({code}) => {
      const deed = deedOfScope(deeds, code);
      return deed ? legalDeedFields.map(f => [compareKey({compareFieldCode: fieldCodeOf(FORM_SECTION.FAP_DEEDS, f.key), compareScope: code}), deed[f.key]]) : [];
    }),
  );
}

export function DeedEditorStepDetails() {
  const {
    application,
    editing,
    setEditing,
    amendmentRemarkCategories,
    establishmentDeedCat,
    remarkCategories,
    getDeedCategoryIds,
    deeds,
    editorLocked,
    isDuplicateDeedNumber,
    step1FieldError,
    step1FieldErrors,
    isTypeMandatory,
    isRemarksMandatory,
    onDocumentsChanged,
    notify,
  } = useLegalEditorContext();

  // the deed file uses the DEED document type's FILE business rules (or the default) and the size limit
  const deedUpload = useUploadRules(UPLOAD_DOCUMENT.DEED);
  const mandatoryRules = useMandatoryRules();
  /** Why the chosen deed file was not uploaded, in red under the upload. */
  const [uploadError, setUploadError] = useState('');
  const stepRootRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!step1FieldError?.code || !stepRootRef.current) return;
    const fieldEl = stepRootRef.current.querySelector<HTMLElement>(
      `[data-field="${CSS.escape(step1FieldError.code)}"]`,
    );
    if (!fieldEl) return;
    fieldEl.scrollIntoView({behavior: 'smooth', block: 'center', inline: 'nearest'});
    const control = fieldEl.querySelector<HTMLElement>(
      'input:not([disabled]):not([readonly]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])',
    );
    const raf = window.requestAnimationFrame(() => {
      if (control) control.focus({preventScroll: true});
    });
    return () => window.cancelAnimationFrame(raf);
  }, [step1FieldError?.code, step1FieldError?.seq]);
  // how many deeds of a type an application may have is an "at most N rows" rule of Deed Number (Master Data > Business Rules)
  const rowsLimit = useRowsLimit(fieldCodeOf(FORM_SECTION.FAP_DEEDS, 'deedNumber'));
  const [uploadBusy, setUploadBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const drawerDeedFields = useMemo(
    () =>
      legalDeedFields.map(f => {
        if (f.key === 'deedNumber') return {...f, label: 'Deed number'};
        if (f.key === 'deedDate') return {...f, label: 'Deed date'};
        if (f.key === 'ministerialDecreeNumber') return {...f, label: 'Ministerial decree (SK) number'};
        if (f.key === 'ministerialDecreeDate') return {...f, label: 'SK date'};
        return f;
      }),
    [],
  );

  if (!editing) return null;

  const otherTypes = deeds.filter((x: any) => x.id !== editing.id).map((x: any) => x.type);
  const typeLimit = {establishment: rowsLimit(otherTypes, 'establishment'), amendment: rowsLimit(otherTypes, 'amendment')};
  const selectedCats = getDeedCategoryIds(editing);
  const baseChips =
    editing.type === 'amendment'
      ? amendmentRemarkCategories
      : [...(establishmentDeedCat ? [establishmentDeedCat] : []), ...amendmentRemarkCategories];
  const baseIds = new Set(baseChips.map(c => c.id));
  const preservedInactiveChips = (remarkCategories || []).filter(
    c => !c.active && selectedCats.includes(c.id) && !baseIds.has(c.id),
  );
  const availableChips = [...baseChips, ...preservedInactiveChips];

  const toggleCategory = (catId: string) => {
    if (editorLocked) return;
    setEditing((prev: any) => {
      if (!prev) return prev;
      const cur = getDeedCategoryIds(prev);
      const next = cur.includes(catId) ? cur.filter(id => id !== catId) : [...cur, catId];
      return {...prev, remarkCategoryIds: next, remarkCategoryId: next[0] || ''};
    });
  };

  const setDeedType = (newType: 'establishment' | 'amendment') => {
    if (editorLocked) return;
    if (typeLimit[newType] && editing.type !== newType) return;
    const nextCats =
      newType === 'establishment'
        ? establishmentDeedCat
          ? [establishmentDeedCat.id]
          : []
        : editing.remarkCategoryIds?.filter((x: string) => x !== establishmentDeedCat?.id) || [];
    setEditing({
      ...editing,
      type: newType,
      remarkCategoryIds: nextCats,
      remarkCategoryId: nextCats[0] || '',
    });
  };

  const deedChecklist = (application?.documentChecks || []).find((d: any) => d.documentCode === 'DEED');
  // every deed needs its own file when the Deed File field is mandatory in the workflow (a mandatory deed document is a matter of the checklist)
  const deedFileRequired = isFieldMandatory(mandatoryRules, DEED_FILE_FIELD.code);
  const deedFiles: any[] = deedChecklist?.files || [];
  const attachedId = editing.documentId || editing.approval?.documentId || '';
  const attachedFile = editing.uploadedDeedFile || deedFiles.find((f: any) => f.id === attachedId) || null;
  const isUnsavedApp = !application?.id || Boolean(application?.isNew);
  const canUploadFile = !editorLocked && !isUnsavedApp && !deedChecklist?.addLocked;

  const handleDeedFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || !canUploadFile) return;
    const refused = deedUpload.check(f);
    setUploadError(refused);
    if (refused) return;
    setUploadBusy(true);
    try {
      const fd = new FormData();
      if (deedChecklist?.id) fd.append('checklistId', deedChecklist.id);
      else fd.append('documentCode', 'DEED');
      fd.append('file', f);
      const saved = await api(`/applications/${application.id}/deed-document/upload`, 'POST', fd);
      const updatedApp = await api(`/applications/${application.id}`);
      onDocumentsChanged?.(updatedApp);
      setEditing((prev: any) =>
        prev
          ? {
              ...prev,
              documentId: saved.id,
              uploadedDeedFile: {id: saved.id, fileName: saved.fileName, fileSize: saved.fileSize, mimeType: saved.mimeType},
              approval: {...(prev.approval || {}), documentId: saved.id},
            }
          : prev,
      );
      notify?.(`Deed file "${saved.fileName}" uploaded.`);
    } catch (err: any) {
      setUploadError(err?.message || 'Could not upload the deed file.');
    } finally {
      setUploadBusy(false);
    }
  };

  const step1CustomErrors: Record<string, string> = {
    ...(isDuplicateDeedNumber ? {deedNumber: DUPLICATE_DEED_NUMBER} : {}),
  };
  for (const f of legalDeedFields) {
    const err = step1FieldErrors[f.key];
    if (err?.message && !step1CustomErrors[f.key]) {
      step1CustomErrors[f.key] = err.message;
    }
  }

  return (
    <div className="deed-editor-step" ref={stepRootRef}>
      {/* Deed Type Segmented Selector */}
      <div className="deed-editor-block" data-field="FAP-FORM.LEGAL-DEEDS-AMENDMENTS.TYPE">
        <span className="field-label">
          Deed type{isTypeMandatory && <span className="field-required">*</span>}
        </span>
        <div className="deed-type-toggle" role="radiogroup" aria-label="Deed type">
          <button
            type="button"
            role="radio"
            aria-checked={editing.type === 'establishment'}
            disabled={editorLocked || (!!typeLimit.establishment && editing.type !== 'establishment')}
            title={typeLimit.establishment && editing.type !== 'establishment' ? `Business rule: ${describeRule(typeLimit.establishment)}` : undefined}
            className={`deed-type-option${editing.type === 'establishment' ? ' is-active' : ''}`}
            onClick={() => setDeedType('establishment')}
          >
            <span>Establishment deed</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={editing.type === 'amendment'}
            disabled={editorLocked || (!!typeLimit.amendment && editing.type !== 'amendment')}
            title={typeLimit.amendment && editing.type !== 'amendment' ? `Business rule: ${describeRule(typeLimit.amendment)}` : undefined}
            className={`deed-type-option${editing.type === 'amendment' ? ' is-active' : ''}`}
            onClick={() => setDeedType('amendment')}
          >
            <span>Amendment deed</span>
          </button>
        </div>
        <FieldRuleNote code="FAP-FORM.LEGAL-DEEDS-AMENDMENTS.TYPE" value={editing.type || ''} />
        {step1FieldErrors.type && (
          <small className="input-validation-error" role="alert" title={step1FieldErrors.type.message}>
            {step1FieldErrors.type.message}
          </small>
        )}
      </div>

      {/* Core Deed Fields (No Notary) */}
      <div className="deed-editor-fields-2col">
        <Fields
          fields={drawerDeedFields}
          section="Legal Deeds & Amendments"
          ruleSection={FORM_SECTION.FAP_DEEDS}
          value={editing}
          disabled={editorLocked}
          customErrors={Object.keys(step1CustomErrors).length > 0 ? step1CustomErrors : undefined}
          mandatoryHighlightKey={step1FieldError?.key || null}
          // a rule may compare a deed field with a field of the establishment deed or the first amendment deed (Master Data > Business Rules)
          outsideValues={otherDeedValues([editing, ...deeds.filter((x: any) => x.id !== editing.id)])}
          onChange={next => setEditing({...editing, ...next})}
        />
      </div>

      {/* What does this deed cover / change? (Master Legal Remark Categories) */}
      <div className="deed-editor-block" data-field={fieldCodeOf(FORM_SECTION.FAP_DEEDS, 'remarkCategoryIds')}>
        <span className="field-label">
          {editing.type === 'amendment' ? 'What does this deed change?' : 'What does this deed cover?'}
          <RequiredStar code="FAP-FORM.LEGAL-DEEDS-AMENDMENTS.REMARK-CATEGORY-IDS" />
        </span>
        <div
          className="legal-remarks-chips"
          role="group"
          aria-label={editing.type === 'amendment' ? 'What does this deed change?' : 'What does this deed cover?'}
        >
          {availableChips.map(cat => {
            const isSelected = selectedCats.includes(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                role="checkbox"
                aria-checked={isSelected}
                disabled={editorLocked}
                className={`legal-remark-chip${isSelected ? ' selected' : ''}`}
                onClick={() => toggleCategory(cat.id)}
              >
                {isSelected && (
                  <span className="legal-chip-check">
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
                <span>
                  {cat.name}
                  {!cat.active && ' (Inactive)'}
                </span>
              </button>
            );
          })}
        </div>
        {editing.type === 'amendment' &&
          amendmentRemarkCategories.length > 0 &&
          amendmentRemarkCategories.every(cat => selectedCats.includes(cat.id)) && (
            <div className="deed-info-callout" role="status">
              <strong>All categories selected</strong>
              <span>This amendment replaces the whole articles of association. Every part will be checked.</span>
            </div>
          )}
        {step1FieldErrors.remarkCategoryIds && (
          <small className="input-validation-error" role="alert" title={step1FieldErrors.remarkCategoryIds.message}>
            {step1FieldErrors.remarkCategoryIds.message}
          </small>
        )}
      </div>

      {/* Deed file upload */}
      <div className="deed-editor-block" data-field={DEED_FILE_FIELD.code}>
        <span className="field-label">Deed file{deedFileRequired && <RequiredAsterisk />}</span>
        <input
          ref={fileRef}
          type="file"
          accept={deedUpload.accept}
          onChange={handleDeedFileUpload}
          style={{display: 'none'}}
        />
        {attachedFile ? (
          (() => {
            const attachedBadge = documentFileBadgeInfo(attachedFile.fileName, attachedFile.mimeType);
            return (
          <div className="deed-drawer-doc-card">
            <div className="deed-drawer-doc-left">
              <span className={`r1-file-badge ${attachedBadge.kind}`}>
                {attachedBadge.label}
              </span>
              <div className="deed-drawer-doc-info">
                <strong className="deed-drawer-doc-name">{attachedFile.fileName}</strong>
                <span className="deed-drawer-doc-meta">
                  Uploaded{formatBytes(attachedFile.fileSize, {placeholder: ''}) ? `, ${formatBytes(attachedFile.fileSize, {placeholder: ''})}` : ''}
                </span>
              </div>
            </div>
            <div className="deed-drawer-doc-actions">
              <button
                type="button"
                className="deed-drawer-doc-open is-preview"
                onClick={() => setPreviewOpen(v => !v)}
              >
                {previewOpen ? 'Hide preview' : 'Preview'}
              </button>
              {canUploadFile && (
                <button
                  type="button"
                  className="deed-drawer-doc-open"
                  disabled={uploadBusy}
                  onClick={() => fileRef.current?.click()}
                >
                  {uploadBusy ? 'Uploading...' : 'Replace'}
                </button>
              )}
            </div>
            {previewOpen && (
              <DocumentPreviewPanel
                title="Deed preview"
                fileName={attachedFile.fileName}
                mime={attachedFile.mimeType}
                fileId={attachedFile.id}
                closeLabel="Continue editing"
                drawerWidth={620}
                onClose={() => setPreviewOpen(false)}
              />
            )}
          </div>
            );
          })()
        ) : (
          <div className="deed-file-upload-bar">
            <div>
              <strong>Upload deed file ({deedUpload.hint})</strong>
              <small>
                {isUnsavedApp
                  ? 'Save the application first to upload deed documents.'
                  : deedChecklist?.addLocked
                    ? 'This deed document is locked and cannot accept new files.'
                    : deedFileRequired
                      ? 'Required by the workflow. Every deed needs its own file before it is submitted.'
                      : deedChecklist?.isMandatory
                        ? 'Required by the workflow. At least one deed file must be uploaded before the stage is submitted.'
                        : 'Optional — you can also upload or attach files before submitting.'}
              </small>
            </div>
            <button
              type="button"
              className="r1-btn-outline sm"
              disabled={!canUploadFile || uploadBusy}
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={13} />
              {uploadBusy ? 'Uploading...' : 'Upload file'}
            </button>
          </div>
        )}
        <UploadError message={uploadError} />
        {!attachedFile && deedFiles.length > 0 && !editorLocked && (
          <select name="attachExistingDeedFile"
            aria-label="Attach existing deed file"
            className="deed-existing-file-select"
            value={attachedId}
            onChange={e => {
              const id = e.target.value;
              setEditing((prev: any) =>
                prev
                  ? {
                      ...prev,
                      documentId: id,
                      approval: {...(prev.approval || {}), documentId: id},
                    }
                  : prev,
              );
            }}
          >
            <option value="">Or choose already-uploaded deed file...</option>
            {deedFiles.map((f: any) => (
              <option key={f.id} value={f.id}>
                {f.fileName}
              </option>
            ))}
          </select>
        )}
      </div>

      {step1FieldErrors[DEED_FILE_FIELD.key] && (
        <small className="input-validation-error" role="alert" style={{marginTop: -10}} title={step1FieldErrors[DEED_FILE_FIELD.key].message}>
          {step1FieldErrors[DEED_FILE_FIELD.key].message}
        </small>
      )}
      {/* Notes */}
      <div className="deed-editor-block legal-unified-remarks-box" data-field="FAP-FORM.LEGAL-DEEDS-AMENDMENTS.REMARKS">
        <span className="field-label">
          {editing.fixAndSend ? 'Note to reviewer' : 'Notes'}{' '}
          {isRemarksMandatory ? <span className="field-required">*</span> : <small className="muted">(optional)</small>}
        </span>
        <DeedRemarksTinyMCE
          key={editing.id}
          initialContent={normalizeRemarksToHtml(editing.remarks)}
          disabled={editorLocked}
          onChange={newContent => {
            setEditing((prev: any) => (prev ? {...prev, remarks: newContent} : prev));
          }}
        />
        <FieldRuleNote code="FAP-FORM.LEGAL-DEEDS-AMENDMENTS.REMARKS" value={editing.remarks || ''} />
        {step1FieldErrors.remarks && (
          <small className="input-validation-error" role="alert" title={step1FieldErrors.remarks.message}>
            {step1FieldErrors.remarks.message}
          </small>
        )}
      </div>
    </div>
  );
}
