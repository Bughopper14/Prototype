import {api} from '@/shared/lib/api';
import {DeedApprovalActions} from '@/features/legal/components/deed-approval/DeedApprovalActions';
import {DeedApprovalHistory} from '@/features/legal/components/deed-approval/DeedApprovalHistory';
import {DeedApprovalComments} from '@/features/legal/components/deed-approval/DeedApprovalComments';
import {DeedApprovalShareholders} from '@/features/legal/components/deed-approval/DeedApprovalShareholders';
import {DeedApprovalDocument} from '@/features/legal/components/deed-approval/DeedApprovalDocument';
import {DeedApprovalSummary} from '@/features/legal/components/deed-approval/DeedApprovalSummary';
import {DeedApprovalHeader} from '@/features/legal/components/deed-approval/DeedApprovalHeader';
import {formatFieldDisplayValue, useMasterData} from '@/shared/master-data';
import {
  DEED_EDIT_AUTHORITY,
  DEED_SECTION,
  deedApprovalStatus,
  stakeholderFields,
} from '@liugong/shared';
import {checkIsAdmin, hasAuthority} from '@/shared/lib/auth';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {DeedComparison} from './DeedComparison';
export function DeedApprovalDialog({
  application,
  user,
  deedId,
  onClose,
  onEdit,
  hidden = false,
  onUpdated,
}: {
  /** Kept mounted but not shown while the deed editor is open on top of it. */
  hidden?: boolean;
  application: any;
  user: any;
  deedId: string;
  onClose: () => void;
  /** Close this dialog and open the deed (or its stakeholders) in the Legal editor. */
  onEdit?: (what: 'deed' | 'stakeholders') => void;
  onUpdated: (a: any) => void;
}) {
  const master = useMasterData();
  const deed = application.legal?.deeds?.find((d: any) => d.id === deedId),
    status = deedApprovalStatus(deed),
    checklist = application.documentChecks.find((d: any) => d.documentCode === 'DEED'),
    files = checklist?.files || [];
  const [documentId, setDocumentId] = useState(deed?.approval?.documentId || ''),
    [url, setUrl] = useState(''),
    [error, setError] = useState(''),
    [comments, setComments] = useState(''),
    [openRows, setOpenRows] = useState<Record<number, boolean>>({}),
    [busy, setBusy] = useState(false);
  const holders: any[] = deed?.stakeholders || [];
  // Every stored field of a stakeholder that has a value, labelled the way the stakeholder form labels it.
  const detailRows = (r: any) =>
    stakeholderFields
      .map(f => {
        const raw = r[f.key] ?? (f.key === 'cityRegency' ? r.city : undefined);
        const shown = formatFieldDisplayValue(f, raw, master);
        return shown ? ([f.label, shown] as const) : null;
      })
      .filter(Boolean) as (readonly [string, string])[];
  // Who approves a deed is only the approval of the deed section in the workflow; without it the deed is just submitted here.
  const masterApproves = ((application.approvalPlaces || []) as any[]).some(p => p.scope === 'SECTION' && p.sectionCode === DEED_SECTION);
  const canSubmit =
    (checkIsAdmin(user) || hasAuthority(user, DEED_EDIT_AUTHORITY)) && ['NOT_STARTED', 'REJECTED'].includes(status);
  // The approval of this deed in the workflow is decided right here: the steps of its round that this person may decide (the same ones the Legal tab offered a "Review & decide" button for)
  const round = ((application.approval?.current || []) as any[]).find(c => c.scope === 'SECTION' && c.sectionCode === DEED_SECTION && c.subjectId === deedId);
  const actable: any[] = masterApproves ? (round?.steps || []).filter((s: any) => s.canAct) : [];
  const canDecide = actable.length > 0;
  useEffect(() => {
    let live = true;
    setUrl('');
    if (documentId)
      api(`/files/${documentId}/url`)
        .then(v => {
          if (live) setUrl(v.url);
        })
        .catch(e => {
          if (live) setError(e.message);
        });
    return () => {
      live = false;
    };
  }, [documentId]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [busy, onClose]);
  async function submit() {
    setBusy(true);
    setError('');
    try {
      const a = await api(`/applications/${application.id}/deeds/${deedId}/approval`, 'POST', {
        action: 'SUBMIT',
        revision: deed?.approval?.revision || 1,
      });
      onUpdated(a);
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  // One decision per click, on one step (as on the Approvals tab): a rejection ends the round, so a second step could not be decided anyway.
  async function decide(decision: 'APPROVED' | 'REJECTED') {
    setBusy(true);
    setError('');
    try {
      await api(`/applications/${application.id}/approvals/${actable[0].id}/decision`, 'POST', {decision, remarks: comments.trim() || undefined});
      onUpdated(await api(`/applications/${application.id}`));
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  // The editor opened from here borrows this dialog's backdrop (see .deed-edit-over-approval in the CSS)
  useEffect(() => {
    if (!hidden) return;
    document.body.classList.add('deed-edit-over-approval');
    return () => document.body.classList.remove('deed-edit-over-approval');
  }, [hidden]);
  if (!deed) return null;
  return createPortal(
    <div
      className={'modal-scrim deed-approval-scrim deed-drawer-scrim' + (hidden ? ' is-hidden' : '')}
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <aside
        className="deed-approval-modal deed-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Deed detail"
        onClick={e => e.stopPropagation()}
      >
        <DeedApprovalHeader application={application} deed={deed} busy={busy} onClose={onClose} />
        <div className="deed-drawer-body">
          {status === 'REJECTED' && deed.approval?.remarks && (
            <div className="error">
              <b>Rejected: </b>
              {deed.approval.remarks}
            </div>
          )}
          <DeedApprovalSummary deed={deed} master={master} />
          {deed.type === 'amendment' && <DeedComparison legal={application.legal} deed={deed} />}
          <DeedApprovalDocument
            application={application}
            canSubmit={canSubmit}
            busy={busy}
            documentId={documentId}
            setDocumentId={setDocumentId}
            url={url}
            files={files}
            setError={setError}
            setBusy={setBusy}
            checklist={checklist}
            onUpdated={onUpdated}
          />
          <DeedApprovalShareholders
            openRows={openRows}
            setOpenRows={setOpenRows}
            detailRows={detailRows}
            holders={holders}
          />
          {status === 'APPROVED' && (
            <div className="deed-drawer-locked-box">
              <strong>Approved deeds are locked</strong>
              <p>To change owners or board, add an amendment deed — people are copied over.</p>
            </div>
          )}
          <DeedApprovalComments
            canDecide={canDecide}
            error={error}
            comments={comments}
            setComments={setComments}
          />
          <DeedApprovalHistory deed={deed} />
        </div>
        <DeedApprovalActions
          status={status}
          canSubmit={canSubmit}
          canDecide={canDecide}
          stepName={actable.length > 1 ? actable[0].name : undefined}
          onDecide={decide}
          submitHere={!masterApproves}
          busy={busy}
          comments={comments}
          onClose={onClose}
          onEdit={onEdit}
          onSubmit={submit}
        />
      </aside>
    </div>,
    document.body,
  );
}
