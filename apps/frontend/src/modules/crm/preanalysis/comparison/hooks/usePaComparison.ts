/**
 * State and actions of the Pre-analysis signed-document comparison (the counterpart of useDocumentsStudio + useFapOcrPolling + useDocumentFileActions
 * for the FAP): the file on screen, its comparison (polled while the server is still reading), remarks, upload, re-scan and submit.
 */
import {PA_COMPARISON_SECTION, UPLOAD_DOCUMENT} from '@liugong/shared';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {useUploadRules} from '@/shared/master-data';
import {withPdfPassword} from '@/shared/ui/PdfPasswordDialog';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {buildPaRows, groupPaRows} from '@/modules/crm/preanalysis/comparison/lib/pa-comparison-rows';
import {plural} from '@/shared/lib/format';

/** The checklist item of the Pre-analysis document of an application. */
export function findPreAnalysisDocument(a: any): any {
  const docs: any[] = Array.isArray(a?.documentChecks) ? a.documentChecks : Array.isArray(a?.documents) ? a.documents : [];
  // the QA document (PREANALYSIS-QA) sits on the same stage and its code contains PREANALYSIS: it is never the signed Pre-analysis
  const signed = docs.filter(d => String(d.documentCode || '').toUpperCase() !== 'PREANALYSIS-QA');
  return (
    signed.find(d => String(d.documentCode || '').toUpperCase() === 'PREANALYSIS') ||
    signed.find(d => ['PRE-ANALYSIS', 'PREANALYSIS', 'PRE_ANALYSIS'].includes((d.stageCode || '').toUpperCase())) ||
    signed.find(d => (d.documentCode || '').includes('PRE_ANALYSIS') || (d.documentCode || '').includes('PREANALYSIS')) ||
    null
  );
}

/** The API answers with the comparison itself or with `{comparison}`. */
const unwrap = (res: any) => (res && typeof res === 'object' && 'comparison' in res ? res.comparison : res) || null;

const MAX_POLLS = 150;

export type PaRemarksStatus = 'idle' | 'unsaved' | 'saving' | 'saved';

export function usePaComparison({a, user, onChange, notify}: {a: any; user: any; onChange: (a: any) => void; notify: (s: string, tone?: 'info' | 'error') => void}) {
  const {askPdfPassword} = useCrm();
  const preDoc = findPreAnalysisDocument(a);
  const documentCode: string = preDoc?.documentCode || 'PREANALYSIS';
  const files: any[] = preDoc?.files || [];
  const allFiles: any[] = useMemo(
    () => [...files, ...(preDoc?.historicalFiles || [])].sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || ''))),
    [preDoc?.files, preDoc?.historicalFiles],
  );
  const currentFile = files.find(f => f.isCurrent) || files[files.length - 1] || null;
  const [chosenId, setChosenId] = useState<string | null>(null);
  const activeFile = allFiles.find(f => f.id === chosenId) || currentFile;
  // a new current file (an upload) is the one on screen
  useEffect(() => setChosenId(null), [currentFile?.id]);

  // the file-type rule of the signed Pre-analysis field (else the default rule) and the upload size limit
  const uploadRules = useUploadRules(UPLOAD_DOCUMENT.SIGNED_PRE_ANALYSIS);
  const acceptAttr = uploadRules.accept;
  const acceptLabel = uploadRules.hint;
  /** Why the last chosen file was not uploaded, shown in red at the upload box. */
  const [uploadError, setUploadError] = useState('');
  /** Checks type and size before anything is sent (or asked): the message, '' when the file can go. */
  const refuseFile = (file: File) => {
    const message = uploadRules.check(file);
    setUploadError(message);
    return message;
  };

  const [comparison, setComparison] = useState<any>(null);
  const [remarks, setRemarks] = useState('');
  const [remarksStatus, setRemarksStatus] = useState<PaRemarksStatus>('idle');
  const remarksStatusRef = useRef<PaRemarksStatus>('idle');
  remarksStatusRef.current = remarksStatus;
  /** The file whose remarks are on screen: a reload of the same file must not replace what the user is typing. */
  const remarksFileRef = useRef('');
  const [scanning, setScanning] = useState(false);
  /** The scan did not finish within the polling window (5 minutes): it keeps running on the server and can be checked again. */
  const [stillReading, setStillReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const reload = useCallback(() => setReloadTick(t => t + 1), []);

  // the file on screen (a short-lived link)
  const [fileUrl, setFileUrl] = useState('');
  useEffect(() => {
    let cancelled = false;
    setFileUrl('');
    if (activeFile?.id) {
      api(`/files/${activeFile.id}/url`)
        .then(v => !cancelled && setFileUrl(v?.url || ''))
        .catch(e => !cancelled && setError(e?.message || 'Failed to load the document preview.'));
    }
    return () => {
      cancelled = true;
    };
  }, [activeFile?.id]);

  // the comparison of the file on screen, polled every 2 s (at most 150 times = 5 minutes, one timer at a time) while the server is still reading it
  useEffect(() => {
    let cancelled = false;
    let timer: any = null;
    const apply = (c: any) => {
      setComparison(c);
      if (remarksFileRef.current === (activeFile?.id || '') && remarksStatusRef.current === 'unsaved') return;
      remarksFileRef.current = activeFile?.id || '';
      setRemarks(c?.remarks || '');
      setRemarksStatus(c?.remarks ? 'saved' : 'idle');
    };
    setStillReading(false);
    if (!activeFile?.id) {
      apply(null);
      setScanning(false);
      return;
    }
    const url = `/applications/${a.id}/pre-analysis-comparison?fileId=${encodeURIComponent(activeFile.id)}`;
    api(url)
      .then(res => {
        if (cancelled) return;
        const c = unwrap(res);
        apply(c);
        if (c?.status !== 'processing') {
          setScanning(false);
          return;
        }
        setScanning(true);
        let attempts = 0;
        let inFlight = false;
        timer = setInterval(async () => {
          if (cancelled) return clearInterval(timer);
          if (inFlight) return; // a slow answer must not overlap with the next tick
          inFlight = true;
          attempts++;
          try {
            const next = unwrap(await api(url));
            if (next?.status !== 'processing') {
              clearInterval(timer);
              if (!cancelled) {
                setComparison(next);
                setScanning(false);
              }
            } else if (attempts >= MAX_POLLS) {
              clearInterval(timer);
              if (!cancelled) {
                setScanning(false);
                setStillReading(true);
              }
            }
          } catch {
            if (attempts >= MAX_POLLS) {
              clearInterval(timer);
              if (!cancelled) {
                setScanning(false);
                setStillReading(true);
              }
            }
          } finally {
            inFlight = false;
          }
        }, 2000);
      })
      .catch(() => {
        if (cancelled) return;
        apply(null);
        setScanning(false);
      });
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [a.id, activeFile?.id, reloadTick]);

  // the approval of the comparison section (like `comparisonApproval` of the FAP), the plain submit state, or the approval of the checklist document
  const sectionApproval = a.paComparisonApproval || null;
  const plainSubmit = a.paSubmit || null;

  // one row per piece (the two document panes paint from them) and one item per label for the table, the focus list and the counts
  const pieceRows = useMemo(() => buildPaRows(comparison), [comparison]);
  const rows = useMemo(() => groupPaRows(pieceRows), [pieceRows]);
  // the form frozen when the file was uploaded (`{data, names}`), which the system pane prints
  const systemForm = useMemo(() => comparison?.systemForm?.data ?? comparison?.systemForm ?? null, [comparison]);
  const systemNames = comparison?.systemForm?.names;

  const approvalStatus: string = preDoc?.approvalStatus || preDoc?.approval?.state || 'NOT_STARTED';
  const inApproval = approvalStatus === 'IN_APPROVAL';
  const mayUpload =
    hasAuthority(user, 'CRM_DOCUMENT_MANAGE') ||
    hasAuthority(user, 'CRM_APPLICATION_CREATE') ||
    hasAuthority(user, 'CRM_APPLICATION_EDIT');
  const canUpload = mayUpload && !inApproval && !a.paComparisonLocked;
  // handed in (or an earlier file): the result stays as it is
  const locked = comparison?.isCurrent === false || !!a.paComparisonLocked;
  // Re-scan OCR and remarks lock permanently for a file once that file has been submitted, even after rejection
  const reviewLocked = locked || !!a.paComparisonReviewLocked;

  async function upload(file: File) {
    if (!preDoc) {
      setError('Pre-analysis document checklist item was not found on this application.');
      return;
    }
    if (refuseFile(file)) return;
    setBusy(true);
    // the upload answers after the validation read (up to a minute or more for a scan): show the reading state meanwhile
    setScanning(true);
    setError('');
    try {
      const send = (pdfPassword?: string) => {
        const body = new FormData();
        body.append('checklistId', preDoc.id);
        body.append('documentCode', documentCode);
        body.append('file', file);
        if (pdfPassword) body.append('pdfPassword', pdfPassword);
        return api(`/applications/${a.id}/pre-analysis-document/upload`, 'POST', body);
      };
      // a password-protected signed Pre-analysis: the server asks for its password, the dialog sends the upload again with it (cancel: nothing is uploaded)
      const res = await withPdfPassword(askPdfPassword, file.name, send);
      if (res === null) {
        setScanning(false);
        return;
      }
      onChange(await api(`/applications/${a.id}`));
      notify(`Uploaded ${file.name}. The Pre-analysis document is being compared with the system data.`);
      const c = res && typeof res === 'object' ? res.comparison || res.paComparison : null;
      if (c) {
        setComparison(c);
        setScanning(c.status === 'processing');
      }
      reload();
    } catch (e: any) {
      setScanning(false);
      setUploadError(e?.message || 'Failed to upload the Pre-analysis document.');
    } finally {
      setBusy(false);
    }
  }

  async function rerun() {
    setBusy(true);
    setScanning(true);
    setError('');
    try {
      // a password-protected file is read with its password, asked for every Re-scan (it is not stored); cancel: nothing is scanned
      const res = await withPdfPassword(
        askPdfPassword,
        activeFile?.originalFileName || activeFile?.fileName || 'The Pre-analysis document',
        pdfPassword => api(`/applications/${a.id}/pre-analysis-comparison/run`, 'POST', {...(activeFile?.id ? {fileId: activeFile.id} : {}), ...(pdfPassword ? {pdfPassword} : {})}),
        !!activeFile?.passwordProtected,
      );
      if (res === null) {
        setScanning(false);
        return;
      }
      const c = unwrap(res);
      if (c) {
        setComparison(c);
        notify(
          c.status === 'processing'
            ? 'The scan is running.'
            : c.hasDifferences
              ? `Scan complete: ${plural(groupPaRows(buildPaRows(c)).filter(r => r.status === 'different').length, 'difference')} found.`
              : 'Scan complete: the signed document matches the system data.',
        );
      }
      if (!c || c.status === 'processing') reload();
      else setScanning(false);
    } catch (e: any) {
      setScanning(false);
      setError('Failed to scan the document: ' + (e?.message || ''));
    } finally {
      setBusy(false);
    }
  }

  async function saveRemarks() {
    setRemarksStatus('saving');
    try {
      await api(`/applications/${a.id}/pre-analysis-comparison/remarks`, 'POST', {remarks});
      setRemarksStatus('saved');
      notify('Pre-analysis verification remarks saved.');
      return true;
    } catch (e: any) {
      setRemarksStatus('unsaved');
      setError('Failed to save the verification remarks: ' + (e?.message || ''));
      return false;
    }
  }

  /** Hands the document in: the signed file and its comparison are locked. Without an own submit state of the application the checklist approval of the document starts. */
  async function submit(): Promise<boolean> {
    if (!preDoc) return false;
    setBusy(true);
    setError('');
    try {
      if (remarksStatus === 'unsaved' && !(await saveRemarks())) {
        return false;
      }
      if (sectionApproval) await api(`/applications/${a.id}/sections/${PA_COMPARISON_SECTION}/submit-approval`, 'POST', {});
      else if (plainSubmit) await api(`/applications/${a.id}/pre-analysis-document/submit`, 'POST', {});
      else await api(`/applications/${a.id}/documents/${preDoc.id}/submit-approval`, 'POST', {});
      onChange(await api(`/applications/${a.id}`));
      reload();
      notify('Pre-analysis document submitted');
      return true;
    } catch (e: any) {
      setError(e?.message || 'Failed to submit the Pre-analysis document.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return {
    a,
    user,
    notify,
    preDoc,
    documentCode,
    files,
    allFiles,
    currentFile,
    activeFile,
    setActiveFile: (f: any) => setChosenId(f?.id || null),
    fileUrl,
    acceptAttr,
    acceptLabel,
    uploadError,
    refuseFile,
    comparison,
    rows,
    pieceRows,
    systemForm,
    systemNames,
    remarks,
    setRemarks,
    remarksStatus,
    setRemarksStatus,
    scanning,
    stillReading,
    sectionApproval,
    plainSubmit,
    busy,
    error,
    setError,
    historyOpen,
    setHistoryOpen,
    canUpload,
    mayUpload,
    locked,
    reviewLocked,
    approvalStatus,
    inApproval,
    upload,
    rerun,
    saveRemarks,
    submit,
    reload,
  };
}

export type PaStudio = ReturnType<typeof usePaComparison>;
