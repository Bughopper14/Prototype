/** Simple Side-by-Side Deed Viewer (Flow 3 Step 2 + A3): interactive verification checklist on left + live PDF/image preview on right. */
import {api} from '@/shared/lib/api';
import {date} from '@/shared/lib/format';
import {formatFieldDisplayValue, useMasterData} from '@/shared/master-data';
import {isImageDocumentFile, stakeholderFields} from '@liugong/shared';
import {Check, Download, ExternalLink, Loader2, X} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

const fmtPct = (v: any) => {
  const n = Number(v || 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
};

export function DeedSideBySideModal({
  deed,
  statusInfo,
  documentId,
  fileObj,
  canDecide,
  busy,
  onApprove,
  onOpenReject,
  onClose,
}: {
  deed: any;
  statusInfo: {tone: string; label: string};
  documentId: string;
  fileObj: any;
  canDecide: boolean;
  busy: boolean;
  onApprove: () => void;
  onOpenReject: () => void;
  onClose: () => void;
}) {
  const master = useMasterData();
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [previewUrl, setPreviewUrl] = useState('');
  const [directUrl, setDirectUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadErr, setLoadErr] = useState(false);
  const heldBlobRef = useRef('');

  const setBlob = useCallback((url: string) => {
    if (heldBlobRef.current) URL.revokeObjectURL(heldBlobRef.current);
    heldBlobRef.current = url;
    setPreviewUrl(url);
  }, []);

  useEffect(() => {
    let live = true;
    setLoadErr(false);
    if (!documentId) {
      setBlob('');
      setDirectUrl('');
      return;
    }
    setLoading(true);
    api(`/files/${documentId}/url`)
      .then(async res => {
        if (!live) return;
        const rawUrl = res?.url || '';
        setDirectUrl(rawUrl);
        if (!rawUrl) {
          setLoadErr(true);
          return;
        }
        const resp = await fetch(rawUrl, {credentials: 'same-origin'});
        if (!resp.ok) {
          if (live) setLoadErr(true);
          return;
        }
        const blob = await resp.blob();
        if (live) setBlob(URL.createObjectURL(blob));
      })
      .catch(() => {
        if (live) setLoadErr(true);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      if (heldBlobRef.current) {
        URL.revokeObjectURL(heldBlobRef.current);
        heldBlobRef.current = '';
      }
    };
  }, [documentId, setBlob]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onClose]);

  const posField = stakeholderFields.find(f => f.key === 'positions');
  const checkItems = useMemo(() => {
    const items: Array<{id: string; label: string; value: string}> = [
      {id: 'deedNumber', label: 'Deed number', value: deed?.deedNumber || '—'},
      {id: 'deedDate', label: 'Deed date', value: date(deed?.deedDate)},
      {id: 'skNumber', label: 'SK number', value: deed?.ministerialDecreeNumber || '—'},
      {id: 'skDate', label: 'SK date', value: date(deed?.ministerialDecreeDate)},
    ];
    const holders: any[] = Array.isArray(deed?.stakeholders) ? deed.stakeholders : [];
    holders.forEach((h, idx) => {
      const name =
        [h.firstName, h.middleName, h.lastName].filter(Boolean).join(' ') ||
        h.name ||
        `Person ${idx + 1}`;
      const role =
        (posField && h.positions ? formatFieldDisplayValue(posField, h.positions, master) : '') ||
        h.position ||
        h.role ||
        '';
      const pct = Number(h.sharePercentage || 0);
      const summary = [pct > 0 ? `${fmtPct(pct)}%` : '', role].filter(Boolean).join(', ') || '—';
      items.push({
        id: `holder-${h.id || idx}`,
        label: name,
        value: summary,
      });
    });
    return items;
  }, [deed, master, posField]);

  const checkedCount = checkItems.filter(it => Boolean(checkedIds[it.id])).length;
  const toggleItem = (id: string) =>
    setCheckedIds(prev => ({...prev, [id]: !prev[id]}));

  const typeTitle = deed?.type === 'amendment' ? 'Amendment deed' : 'Establishment deed';
  const heading = deed?.deedNumber ? `${typeTitle} No. ${deed.deedNumber}` : typeTitle;
  const fileName = fileObj?.fileName || 'Deed document';
  const isImage = isImageDocumentFile(fileName, fileObj?.mimeType);

  return createPortal(
    <div className="modal-scrim deed-sbs-scrim" onClick={() => !busy && onClose()}>
      <div
        className="deed-sbs-shell"
        role="dialog"
        aria-modal="true"
        aria-label={`Side by side - ${heading}`}
        onClick={e => e.stopPropagation()}
      >
        <header className="deed-sbs-topbar">
          <div className="deed-sbs-topbar-left">
            <button
              type="button"
              className="icon-button"
              aria-label="Close side by side"
              disabled={busy}
              onClick={onClose}
            >
              <X size={18} />
            </button>
            <strong className="deed-sbs-title">
              {canDecide ? `Review - ${heading}` : heading}
            </strong>
            <span className={`legal-status-pill ${statusInfo.tone}`}>
              <i aria-hidden="true" />
              {statusInfo.label}
            </span>
          </div>
          <div className="deed-sbs-topbar-right">
            <span className="deed-sbs-checked-count">
              {checkedCount} of {checkItems.length} checked
            </span>
            {canDecide ? (
              <>
                <button
                  type="button"
                  className="r1-btn-reject"
                  disabled={busy}
                  onClick={onOpenReject}
                >
                  Reject
                </button>
                <button
                  type="button"
                  className="r1-btn-approve"
                  disabled={busy}
                  onClick={onApprove}
                >
                  Approve
                </button>
              </>
            ) : (
              <button type="button" className="r1-btn-outline" onClick={onClose}>
                Close
              </button>
            )}
          </div>
        </header>

        <div className="deed-sbs-body">
          <aside className="deed-sbs-checklist-pane">
            <div className="deed-sbs-checklist-head">
              <h3>Check against the deed</h3>
              <p>Tick each field as you verify it against the deed file.</p>
            </div>
            <div className="deed-sbs-checklist-items">
              {checkItems.map(item => {
                const isChecked = Boolean(checkedIds[item.id]);
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    className={`deed-sbs-check-row${isChecked ? ' is-checked' : ''}`}
                    onClick={() => toggleItem(item.id)}
                  >
                    <span className={`deed-sbs-checkbox${isChecked ? ' is-checked' : ''}`}>
                      {isChecked && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className="deed-sbs-check-meta">
                      <small>{item.label}</small>
                      <strong>{item.value}</strong>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="deed-sbs-checklist-note">
              Checking a field only helps you - it&apos;s not saved as approval.
            </p>
          </aside>

          <section className="deed-sbs-viewer-pane">
            <div className="deed-sbs-viewer-bar">
              <span>{fileName}</span>
              <div className="deed-sbs-viewer-actions">
                {directUrl && (
                  <>
                    <a
                      href={directUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="deed-sbs-viewer-link"
                    >
                      <ExternalLink size={13} />
                      Open in new tab
                    </a>
                    <a
                      href={`${directUrl}${directUrl.includes('?') ? '&' : '?'}download=1`}
                      download={fileName}
                      className="deed-sbs-viewer-link"
                    >
                      <Download size={13} />
                      Download
                    </a>
                  </>
                )}
              </div>
            </div>
            <div className="deed-sbs-viewer-stage">
              {loading ? (
                <div className="deed-sbs-viewer-empty">
                  <Loader2 size={22} className="spin" />
                  <span>Loading deed file...</span>
                </div>
              ) : loadErr || !previewUrl ? (
                <div className="deed-sbs-viewer-empty">
                  <span>Could not load inline preview for this file.</span>
                  {directUrl && (
                    <a href={directUrl} target="_blank" rel="noreferrer" className="r1-btn-outline sm">
                      Open file in new tab
                    </a>
                  )}
                </div>
              ) : isImage ? (
                <div className="deed-sbs-img-scroll">
                  <img src={previewUrl} alt={fileName} />
                </div>
              ) : (
                <iframe
                  src={previewUrl}
                  title={`${heading} PDF preview`}
                  className="deed-sbs-iframe"
                />
              )}
            </div>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}
