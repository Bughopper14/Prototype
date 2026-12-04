/** In-drawer Stakeholder detail view ("PERSON ON DEED", Flow 1 Step 3 - no extra modal). */
import {DocumentPreviewPanel} from '@/modules/crm/fap/legal/components/legal-editor/DocumentPreviewPanel';
import {date} from '@/shared/lib/format';
import {formatFieldDisplayValue, useMasterData} from '@/shared/master-data';
import {documentFileBadgeInfo, label, stakeholderFields, storedDocumentUrl} from '@liugong/shared';
import {ChevronLeft} from 'lucide-react';
import {useState} from 'react';

const fmtPct = (v: any) => {
  const n = Number(v || 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
};

const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0] || '?').slice(0, 2).toUpperCase();
};

function isPdfUrl(url: string, fileName?: string, mime?: string) {
  return (
    Boolean(mime?.includes('pdf')) ||
    /\.pdf(\?|#|$)/i.test(String(url || '')) ||
    String(fileName || '').toLowerCase().endsWith('.pdf') ||
    String(url || '').startsWith('data:application/pdf')
  );
}

type DocCardItem = {
  key: string;
  docLabel: string;
  fileName: string;
  url: string;
  mime?: string;
};

export function DeedApprovalPersonView({
  person,
  isApprovedLocked,
  onBack,
}: {
  person: any;
  isApprovedLocked: boolean;
  onBack: () => void;
}) {
  const master = useMasterData();
  const [previewDoc, setPreviewDoc] = useState<DocCardItem | null>(null);

  const fullName =
    [person?.firstName, person?.middleName, person?.lastName].filter(Boolean).join(' ') ||
    person?.name ||
    'Stakeholder';
  const pct = Number(person?.sharePercentage || 0);
  const typeText = person?.stakeholderType === 'CORPORATE' ? 'Corporate' : 'Individual';

  const posField = stakeholderFields.find(f => f.key === 'positions');
  const resolvedRole =
    (posField && person?.positions ? formatFieldDisplayValue(posField, person.positions, master) : '') ||
    person?.position ||
    person?.role ||
    (person?.representativeType ? label(person.representativeType) : '');
  const canSign = String(person?.signatory || '').toUpperCase() === 'YES';

  const subtitleParts = [
    typeText,
    resolvedRole,
    canSign ? 'can sign for the company' : '',
  ].filter(Boolean);

  const isPassportGroup = String(person?.idType || '').toUpperCase().startsWith('PASSPORT');
  const primaryIdLabel = isPassportGroup ? 'ID number (Passport)' : 'ID number (KTP)';
  const secondaryIdLabel = isPassportGroup ? 'KITAS number' : 'NPWP number';
  const citizenshipText =
    String(person?.citizenship || '').toUpperCase() === 'FOREIGN' || person?.nationalityType === 'WNA'
      ? 'Foreign (WNA)'
      : 'Indonesian (WNI)';

  const depositedCap = Number(person?.depositedCapital ?? person?.primaryCapital ?? person?.shareAmount ?? 0);
  const capitalText = depositedCap > 0 ? `Rp ${depositedCap.toLocaleString('id-ID')}` : '—';

  const coreCells: Array<{label: string; value: string}> = [
    {label: primaryIdLabel, value: String(person?.idNumber || '').trim() || '—'},
    {label: 'Citizenship', value: citizenshipText},
    {label: 'Place of birth', value: String(person?.placeOfBirth || person?.birthPlace || '').trim() || '—'},
    {label: 'Date of birth', value: person?.dateOfBirth ? date(person.dateOfBirth) : '—'},
    {label: 'Role', value: resolvedRole || '—'},
    {label: 'Paid-up capital', value: capitalText},
  ];

  if (person?.idNumberSecondary) {
    coreCells.push({label: secondaryIdLabel, value: String(person.idNumberSecondary)});
  }
  if (person?.maritalStatus) {
    coreCells.push({label: 'Marital status', value: label(person.maritalStatus)});
  }
  if (person?.email) {
    coreCells.push({label: 'Email', value: String(person.email)});
  }
  if (person?.mobilePhone) {
    coreCells.push({label: 'Mobile phone', value: String(person.mobilePhone)});
  }
  if (person?.address) {
    coreCells.push({label: 'Address', value: String(person.address)});
  }

  const docs: DocCardItem[] = [];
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

  return (
    <div className="deed-person-view">
      <button type="button" className="deed-back-link" onClick={onBack}>
        <ChevronLeft size={14} />
        Back to deed
      </button>

      <div className="deed-person-view-hero">
        <span className="deed-holder-avatar">{initialsOf(fullName)}</span>
        <div className="deed-holder-meta">
          <strong>{fullName}</strong>
          <small>{subtitleParts.join(', ')}</small>
        </div>
        <span className="deed-holder-right">
          <b>{pct > 0 ? `${fmtPct(pct)}%` : resolvedRole || '—'}</b>
        </span>
      </div>

      <dl className="deed-person-view-grid">
        {coreCells.map(cell => (
          <div key={cell.label} className={cell.label === 'Address' ? 'is-wide' : undefined}>
            <dt>{cell.label}</dt>
            <dd>{cell.value}</dd>
          </div>
        ))}
      </dl>

      {docs.length > 0 && (
        <div className="deed-person-view-docs">
          {docs.map(doc => {
            const badge = documentFileBadgeInfo(doc.fileName, doc.mime);
            return (
              <div className="deed-drawer-doc-card" key={doc.key}>
                <div className="deed-drawer-doc-left">
                  <span className={`r1-file-badge ${badge.kind}`}>{badge.label}</span>
                  <div className="deed-drawer-doc-info">
                    <strong className="deed-drawer-doc-name">{doc.fileName}</strong>
                    <span className="deed-drawer-doc-meta">{doc.docLabel}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="deed-drawer-doc-open"
                  onClick={() => setPreviewDoc(doc)}
                >
                  Open
                </button>
              </div>
            );
          })}
        </div>
      )}

      {isApprovedLocked && (
        <div className="deed-drawer-locked-box">
          <strong>Approved deeds are locked</strong>
          <p>To change owners or board, add an amendment deed - people are copied over.</p>
        </div>
      )}

      {previewDoc && (
        <DocumentPreviewPanel
          title={`${previewDoc.docLabel} photo`}
          fileName={previewDoc.fileName}
          mime={previewDoc.mime}
          url={previewDoc.url}
          hint="Compare the photo with this person's details on the right."
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
}
