/** "Are you sure?" before a document is submitted: what is sent, who approves it level by level, and what gets locked. */
import {whoOf} from '@/modules/crm/applications/components/workspace/approval-shared';
import {approvalLevels} from '@/modules/crm/documents/components/checklist/ApprovalStepper';
import {AlertTriangle, Loader2, Send, X} from 'lucide-react';
import {useEffect} from 'react';
import {createPortal} from 'react-dom';

export function SubmitApprovalConfirmModal({
  title,
  documentName,
  files,
  steps,
  locks = 'the file',
  onClose,
  onConfirm,
  busy = false,
}: {
  title: string;
  documentName: string;
  /** The names of the files that are sent. */
  files: string[];
  /** The approval steps that start with this submit; empty when the workflow has none for it. */
  steps: any[];
  /** What cannot be changed once submitted. */
  locks?: string;
  onClose: () => void;
  onConfirm: () => void;
  busy?: boolean;
}) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busy, onClose]);

  const levels = approvalLevels(steps);

  return createPortal(
    <div className="doc-confirm-backdrop" onClick={!busy ? onClose : undefined}>
      <div className="doc-confirm-dialog" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <button type="button" className="doc-confirm-close" onClick={onClose} disabled={busy} aria-label="Close">
          <X size={16} />
        </button>

        <div className="doc-confirm-body">
          <div className="doc-confirm-icon-bubble">
            <Send size={22} className="text-primary" />
          </div>
          <h3 className="doc-confirm-title">{title}</h3>
          <p className="doc-confirm-desc">Are you sure you want to submit this document?</p>

          <div className="doc-confirm-item-card">
            <div className="doc-confirm-item-top">
              <strong className="doc-confirm-name">{documentName}</strong>
            </div>
            <div className="doc-confirm-item-sub">
              <span>{files.join(', ')}</span>
            </div>
          </div>

          <div className="doc-confirm-levels">
            <span className="doc-confirm-levels-title">Approval steps</span>
            {levels.length ? (
              <ol>
                {levels.map((level, i) => (
                  <li key={level.order}>
                    <span className="doc-confirm-level-no">{i + 1}</span>
                    <div>
                      <strong>{level.items.map(whoOf).join(' and ')}</strong>
                      <small>
                        {level.items.length > 1 ? 'All of them must approve' : 'Must approve'}
                        {i > 0 ? `, after step ${i}` : ', asked first'}
                      </small>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p>No approval in this workflow: the document is marked as Submitted.</p>
            )}
          </div>

          <p className="doc-confirm-note">
            <AlertTriangle size={13} style={{flexShrink: 0, marginTop: '2px'}} />
            <span>
              Once submitted, {locks} cannot be edited or deleted.{' '}
              {levels.length
                ? 'To make changes, upload a new file after it is approved or rejected.'
                : 'To make changes, upload a new file or wait until the stage is rejected.'}
            </span>
          </p>

          <div className="doc-confirm-actions">
            <button type="button" className="button doc-confirm-btn-cancel" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="button primary doc-confirm-btn-submit" disabled={busy} onClick={onConfirm}>
              {busy ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
              <span>{busy ? 'Submitting...' : 'Yes, submit'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
