import {DeedApprovalActions} from '@/modules/crm/fap/legal/components/deed-approval/DeedApprovalActions';
import {DeedApprovalDocument} from '@/modules/crm/fap/legal/components/deed-approval/DeedApprovalDocument';
import {DeedApprovalHeader, getDrawerDeedStatusInfo} from '@/modules/crm/fap/legal/components/deed-approval/DeedApprovalHeader';
import {DeedApprovalHistory} from '@/modules/crm/fap/legal/components/deed-approval/DeedApprovalHistory';
import {DeedApprovalPersonView} from '@/modules/crm/fap/legal/components/deed-approval/DeedApprovalPersonView';
import {DeedApprovalShareholders} from '@/modules/crm/fap/legal/components/deed-approval/DeedApprovalShareholders';
import {DeedApprovalSummary} from '@/modules/crm/fap/legal/components/deed-approval/DeedApprovalSummary';
import {DeedRejectModal} from '@/modules/crm/fap/legal/components/deed-approval/DeedRejectModal';
import {DeedSideBySideModal} from '@/modules/crm/fap/legal/components/deed-approval/DeedSideBySideModal';
import {getDeedRejectionDetails, isDeedReopened} from '@/modules/crm/fap/legal/lib/deed-approver-labels';
import {api} from '@/shared/lib/api';
import {checkIsAdmin, hasAuthority} from '@/shared/lib/auth';
import {useMasterData} from '@/shared/master-data';
import {
  DEED_EDIT_AUTHORITY,
  DEED_SECTION,
  deedApprovalStatus,
  deedBaseline,
} from '@liugong/shared';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {DeedComparison} from './DeedComparison';

function fmtSubmittedAt(raw: any): string {
  if (!raw) return '';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Bangkok',
  });
}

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
  const deed = application.legal?.deeds?.find((d: any) => d.id === deedId);
  const status = deedApprovalStatus(deed);
  const reopened = isDeedReopened(application, deed);
  const checklist = (application.documentChecks || []).find((d: any) => d.documentCode === 'DEED');
  const files: any[] = checklist?.files || [];

  const resolvedInitialDocId =
    deed?.documentId ||
    deed?.approval?.documentId ||
    (files.length === 1 ? files[0].id : '');

  const [documentId, setDocumentId] = useState<string>(resolvedInitialDocId);
  const [selectedPersonIdx, setSelectedPersonIdx] = useState<number | null>(null);
  const [sideBySideOpen, setSideBySideOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDocumentId(
      deed?.documentId ||
        deed?.approval?.documentId ||
        (files.length === 1 ? files[0].id : ''),
    );
    setSelectedPersonIdx(null);
    setSideBySideOpen(false);
    setRejectModalOpen(false);
    setError('');
  }, [deedId, deed?.documentId, deed?.approval?.documentId, files.length]);

  const holders: any[] = deed?.stakeholders || [];
  const selectedPerson = selectedPersonIdx !== null ? holders[selectedPersonIdx] || null : null;
  const selectedPersonName = selectedPerson
    ? [selectedPerson.firstName, selectedPerson.middleName, selectedPerson.lastName].filter(Boolean).join(' ') ||
      selectedPerson.name ||
      'Stakeholder'
    : null;

  const masterApproves = ((application.approvalPlaces || []) as any[]).some(
    p => p.scope === 'SECTION' && p.sectionCode === DEED_SECTION,
  );
  const isDraftOrRejected = ['NOT_STARTED', 'REJECTED'].includes(status) || reopened;
  const canEdit =
    !application.fapStageApproved &&
    (checkIsAdmin(user) || hasAuthority(user, DEED_EDIT_AUTHORITY)) &&
    isDraftOrRejected;
  const canSubmit =
    !application.fapStageApproved &&
    isDraftOrRejected &&
    (masterApproves
      ? checkIsAdmin(user) || hasAuthority(user, 'CRM_WORKFLOW_SUBMIT')
      : checkIsAdmin(user) || hasAuthority(user, DEED_EDIT_AUTHORITY));

  const round = ((application.approval?.current || []) as any[]).find(
    c => c.scope === 'SECTION' && c.sectionCode === DEED_SECTION && c.subjectId === deedId,
  );
  const actable: any[] = masterApproves ? (round?.steps || []).filter((s: any) => s.canAct) : [];
  const canDecide = actable.length > 0;

  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && !sideBySideOpen && !rejectModalOpen) {
        if (selectedPersonIdx !== null) {
          setSelectedPersonIdx(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [busy, sideBySideOpen, rejectModalOpen, selectedPersonIdx, onClose]);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const updated = masterApproves
        ? await api(
            `/applications/${application.id}/sections/${encodeURIComponent(DEED_SECTION)}/rows/${encodeURIComponent(deedId)}/submit-approval`,
            'POST',
            {},
          )
        : await api(`/applications/${application.id}/deeds/${deedId}/approval`, 'POST', {
            action: 'SUBMIT',
            revision: deed?.approval?.revision || 1,
          });
      onUpdated(updated);
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function decide(decision: 'APPROVED' | 'REJECTED', remarks?: string) {
    if (!actable[0]) return;
    setBusy(true);
    setError('');
    try {
      await api(`/applications/${application.id}/approvals/${actable[0].id}/decision`, 'POST', {
        decision,
        remarks: remarks?.trim() || undefined,
      });
      const updated = await api(`/applications/${application.id}`);
      onUpdated(updated);
      setRejectModalOpen(false);
      setSideBySideOpen(false);
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!hidden) return;
    document.body.classList.add('deed-edit-over-approval');
    return () => document.body.classList.remove('deed-edit-over-approval');
  }, [hidden]);

  if (!deed) return null;

  const statusInfo = getDrawerDeedStatusInfo(application, deed);
  const rejectDetails = getDeedRejectionDetails(application, deed);
  const fileObj = documentId ? files.find((f: any) => f.id === documentId) : null;
  const baseline = deed.type === 'amendment' ? deedBaseline(application.legal, deed) : null;
  const submittedBy = round?.startedBy || deed.approval?.submittedBy || '';
  const submittedAtText = fmtSubmittedAt(deed.approval?.submittedAt || deed.updatedAt);

  return createPortal(
    <>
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
          <DeedApprovalHeader
            application={application}
            deed={deed}
            canDecide={canDecide}
            personName={selectedPersonName}
            busy={busy}
            onClose={onClose}
          />
          <div className="deed-drawer-body">
            {selectedPerson ? (
              <DeedApprovalPersonView
                person={selectedPerson}
                isApprovedLocked={status === 'APPROVED' && !reopened}
                onBack={() => setSelectedPersonIdx(null)}
              />
            ) : (
              <>
                {(status === 'IN_APPROVAL' || canDecide) && !reopened && (
                  <div className="deed-review-submitted-banner" role="status">
                    <strong>
                      Submitted{submittedBy ? ` by ${submittedBy}` : ''}
                      {submittedAtText ? `, ${submittedAtText}` : ''}
                    </strong>
                    <span>
                      {deed.type === 'amendment' && baseline?.deedNumber
                        ? `Only the changes vs the current deed (No. ${baseline.deedNumber}) are shown.`
                        : 'Check the details against the deed file.'}
                    </span>
                  </div>
                )}

                {rejectDetails && (
                  <div className="deed-rejected-banner" role="alert">
                    <strong>{rejectDetails.headline}</strong>
                    {rejectDetails.remarks && <p className="deed-rejected-reason">&ldquo;{rejectDetails.remarks}&rdquo;</p>}
                    <span>Fix the deed in Drafts and send again.</span>
                  </div>
                )}

                {error && !rejectModalOpen && (
                  <div className="error" role="alert">
                    {error}
                  </div>
                )}

                <DeedApprovalSummary deed={deed} master={master} />

                {canDecide && deed.type === 'amendment' && baseline ? (
                  <>
                    <DeedComparison
                      legal={application.legal}
                      deed={deed}
                      hasDeedFile={Boolean(documentId)}
                      onOpenSideBySide={() => setSideBySideOpen(true)}
                    />
                    {holders.length > 0 && (
                      <details className="deed-drawer-compare-details">
                        <summary>View all {holders.length} people on this deed</summary>
                        <div style={{marginTop: 10}}>
                          <DeedApprovalShareholders
                            holders={holders}
                            onSelectPerson={idx => setSelectedPersonIdx(idx)}
                          />
                        </div>
                      </details>
                    )}
                  </>
                ) : (
                  <>
                    <DeedApprovalDocument
                      deed={deed}
                      canDecide={canDecide}
                      documentId={documentId}
                      files={files}
                      onOpenSideBySide={() => setSideBySideOpen(true)}
                    />

                    <DeedApprovalShareholders
                      holders={holders}
                      onSelectPerson={idx => setSelectedPersonIdx(idx)}
                    />

                    {status === 'APPROVED' && !reopened && (
                      <div className="deed-drawer-locked-box">
                        <strong>Approved deeds are locked</strong>
                        <p>To change owners or board, add an amendment deed - people are copied over.</p>
                      </div>
                    )}

                    {deed.type === 'amendment' && baseline && (
                      <details className="deed-drawer-compare-details">
                        <summary>
                          What this deed changed vs No. {baseline.deedNumber || 'earlier deed'}
                        </summary>
                        <div style={{marginTop: 10}}>
                          <DeedComparison
                            legal={application.legal}
                            deed={deed}
                            hasDeedFile={false}
                          />
                        </div>
                      </details>
                    )}
                  </>
                )}

                <DeedApprovalHistory deed={deed} />
              </>
            )}
          </div>
          <DeedApprovalActions
            status={status}
            personSelected={Boolean(selectedPerson)}
            canEdit={canEdit}
            canSubmit={canSubmit}
            canDecide={canDecide}
            masterApproves={masterApproves}
            stepName={actable.length > 1 ? actable[0].name : undefined}
            onApprove={() => decide('APPROVED')}
            onOpenReject={() => {
              setError('');
              setRejectModalOpen(true);
            }}
            busy={busy}
            onClose={onClose}
            onEdit={onEdit}
            onSubmit={submit}
          />
        </aside>
      </div>

      {sideBySideOpen && documentId && (
        <DeedSideBySideModal
          deed={deed}
          statusInfo={statusInfo}
          documentId={documentId}
          fileObj={fileObj}
          canDecide={canDecide}
          busy={busy}
          onApprove={() => decide('APPROVED')}
          onOpenReject={() => {
            setError('');
            setRejectModalOpen(true);
          }}
          onClose={() => setSideBySideOpen(false)}
        />
      )}

      {rejectModalOpen && (
        <DeedRejectModal
          application={application}
          deed={{
            ...deed,
            approval: {...(deed.approval || {}), submittedBy},
          }}
          busy={busy}
          error={error}
          onConfirm={remarks => decide('REJECTED', remarks)}
          onClose={() => setRejectModalOpen(false)}
        />
      )}
    </>,
    document.body,
  );
}
