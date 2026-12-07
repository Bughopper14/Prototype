/**
 * Read-only slide-over drawer displaying a stakeholder's summary info,
 * circumstancial Shares over time across approved deeds, and identity files
 * resolved from the latest approved deed.
 */
import {DocumentPreviewPanel} from '@/modules/crm/fap/legal/components/legal-editor/DocumentPreviewPanel';
import {
  canStakeholderSign,
  formatIdentityDisplay,
  formatStakeholderPct,
  isSameStakeholder,
  resolveStakeholderRole,
  stakeholderFullName,
  stakeholderSecondaryId,
  stakeholderTypeLabel,
} from '@/modules/crm/fap/legal/components/stakeholders/deed-comparison-summary';
import {date} from '@/shared/lib/format';
import {documentFileBadgeInfo, storedDocumentUrl} from '@liugong/shared';
import {X} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {createPortal} from 'react-dom';
import {deedNoLabel} from '@/modules/crm/fap/legal/lib/deed-number';

type DocCardItem = {
  key: string;
  docLabel: string;
  fileName: string;
  url: string;
  mime?: string;
};

function extractStakeholderDocs(person: any): DocCardItem[] {
  if (!person) return [];
  const docs: DocCardItem[] = [];
  const isPassportGroup = String(person?.idType || '').toUpperCase().startsWith('PASSPORT');

  const addDoc = (key: string, docLabel: string, rawUrl?: string, rawName?: string, mime?: string) => {
    const resolved = storedDocumentUrl(rawUrl) || rawUrl || '';
    if (!resolved) return;
    docs.push({
      key,
      docLabel,
      fileName: rawName || `${key}_document`,
      url: resolved,
      mime,
    });
  };

  addDoc('ktp', 'KTP', person?.ktpUrl, person?.ktpFileName, person?.ktpMime);
  addDoc('npwp', 'NPWP', person?.npwpUrl, person?.npwpFileName, person?.npwpMime);
  addDoc('passport', 'Passport', person?.passportUrl, person?.passportFileName, person?.passportMime);
  addDoc('kitas', 'KITAS', person?.kitasUrl, person?.kitasFileName, person?.kitasMime);

  if (docs.length === 0 && (person?.fileUrl || person?.document_path)) {
    addDoc(
      isPassportGroup ? 'passport' : 'ktp',
      isPassportGroup ? 'Passport' : 'KTP',
      person.fileUrl || person.document_path,
      person.file_name,
    );
  }
  return docs;
}

export function StakeholderDetailDrawer({
  person,
  deed,
  approvedDeeds,
  master,
  onClose,
}: {
  person: any;
  deed?: any;
  approvedDeeds: any[];
  master: any;
  onClose: () => void;
}) {
  const [previewDoc, setPreviewDoc] = useState<DocCardItem | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewDoc) setPreviewDoc(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, previewDoc]);

  const shareTimeline = useMemo(() => {
    if (!person) return [];
    const latestId = approvedDeeds[0]?.id;
    return approvedDeeds.flatMap(d => {
      const matched = (Array.isArray(d?.stakeholders) ? d.stakeholders : []).find((s: any) =>
        isSameStakeholder(s, person),
      );
      if (!matched) return [];
      const pct = Number(matched?.sharePercentage || 0);
      return [
        {
          deed: d,
          stake: matched,
          isCurrent: Boolean(latestId && d.id === latestId),
          pct: Number.isFinite(pct) ? pct : 0,
        },
      ];
    });
  }, [approvedDeeds, person]);

  const {docs, filesSourceDeed} = useMemo(() => {
    const withFiles = shareTimeline.find(entry => extractStakeholderDocs(entry.stake).length > 0);
    if (withFiles) {
      return {
        docs: extractStakeholderDocs(withFiles.stake),
        filesSourceDeed: withFiles.deed,
      };
    }
    return {
      docs: extractStakeholderDocs(person),
      filesSourceDeed: approvedDeeds[0] || deed || null,
    };
  }, [approvedDeeds, deed, person, shareTimeline]);

  if (!person) return null;

  const fullName = stakeholderFullName(person);
  const typeText = stakeholderTypeLabel(person);
  const resolvedRole = resolveStakeholderRole(person, master);
  const pct = Number(person?.sharePercentage || 0);
  const canSign = canStakeholderSign(person);

  const sublineParts = [
    typeText,
    resolvedRole !== '—' ? resolvedRole : '',
    pct > 0 ? `${formatStakeholderPct(pct)}% shares` : '',
  ].filter(Boolean);

  const isPassportGroup = String(person?.idType || '').toUpperCase().startsWith('PASSPORT');
  const primaryIdLabel = isPassportGroup ? 'ID number (Passport)' : 'ID number (KTP)';
  const secondaryIdLabel = isPassportGroup ? 'KITAS' : 'NPWP';
  const primaryIdValue = isPassportGroup
    ? String(person?.idNumber || '').trim() || '—'
    : formatIdentityDisplay(person?.idNumber);
  const secondaryIdValue = stakeholderSecondaryId(person) || '—';

  const pob = String(person?.placeOfBirth || person?.birthPlace || '').trim();
  const dob = person?.dateOfBirth ? date(person.dateOfBirth) : '';
  const birthSummary = [pob, dob].filter(Boolean).join(', ') || '—';

  const citizenshipText =
    String(person?.citizenship || '').toUpperCase() === 'FOREIGN' || person?.nationalityType === 'WNA'
      ? 'Foreign (WNA)'
      : 'Indonesian (WNI)';

  const signingText = canSign ? 'Can sign for the company' : 'Cannot sign for the company';

  const paidUpCap = Number(person?.depositedCapital ?? person?.shareAmount ?? person?.primaryCapital ?? 0);
  const paidUpText = paidUpCap > 0 ? `Rp ${paidUpCap.toLocaleString('id-ID')}` : '—';

  const sourceDeedNo = deed?.deedNumber || approvedDeeds[0]?.deedNumber || '—';
  const filesDifferFromDeed =
    Boolean(filesSourceDeed?.deedNumber) && Boolean(deed?.id) && filesSourceDeed.id !== deed.id;

  return createPortal(
    <>
      <div className="modal-scrim deed-approval-scrim deed-drawer-scrim" onClick={onClose}>
        <aside
          className="deed-approval-modal deed-drawer stk-detail-drawer"
          role="dialog"
          aria-modal="true"
          aria-label={`Stakeholder detail: ${fullName}`}
          onClick={e => e.stopPropagation()}
        >
          <header className="deed-drawer-head stk-drawer-head">
            <div className="deed-drawer-head-main">
              <span className="deed-drawer-eyebrow stk-drawer-eyebrow">STAKEHOLDER</span>
              <div className="deed-drawer-title-row">
                <h2>{fullName}</h2>
              </div>
            </div>
            <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </header>

          <div className="deed-drawer-body stk-drawer-body">
            <p className="stk-drawer-subline">{sublineParts.join(' \- ')}</p>

            <dl className="stk-drawer-meta-grid">
              <div>
                <dt>{primaryIdLabel}</dt>
                <dd>{primaryIdValue}</dd>
              </div>
              <div>
                <dt>{secondaryIdLabel}</dt>
                <dd>{secondaryIdValue}</dd>
              </div>
              <div>
                <dt>Place &amp; date of birth</dt>
                <dd>{birthSummary}</dd>
              </div>
              <div>
                <dt>Citizenship</dt>
                <dd>{citizenshipText}</dd>
              </div>
              <div>
                <dt>Signing rights</dt>
                <dd>{signingText}</dd>
              </div>
              <div>
                <dt>Paid-up capital</dt>
                <dd>{paidUpText}</dd>
              </div>
            </dl>

            <section className="stk-drawer-section" aria-label="Shares over time">
              <h3 className="stk-drawer-section-title">Shares over time</h3>
              {shareTimeline.length > 0 ? (
                <div className="stk-timeline-card">
                  {shareTimeline.map(item => {
                    const safePct = Math.max(0, Math.min(100, item.pct));
                    return (
                      <div className="stk-timeline-row" key={item.deed.id}>
                        <div className="stk-timeline-deed">
                          <strong>No. {item.deed.deedNumber || '—'}</strong>
                          <span>{item.deed.deedDate ? date(item.deed.deedDate) : '—'}</span>
                          {item.isCurrent && <span className="stk-timeline-badge">Current</span>}
                        </div>
                        <div className="stk-timeline-track" aria-hidden="true">
                          <div
                            className={`stk-timeline-fill${item.isCurrent ? ' is-current' : ''}`}
                            style={{width: `${safePct}%`}}
                          />
                        </div>
                        <span className={`stk-timeline-pct${item.isCurrent ? ' is-current' : ''}`}>
                          {formatStakeholderPct(item.pct)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="stk-drawer-empty">No share history recorded for this stakeholder.</div>
              )}
            </section>

            <section className="stk-drawer-section" aria-label="Files">
              <div className="stk-drawer-section-head">
                <h3 className="stk-drawer-section-title">Files</h3>
                {filesSourceDeed?.deedNumber && (
                  <span className="stk-drawer-files-source">
                    From deed No. {filesSourceDeed.deedNumber}
                    {filesSourceDeed.deedDate ? ` \- ${date(filesSourceDeed.deedDate)}` : ''}
                  </span>
                )}
              </div>

              {docs.length > 0 ? (
                <div className="stk-drawer-files-list">
                  {docs.map(doc => {
                    const badge = documentFileBadgeInfo(doc.fileName, doc.mime);
                    return (
                      <div className="deed-drawer-doc-card stk-drawer-doc-card" key={doc.key}>
                        <div className="deed-drawer-doc-left">
                          <span className={`r1-file-badge ${badge.kind}`}>{badge.label}</span>
                          <div className="deed-drawer-doc-info">
                            <strong className="deed-drawer-doc-name">{doc.fileName}</strong>
                            <span className="deed-drawer-doc-meta">
                              {doc.docLabel}
                              {filesSourceDeed?.deedNumber ? ` \- Deed ${deedNoLabel(filesSourceDeed.deedNumber)}` : ''}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="stk-drawer-file-open"
                          onClick={() => setPreviewDoc(doc)}
                        >
                          Open
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="stk-drawer-empty">
                  No identity files uploaded on deed No. {filesSourceDeed?.deedNumber || sourceDeedNo}.
                </div>
              )}
            </section>

            <div className="stk-drawer-footer-note">
              Data comes from deed No. {sourceDeedNo}.
              {filesDifferFromDeed && ` Identity files are taken from latest deed ${deedNoLabel(filesSourceDeed.deedNumber)}.`} To
              change it, add an amendment deed in Legal.
            </div>
          </div>
        </aside>
      </div>

      {previewDoc && (
        <DocumentPreviewPanel
          title={`${previewDoc.docLabel} photo`}
          fileName={previewDoc.fileName}
          mime={previewDoc.mime}
          url={previewDoc.url}
          hint="Compare the file with this stakeholder's details on the right."
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </>,
    document.body,
  );
}
