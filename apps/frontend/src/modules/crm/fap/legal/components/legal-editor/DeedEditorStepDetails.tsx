/** Step 1 of DeedEditorModal: deed type toggle, core fields, categories, deed file upload, and notes. */
import {DeedRemarksTinyMCE} from '@/modules/crm/fap/legal/components/DeedRemarksTinyMCE';
import {DocumentPreviewPanel} from '@/modules/crm/fap/legal/components/legal-editor/DocumentPreviewPanel';
import {useLegalEditorContext} from '@/modules/crm/fap/legal/components/legal-editor/LegalEditorContext';
import {normalizeRemarksToHtml} from '@/modules/crm/fap/legal/lib/remarks-html';
import {api} from '@/shared/lib/api';
import {date} from '@/shared/lib/format';
import {currentMaxDocumentFileSizeBytes, currentMaxDocumentFileSizeMb, useAllowedDocumentFileTypes} from '@/shared/master-data';
import {Fields} from '@/shared/ui/Fields';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {
  detectDocumentFileType,
  documentAcceptAttr,
  documentFileBadgeInfo,
  FORM_SECTION,
  formatDocumentFileTypes,
  legalDeedFields,
} from '@liugong/shared';
import {Check, Upload} from 'lucide-react';
import {useMemo, useRef, useState} from 'react';
import {formatBytes} from '@/shared/lib/format';

export function DeedEditorStepDetails() {
  const {
    value,
    application,
    formError,
    setFormError,
    editing,
    setEditing,
    amendmentRemarkCategories,
    establishmentDeedCat,
    remarkCategories,
    getDeedCategoryIds,
    deeds,
    editorLocked,
    isDuplicateDeedNumber,
    isTypeMandatory,
    isRemarksMandatory,
    onDocumentsChanged,
    notify,
  } = useLegalEditorContext();

  const deedAllowedTypes = useAllowedDocumentFileTypes();
  const fileRef = useRef<HTMLInputElement>(null);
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

  const hasExistingEstablishment = deeds.some(
    (x: any) => x.type === 'establishment' && x.id !== editing.id,
  );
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
    if (newType === 'establishment' && hasExistingEstablishment) return;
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
  const deedFiles: any[] = deedChecklist?.files || [];
  const attachedId = editing.documentId || editing.approval?.documentId || '';
  const attachedFile = editing.uploadedDeedFile || deedFiles.find((f: any) => f.id === attachedId) || null;
  const isUnsavedApp = !application?.id || Boolean(application?.isNew);
  const canUploadFile = !editorLocked && !isUnsavedApp && !deedChecklist?.addLocked;

  const handleDeedFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || !canUploadFile) return;
    const detected = detectDocumentFileType(f.name, f.type);
    if (!detected || !deedAllowedTypes.includes(detected)) {
      setFormError(`Upload a valid ${formatDocumentFileTypes(deedAllowedTypes)} file.`);
      return;
    }
    if (f.size > currentMaxDocumentFileSizeBytes()) {
      setFormError(`Maximum file size is ${currentMaxDocumentFileSizeMb()} MB.`);
      return;
    }
    setUploadBusy(true);
    setFormError('');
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
      setFormError(err?.message || 'Could not upload deed file.');
    } finally {
      setUploadBusy(false);
    }
  };

  return (
    <div className="deed-editor-step">
      {/* Deed Type Segmented Selector */}
      <div className="deed-editor-block" data-field="type">
        <span className="field-label">
          Deed type{isTypeMandatory && <span className="field-required">*</span>}
        </span>
        <div className="deed-type-toggle" role="radiogroup" aria-label="Deed type">
          <button
            type="button"
            role="radio"
            aria-checked={editing.type === 'establishment'}
            disabled={editorLocked || hasExistingEstablishment}
            title={hasExistingEstablishment ? 'Only 1 establishment deed is allowed per company' : undefined}
            className={`deed-type-option${editing.type === 'establishment' ? ' is-active' : ''}`}
            onClick={() => setDeedType('establishment')}
          >
            <span>Establishment deed</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={editing.type === 'amendment'}
            disabled={editorLocked}
            className={`deed-type-option${editing.type === 'amendment' ? ' is-active' : ''}`}
            onClick={() => setDeedType('amendment')}
          >
            <span>Amendment deed</span>
          </button>
        </div>
        <FieldRuleNote
          sectionCode={FORM_SECTION.DEEDS}
          fieldKey="type"
          value={editing.type || ''}
        />
      </div>

      {/* Core Deed Fields (No Notary) */}
      <div className="deed-editor-fields-2col">
        <Fields
          fields={drawerDeedFields}
          section="Legal Deeds & Amendments"
          ruleSection={FORM_SECTION.DEEDS}
          value={editing}
          disabled={editorLocked}
          customErrors={
            isDuplicateDeedNumber
              ? {deedNumber: 'This deed number has already been entered in this application.'}
              : undefined
          }
          onChange={next => {
            setEditing({...editing, ...next});
            const estDeed = deeds.find((x: any) => x.type === 'establishment' && x.id !== editing.id);
            const estDate =
              estDeed?.deedDate || value.establishmentDate || application.customer?.establishmentDate;
            const dDate = next.deedDate || editing.deedDate;
            if (
              editing.type === 'amendment' &&
              dDate &&
              estDate &&
              String(dDate).slice(0, 10) < String(estDate).slice(0, 10)
            ) {
              setFormError(
                `Amendment deed date (${date(dDate)}) cannot be before the establishment deed date (${date(estDate)}).`,
              );
            } else if (formError && formError.includes('cannot be before the establishment deed date')) {
              setFormError('');
            }
          }}
        />
      </div>

      {/* What does this deed cover / change? (Master Legal Remark Categories) */}
      <div className="deed-editor-block">
        <span className="field-label">
          {editing.type === 'amendment' ? 'What does this deed change?' : 'What does this deed cover?'}
          <RequiredStar field="remarkCategoryIds" section={FORM_SECTION.DEEDS} />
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
      </div>

      {/* Deed file upload */}
      <div className="deed-editor-block">
        <span className="field-label">Deed file</span>
        <input
          ref={fileRef}
          type="file"
          accept={documentAcceptAttr(deedAllowedTypes)}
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
              <strong>Upload deed file ({formatDocumentFileTypes(deedAllowedTypes)})</strong>
              <small>
                {isUnsavedApp
                  ? 'Save the application first to upload deed documents.'
                  : deedChecklist?.addLocked
                    ? 'This deed document is locked and cannot accept new files.'
                    : deedChecklist?.isMandatory
                      ? 'Required by the workflow — a deed file must be uploaded before the stage is submitted.'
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
        {!attachedFile && deedFiles.length > 0 && !editorLocked && (
          <select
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

      {/* Notes */}
      <div className="deed-editor-block legal-unified-remarks-box" data-field="remarks">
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
        <FieldRuleNote
          sectionCode={FORM_SECTION.DEEDS}
          fieldKey="remarks"
          value={editing.remarks || ''}
        />
      </div>
    </div>
  );
}
