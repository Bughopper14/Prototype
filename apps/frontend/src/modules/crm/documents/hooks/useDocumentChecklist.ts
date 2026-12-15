/** State and actions of the Document Checklist: quick filter, upload, delete and download. */
import {ACTIVITY_EVENT} from '@/modules/crm/activity/lib/activity-store';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {documentAcceptAttr} from '@liugong/shared';
import {useMemo, useRef, useState} from 'react';
import {api} from '@/shared/lib/api';
import {downloadChecklistZip} from '@/modules/crm/documents/lib/download-zip';
import {buildChecklistRows} from '@/modules/crm/documents/lib/checklist/build-rows';
import {documentDefinitions} from '@/modules/crm/documents/lib/checklist/definitions';
import {checkUploadFile, currentUploadTypes, useAllowedDocumentFileTypes, useAttachedRules, useMasterData} from '@/shared/master-data';
import {uploadFieldOf} from '@/modules/crm/documents/hooks/useDocumentFileActions';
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
  /** Why files were not uploaded, by row (chkId, else code): shown in red under the document's name. */
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [targetUpload, setTargetUpload] = useState<{code: string; chkId?: string; replaceFileId?: string} | null>(null);
  const master = useMasterData();
  const allowedFileTypes = useAllowedDocumentFileTypes();
  // loads the field rules once: the signed FAP row checks its own file-type rule (checkUploadFile)
  useAttachedRules();
  const [acceptAttr, setAcceptAttr] = useState(() => documentAcceptAttr(allowedFileTypes));
  // Asking for the approval of one document (a document the workflow wants approved): the same people who may submit a stage
  const canRequestApproval = hasAuthority(user, 'CRM_WORKFLOW_SUBMIT');
  const [approvalBusy, setApprovalBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const requestApproval = async (row: ChecklistRow) => {
    if (!row.chkId) return;
    setApprovalBusy(row.chkId);
    setError('');
    try {
      onChange(await api(`/applications/${a.id}/documents/${row.chkId}/submit-approval`, 'POST', {}));
      window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
      notify(`${row.name} sent for approval`);
      return true;
    } catch (e: any) {
      setError(e.message || 'Could not ask for approval');
      return false;
    } finally {
      setApprovalBusy(null);
    }
  };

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
    setError('');
    try {
      const name = await downloadChecklistZip(a.id);
      notify(`${name} successfully downloaded.`);
    } catch (err: any) {
      setError(`Failed to download ZIP: ${err.message || 'An error occurred'}`);
    } finally {
      setZipping(false);
    }
  };

  // Handler Upload File
  /** `replaceFileId`: the new file takes the place of that file of the document (the old one goes to history when it was handed in). */
  const handleTriggerUpload = (code: string, chkId?: string, replaceFileId?: string) => {
    const nextAccept = documentAcceptAttr(currentUploadTypes(uploadFieldOf(code)));
    setAcceptAttr(nextAccept);
    setTargetUpload({code, chkId, replaceFileId});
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
    const {code: docCode, chkId, replaceFileId} = targetUpload;
    const files = docCode === 'FAP' || replaceFileId ? picked.slice(0, 1) : picked;
    if (!files.length) return;

    const targetRow = chkId ? checklistRows.find(r => r.chkId === chkId) : checklistRows.find(r => r.code === docCode);
    const rowKey = chkId || targetRow?.chkId || docCode;
    const showRowError = (message: string) => setUploadErrors(prev => ({...prev, [rowKey]: message}));
    setUploadingCode(chkId || docCode);
    setError('');
    showRowError('');
    try {
      const checklistId = chkId || targetRow?.chkId || docCode;
      let done = 0;
      const failed: string[] = [];
      for (const file of files) {
        // type and size first: nothing is sent for a file the server would refuse
        const refused = checkUploadFile(file, uploadFieldOf(docCode));
        if (refused) {
          failed.push(refused);
          continue;
        }
        try {
          const formData = new FormData();
          formData.append('file', file);
          formData.append('checklistId', checklistId);
          formData.append('documentCode', docCode);
          if (replaceFileId) formData.append('replaceFileId', replaceFileId);
          await api(`/applications/${a.id}/documents/upload`, 'POST', formData);
          done++;
        } catch (err: any) {
          failed.push(err?.message ? (String(err.message).includes(file.name) ? err.message : `${file.name}: ${err.message}`) : `${file.name}: the upload failed.`);
        }
      }
      if (done) onChange(await api(`/applications/${a.id}`));
      if (failed.length) showRowError(files.length > 1 ? `${done} of ${files.length} files uploaded. ${failed.join(' ')}` : failed[0]);
    } catch (err: any) {
      showRowError(`Failed to upload the document: ${err.message || 'an error occurred'}`);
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
    setError('');
    try {
      await api(`/applications/${a.id}/documents/files/${fileId}`, 'DELETE');
      const updatedApp = await api(`/applications/${a.id}`);
      onChange(updatedApp);
      window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
      notify(`Document file ${docCode} successfully deleted.`);
    } catch (err: any) {
      setError(`Failed to delete file: ${err.message || 'An error occurred'}`);
    } finally {
      setDeletingFileId(null);
    }
  };

  return {
    error,
    canRequestApproval,
    approvalBusy,
    requestApproval,
    stages,
    fileCount,
    zipping,
    handleDownloadAll,
    uploadingCode,
    uploadErrors,
    deletingFileId,
    fileInputRef,
    acceptAttr,
    checklistRows,
    handleTriggerUpload,
    handleFileSelected,
    handleDeleteManualFile,
  };
}
