/**
 * Read-only archive of the signed Pre-analysis document (the counterpart of FapArchiveModal): every frozen version (uploaded, submitted, approved), with its
 * signed file, who and when, the comparison rows and the frozen system document. Shape of the answer of GET applications/:id/pre-analysis-archive: the FAP archive shape
 * `{archives: [{id, statusCode, frozenAt, frozenByName, stageCode, freezeVersion, form: {data, names}, discrepancies, comparisonState, comparisonRemarks, signedFile: {name, path, ...}}]}`
 * (see '### PA archive API' in md/plans/plan-2026-12-05.md).
 */
import {Archive, Check, CheckCheck, Copy, FileText, FolderCheck, Loader2, ScanLine, ShieldCheck} from 'lucide-react';
import {useMemo, useState} from 'react';
import {renderRichHtml} from '@/modules/crm/preanalysis/components/RichHtml';
import {Modal} from '@/shared/ui/Modal';
import {PreAnalysisStaticDocument} from '@/modules/crm/preanalysis/components/preview/PreAnalysisStaticDocument';
import {buildPaRows, groupPaRows, PA_SECTIONS, type PaRow} from '@/modules/crm/preanalysis/comparison/lib/pa-comparison-rows';
import {PaStatusPill} from '@/modules/crm/preanalysis/comparison/studio/PaStatusPill';

const happened = (code?: string) => (code === 'APPROVED' ? 'Approved' : code === 'REJECTED' ? 'Rejected' : code === 'UPLOADED' ? 'Pre-analysis uploaded' : 'Submitted');
const when = (v?: string) => (v ? new Date(v).toLocaleString('en-GB') : '-');
const card = {background: '#ffffff', padding: 14, borderRadius: 8, border: '1px solid #e2e8f0'} as const;
const label = {fontSize: 11, color: '#64748b', textTransform: 'uppercase', fontWeight: 700, display: 'block'} as const;

/** The rows of one version: the stored comparison when there is one, else its list of discrepancies. */
function versionRows(v: any): PaRow[] {
  if (v?.comparison) return groupPaRows(buildPaRows(v.comparison));
  // ACCEPTED_SYSTEM = a free text that matched below 100 percent: not a difference
  const list: any[] = (Array.isArray(v?.discrepancies) ? v.discrepancies : []).filter((d: any) => d.resolution !== 'ACCEPTED_SYSTEM');
  return groupPaRows(buildPaRows({
    diffs: list.map(d => ({
      field: d.field,
      label: d.label,
      section: d.section,
      subSection: d.subSection,
      statusDetail: d.statusDetail,
      oldValue: d.systemValue ?? d.oldValue,
      newValue: d.ocrValue ?? d.newValue,
    })),
  }));
}

export function PaArchiveModal({
  application,
  archives,
  loading,
  error,
  selectedIndex,
  onSelectIndex,
  onClose,
  notify,
}: {
  application: any;
  archives: any[];
  loading: boolean;
  error?: string;
  selectedIndex: number;
  onSelectIndex: (i: number) => void;
  onClose: () => void;
  notify: (msg: string) => void;
}) {
  const current = archives[selectedIndex] || null;
  const [copied, setCopied] = useState(false);
  const [showDoc, setShowDoc] = useState(false);
  const rows = useMemo(() => versionRows(current).filter(r => r.status !== 'match'), [current]);
  const file = current?.signedFile || current?.file || null;
  const snapshot = current?.form?.data ?? null;
  const names = current?.form?.names;
  const notCompared = current?.comparisonState === 'NO_FILE' || current?.comparisonState === 'NOT_COMPARED';

  const copyPath = () => {
    if (!file?.path) return;
    navigator.clipboard?.writeText(file.path);
    setCopied(true);
    notify('Storage path copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal title="Pre-analysis Submission Archive (Read-only Records)" onClose={onClose} className="modal-fap-comparison">
      <div className="modal-body" style={{maxHeight: '80vh', overflowY: 'auto'}}>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, background: '#f1f5f9', padding: '12px 16px', borderRadius: 8, border: '1px solid #e2e8f0'}}>
          <div>
            <div style={{fontWeight: 700, fontSize: 15, color: '#002060'}}>
              {application.customer?.companyName || application.companyName || 'Application'}, {application.preAnalysisNumber || 'Pre-analysis'}
            </div>
            <div style={{fontSize: 12, color: '#64748b', marginTop: 2}}>
              Versions saved when a signed Pre-analysis document is uploaded, submitted and approved. If you replace the file before the stage is submitted, the version saved at its upload is deleted, because it was never submitted.
            </div>
          </div>
          <span className="subtle-chip" style={{background: '#ecfdf5', color: '#047857', borderColor: '#a7f3d0', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4}}>
            <ShieldCheck size={14} /> Read-only snapshot
          </span>
        </div>

        {error ? (
          <div className="error" role="alert" style={{marginBottom: 12}}>
            {error}
          </div>
        ) : loading ? (
          <div style={{padding: 40, textAlign: 'center', color: '#64748b'}}>
            <Loader2 size={24} className="spin" style={{margin: '0 auto 8px'}} />
            <div>Loading the archive...</div>
          </div>
        ) : archives.length === 0 || !current ? (
          <div style={{padding: 32, textAlign: 'center', background: '#fafafa', borderRadius: 8, border: '1px dashed #cbd5e1'}}>
            <Archive size={28} style={{color: '#94a3b8', margin: '0 auto 8px'}} />
            <h4 style={{margin: '0 0 4px', color: '#334155'}}>No saved versions yet for this application</h4>
            <p style={{margin: 0, fontSize: 13, color: '#64748b'}}>
              A version of the Pre-analysis data and its comparison with the signed document is saved when the signed document is uploaded, submitted and approved.
            </p>
          </div>
        ) : (
          <div style={{display: 'flex', flexDirection: 'column', gap: 16}}>
            {archives.length > 1 && (
              <div style={{display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', padding: '8px 12px', borderRadius: 6, border: '1px solid #e2e8f0'}}>
                <span style={{fontSize: 12, fontWeight: 700, color: '#475569'}}>Select Version:</span>
                <select name="archiveVersion" aria-label="Select version"
                  value={selectedIndex}
                  onChange={e => onSelectIndex(Number(e.target.value))}
                  style={{padding: '4px 8px', fontSize: 13, borderRadius: 4, border: '1px solid #cbd5e1'}}
                >
                  {archives.map((arc, idx) => (
                    <option key={arc.id || idx} value={idx}>
                      Version #{archives.length - idx} - {happened(arc.statusCode)} {when(arc.frozenAt)} by {arc.frozenByName || '-'}
                      {typeof arc.differenceCount === 'number' ? ` (${arc.differenceCount} differences)` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div style={{...card, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, padding: 12}}>
              <div>
                <span style={label}>{happened(current.statusCode)} At</span>
                <strong style={{fontSize: 13, color: '#0f172a'}}>{when(current.frozenAt)}</strong>
              </div>
              <div>
                <span style={label}>{happened(current.statusCode)} By</span>
                <strong style={{fontSize: 13, color: '#0f172a'}}>{current.frozenByName || '-'}</strong>
              </div>
              <div>
                <span style={label}>Target Stage</span>
                <strong style={{fontSize: 13, color: '#047857'}}>{current.stageCode || '-'}</strong>
              </div>
              <div>
                <span style={label}>Archive Reference</span>
                <strong style={{fontSize: 13, color: '#0f172a'}}>{current.freezeVersion ? `Version v${current.freezeVersion}` : current.version ? `v${current.version}` : 'Archive'}</strong>
                {current.id && <span style={{fontSize: 10, color: '#94a3b8', display: 'block', fontFamily: 'monospace'}}>Ref #{String(current.id).slice(0, 8)}</span>}
              </div>
            </div>

            <div style={{...card, background: '#f8fafc'}}>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8}}>
                <div style={{display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13, color: '#002060'}}>
                  <FolderCheck size={16} />
                  <span>Signed Pre-analysis file of this version</span>
                </div>
                {file?.path && (
                  <button type="button" className="button small" style={{fontSize: 11, padding: '3px 8px', display: 'inline-flex', alignItems: 'center', gap: 4}} onClick={copyPath}>
                    {copied ? <Check size={12} style={{color: '#10b981'}} /> : <Copy size={12} />}
                    <span>{copied ? 'Copied!' : 'Copy Path'}</span>
                  </button>
                )}
              </div>
              <div style={{background: '#ffffff', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12, fontFamily: 'monospace', wordBreak: 'break-all', color: file?.path ? '#0f172a' : '#94a3b8'}}>
                {file?.path || 'No signed Pre-analysis file was uploaded for this version.'}
              </div>
              {file?.name && (
                <div style={{marginTop: 6, fontSize: 11, color: '#64748b'}}>
                  File name: <strong>{file.name}</strong>
                </div>
              )}
            </div>

            <div style={{background: '#fefce8', padding: 14, borderRadius: 8, border: '1px solid #fef08a'}}>
              <div style={{fontWeight: 700, fontSize: 13, color: '#854d0e', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6}}>
                <FileText size={16} />
                <span>Verification remarks of the document comparison</span>
              </div>
              <div style={{fontSize: 13, color: '#713f12', background: '#ffffff', padding: '10px 12px', borderRadius: 6, border: '1px solid #fef08a', minHeight: 40}}>
                {renderRichHtml(current.comparisonRemarks || current.remarks || current.comparison?.remarks) || <em>No remarks were written for this version.</em>}
              </div>
            </div>

            <div style={card}>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10}}>
                <div style={{fontWeight: 700, fontSize: 13, color: '#002060', display: 'flex', alignItems: 'center', gap: 6}}>
                  <ScanLine size={16} />
                  <span>System Pre-analysis vs signed document (OCR)</span>
                </div>
                <span className="subtle-chip" style={{fontSize: 11}}>
                  {notCompared ? 'Not compared' : rows.length === 0 ? 'No differences' : `${rows.length} field(s) differ`}
                </span>
              </div>
              {notCompared ? (
                <div style={{padding: 16, background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', color: '#475569', fontSize: 13}}>
                  {current.comparisonState === 'NO_FILE' ? 'No signed Pre-analysis was uploaded for this version, so nothing was compared.' : 'The signed file of this version has no comparison result.'}
                </div>
              ) : rows.length === 0 ? (
                <div style={{padding: 16, background: '#ecfdf5', borderRadius: 6, border: '1px solid #a7f3d0', color: '#065f46', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8}}>
                  <CheckCheck size={18} style={{color: '#059669'}} />
                  <span>Every field that was compared matches the signed document.</span>
                </div>
              ) : (
                <div style={{overflowX: 'auto'}}>
                  <table style={{width: '100%', borderCollapse: 'collapse', fontSize: 12}}>
                    <thead>
                      <tr style={{background: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left'}}>
                        <th style={{padding: '8px 10px', color: '#475569', fontWeight: 700}}>Section</th>
                        <th style={{padding: '8px 10px', color: '#475569', fontWeight: 700}}>Field Name</th>
                        <th style={{padding: '8px 10px', color: '#002060', fontWeight: 700}}>System Pre-analysis</th>
                        <th style={{padding: '8px 10px', color: '#b45309', fontWeight: 700}}>Scanned Document (OCR)</th>
                        <th style={{padding: '8px 10px', color: '#475569', fontWeight: 700, width: 150}}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(r => (
                        <tr key={r.field} style={{borderBottom: '1px solid #e2e8f0'}}>
                          <td style={{padding: '8px 10px', color: '#64748b'}}>{PA_SECTIONS.find(s => s.id === r.sectionId)?.shortLabel}</td>
                          <td style={{padding: '8px 10px', fontWeight: 700, color: '#334155'}}>{r.label}</td>
                          <td style={{padding: '8px 10px', color: '#0f172a', background: '#f8fafc'}}>{r.systemValue || '-'}</td>
                          <td style={{padding: '8px 10px', color: '#b45309', background: '#fffbeb', fontWeight: 500}}>{r.ocrValue || '- (empty in the document)'}</td>
                          <td style={{padding: '8px 10px'}}>
                            <PaStatusPill row={r} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div style={{background: '#f8fafc', padding: 14, borderRadius: 8, border: '1px solid #e2e8f0'}}>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                <span style={{fontWeight: 700, fontSize: 13, color: '#334155'}}>Pre-analysis document of this version (system data, frozen)</span>
                <button type="button" className="button small" style={{fontSize: 11}} onClick={() => setShowDoc(s => !s)} disabled={!snapshot}>
                  {showDoc ? 'Hide document' : 'View document'}
                </button>
              </div>
              {showDoc && snapshot && (
                <div style={{marginTop: 10, maxHeight: 520, overflow: 'auto', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 6}} data-pa-scroll>
                  <PreAnalysisStaticDocument data={snapshot} names={names} zoom={0.6} tone="system" scroll={false} />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="modal-actions">
        <button type="button" className="button primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
