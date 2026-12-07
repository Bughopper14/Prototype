/** State and actions of the Document Checklist: quick filter, upload, delete and download. */
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {
  acceptedFileTypesForDocument,
  detectDocumentFileType,
  documentAcceptAttr,
  formatDocumentFileTypes,
} from '@liugong/shared';
import {useMemo, useRef, useState} from 'react';
import {api} from '@/shared/lib/api';
import {downloadChecklistZip} from '@/modules/crm/documents/lib/download-zip';
import {buildChecklistRows} from '@/modules/crm/documents/lib/checklist/build-rows';
import {documentDefinitions} from '@/modules/crm/documents/lib/checklist/definitions';
import {useMasterData} from '@/shared/master-data';
import {hasAuthority} from '@/shared/lib/auth';
import {collectStakeholders} from '@/modules/crm/documents/lib/checklist/collect-stakeholders';
import type {ChecklistRow} from '@/modules/crm/documents/lib/checklist/types';

export function useDocumentChecklist({
  application: a,
  draft,
  user,
  onChange,
  notify,
}: {
  application: any;
  draft: any;
  user: any;
  onChange: (updatedApp: any) => void;
  notify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const {confirm} = useCrm();
  const [zipping, setZipping] = useState(false);
  const [uploadingCode, setUploadingCode] = useState<string | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [targetUpload, setTargetUpload] = useState<{code: string; chkId?: string} | null>(null);
  const [acceptAttr, setAcceptAttr] = useState(() => documentAcceptAttr());
  // Asking for the approval of one document (a document the workflow wants approved): the same people who may submit a stage
  const canRequestApproval = hasAuthority(user, 'CRM_WORKFLOW_SUBMIT');
  const [approvalBusy, setApprovalBusy] = useState<string | null>(null);
  const requestApproval = async (row: ChecklistRow) => {
    if (!row.chkId) return;
    setApprovalBusy(row.chkId);
    try {
      onChange(await api(`/applications/${a.id}/documents/${row.chkId}/submit-approval`, 'POST', {}));
      notify(`${row.name} sent for approval`);
      return true;
    } catch (e: any) {
      notify(e.message || 'Could not ask for approval', 'error');
      return false;
    } finally {
      setApprovalBusy(null);
    }
  };

  const master = useMasterData();
  const definitions = useMemo(() => documentDefinitions(master), [master]);
  const allStakeholders = useMemo(() => collectStakeholders(a, draft), [a, draft]);
  const checklistRows = useMemo(
    () => buildChecklistRows(definitions, a, draft, allStakeholders),
    [definitions, a, draft, allStakeholders],
  );
  /** Stages of the documents, in checklist order. */
  const stages = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of checklistRows) if (r.stage && !seen.has(r.stage)) seen.set(r.stage, r.stageName || r.stage);
    return [...seen].map(([code, name]) => ({code, name}));
  }, [checklistRows]);
  /** Uploaded files of the whole checklist (what the ZIP holds), whatever the filters show. */
  const fileCount = useMemo(() => checklistRows.reduce((n, r) => n + r.files.length, 0), [checklistRows]);

  const handleDownloadAll = async () => {
    setZipping(true);
    try {
      const name = await downloadChecklistZip(a.id);
      notify(`${name} successfully downloaded.`);
    } catch (err: any) {
      notify(`Failed to download ZIP: ${err.message || 'An error occurred'}`);
    } finally {
      setZipping(false);
    }
  };

  // Handler Upload File
  const handleTriggerUpload = (code: string, chkId?: string) => {
    const row = chkId ? checklistRows.find(r => r.chkId === chkId) : checklistRows.find(r => r.code === code);
    const allowed = acceptedFileTypesForDocument(master.documents, code, row?.acceptedFileTypes);
    const nextAccept = documentAcceptAttr(allowed);
    setAcceptAttr(nextAccept);
    setTargetUpload({code, chkId});
    if (fileInputRef.current) {
      fileInputRef.current.accept = nextAccept;
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    // the FAP has one current signed file; every other document can have several (a KTP per stakeholder, several deeds)
    const picked = Array.from(e.target.files || []);
    if (!targetUpload || !picked.length) return;
    const {code: docCode, chkId} = targetUpload;
    const files = docCode === 'FAP' ? picked.slice(0, 1) : picked;
    if (!files.length) return;

    const targetRow = chkId ? checklistRows.find(r => r.chkId === chkId) : checklistRows.find(r => r.code === docCode);
    const allowed = acceptedFileTypesForDocument(master.documents, docCode, targetRow?.acceptedFileTypes);
    setUploadingCode(chkId || docCode);
    try {
      const checklistId = chkId || targetRow?.chkId || docCode;
      let done = 0;
      const failed: string[] = [];
      for (const file of files) {
        const detected = detectDocumentFileType(file.name, file.type);
        if (!detected || !allowed.includes(detected)) {
          failed.push(`${file.name}: Only ${formatDocumentFileTypes(allowed)} allowed`);
          continue;
        }
        try {
          const formData = new FormData();
          formData.append('file', file);
          formData.append('checklistId', checklistId);
          formData.append('documentCode', docCode);
          await api(`/applications/${a.id}/documents/upload`, 'POST', formData);
          done++;
        } catch (err: any) {
          failed.push(`${file.name}: ${err.message || 'failed'}`);
        }
      }
      if (done) onChange(await api(`/applications/${a.id}`));
      if (failed.length) notify(`${done} files uploaded, ${failed.length} failed (${failed[0]})`);
      else notify(done > 1 ? `${done} files for ${docCode} successfully uploaded.` : `Document ${docCode} successfully uploaded.`);
    } catch (err: any) {
      notify(`Failed to upload document: ${err.message || 'An error occurred'}`);
    } finally {
      setUploadingCode(null);
      setTargetUpload(null);
    }
  };

  // Handler Delete File (Only manual files)
  const handleDeleteManualFile = async (fileId: string, docCode: string) => {
    const ok = await confirm({
      title: 'Delete document file?',
      message: 'Delete this file from Document Checklist? This action cannot be undone.',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;

    setDeletingFileId(fileId);
    try {
      await api(`/applications/${a.id}/documents/files/${fileId}`, 'DELETE');
      const updatedApp = await api(`/applications/${a.id}`);
      onChange(updatedApp);
      notify(`Document file ${docCode} successfully deleted.`);
    } catch (err: any) {
      notify(`Failed to delete file: ${err.message || 'An error occurred'}`);
    } finally {
      setDeletingFileId(null);
    }
  };

  return {
    canRequestApproval,
    approvalBusy,
    requestApproval,
    stages,
    fileCount,
    zipping,
    handleDownloadAll,
    uploadingCode,
    deletingFileId,
    fileInputRef,
    acceptAttr,
    checklistRows,
    handleTriggerUpload,
    handleFileSelected,
    handleDeleteManualFile,
  };
}
