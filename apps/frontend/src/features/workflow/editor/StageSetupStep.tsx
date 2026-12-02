/** Step 3 (A6–A8): Set up each stage — 3 questions (required form fields + section approvals, documents, stage approver). */
import {CheckCircle2, ChevronDown, ChevronRight, Plus, ShieldCheck, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {Catalog, CatalogField, Definition, DocRule, FieldRule} from '../api';
import {
  approvalOf,
  approvalSummary,
  canHaveApproval,
  docName,
  documentsOf,
  formName,
  orderedStages,
  plural,
  requiredCount,
  stageDone,
  teamName,
  type ApprovalTarget,
} from '../model';
import {DocumentsModal} from './DocumentsModal';

export function StageSetupStep({
  def,
  catalog,
  canEdit,
  selectedStageKey,
  onSelectStage,
  onChange,
  onPickApproval,
}: {
  def: Definition;
  catalog: Catalog;
  canEdit: boolean;
  selectedStageKey: string | null;
  onSelectStage: (stageKey: string) => void;
  onChange: (next: Definition) => void;
  onPickApproval: (target: ApprovalTarget, title: string, subtitle: string) => void;
}) {
  const allStages = useMemo(() => orderedStages(def), [def]);
  const activeItem = allStages.find(x => x.stage.key === selectedStageKey) ?? allStages[0] ?? null;
  const stage = activeItem?.stage ?? null;

  const [expandedSection, setExpandedSection] = useState<string | null>(null);
  const [pickingDocs, setPickingDocs] = useState(false);

  const doneCount = allStages.filter(x => stageDone(def, x.stage.key)).length;

  // Sections of the selected stage's form (fields grouped by section + any approval-flagged sections)
  const sections = useMemo(() => {
    if (!stage?.formCode) return [];
    const byName = new Map<string, {name: string; sectionCode?: string; isApproval: boolean; fields: CatalogField[]}>();
    for (const s of catalog.sections.filter(x => x.formCode === stage.formCode)) {
      byName.set(s.name, {name: s.name, sectionCode: s.code, isApproval: s.isApproval, fields: []});
    }
    for (const f of catalog.formFields.filter(x => x.formCode === stage.formCode && x.enforceable)) {
      const existing = byName.get(f.section);
      if (existing) existing.fields.push(f);
      else byName.set(f.section, {name: f.section, sectionCode: f.sectionCode, isApproval: false, fields: [f]});
    }
    return [...byName.values()].filter(s => s.fields.length > 0 || s.isApproval);
  }, [stage?.formCode, catalog.sections, catalog.formFields]);

  if (!stage) {
    return (
      <div className="wfm-card">
        <p className="wfm-muted">Add at least one stage in Process order before setting up stages.</p>
      </div>
    );
  }

  const stageFields = def.fields.filter(f => f.stageKey === stage.key);
  const mandatorySet = new Set(stageFields.filter(f => f.mandatory).map(f => f.code));
  const stageDocs = documentsOf(def, stage.key);
  const stageAp = approvalOf(def, {scope: 'STAGE', stageKey: stage.key});
  const canStageAp = canHaveApproval(def, catalog, {scope: 'STAGE', stageKey: stage.key});
  const isDone = stageDone(def, stage.key);
  const reqFieldCount = requiredCount(def, stage.key);

  function setFieldMandatory(field: CatalogField, mandatory: boolean) {
    if (!stage) return;
    const rest = def.fields.filter(f => !(f.stageKey === stage.key && f.code === field.code));
    if (!mandatory) return onChange({...def, fields: rest});
    const next: FieldRule = {stageKey: stage.key, formCode: field.formCode, section: field.section, code: field.code, mandatory: true};
    onChange({...def, fields: [...rest, next]});
  }

  function setSectionAll(fields: CatalogField[], mandatory: boolean) {
    if (!stage) return;
    const codes = new Set(fields.map(f => f.code));
    const rest = def.fields.filter(f => !(f.stageKey === stage.key && codes.has(f.code)));
    if (!mandatory) return onChange({...def, fields: rest});
    const added: FieldRule[] = fields.map(f => ({
      stageKey: stage.key,
      formCode: f.formCode,
      section: f.section,
      code: f.code,
      mandatory: true,
    }));
    onChange({...def, fields: [...rest, ...added]});
  }

  function saveDocuments(codes: string[]) {
    if (!stage) return;
    const keep = new Set(codes);
    const existingByCode = new Map(stageDocs.map(d => [d.documentCode, d]));
    const nextStageDocs: DocRule[] = codes.map(code => {
      const prev = existingByCode.get(code);
      return prev ?? {stageKey: stage.key, documentCode: code, isDefault: true, isMandatory: true};
    });
    const otherDocs = def.documents.filter(d => d.stageKey !== stage.key);
    const otherApprovals = def.approvals.filter(a => !(a.scope === 'DOCUMENT' && a.stageKey === stage.key && a.documentCode && !keep.has(a.documentCode)));
    onChange({...def, documents: [...otherDocs, ...nextStageDocs], approvals: otherApprovals});
    setPickingDocs(false);
  }

  function toggleDocRequired(docCode: string) {
    if (!stage) return;
    onChange({
      ...def,
      documents: def.documents.map(d => (d.stageKey === stage.key && d.documentCode === docCode ? {...d, isMandatory: !d.isMandatory} : d)),
    });
  }

  function removeDoc(docCode: string) {
    if (!stage) return;
    onChange({
      ...def,
      documents: def.documents.filter(d => !(d.stageKey === stage.key && d.documentCode === docCode)),
      approvals: def.approvals.filter(a => !(a.scope === 'DOCUMENT' && a.stageKey === stage.key && a.documentCode === docCode)),
    });
  }

  const formLabel = stage.formCode ? formName(catalog, stage.formCode) : 'stage';
  const teamLabel = teamName(catalog, stage.departmentCode) || 'The team';

  return (
    <div className="wfm-setup-grid">
      <aside className="wfm-stage-nav">
        <div className="wfm-stage-nav-head">
          <strong>Stages</strong>
          <span>
            {doneCount} of {allStages.length} done
          </span>
        </div>
        <ul>
          {allStages.map(({stage: st}) => {
            const done = stageDone(def, st.key);
            const active = st.key === stage.key;
            return (
              <li key={st.key}>
                <button
                  type="button"
                  className={`wfm-stage-nav-item ${active ? 'active' : ''}`}
                  onClick={() => {
                    onSelectStage(st.key);
                    setExpandedSection(null);
                  }}
                >
                  <span className={`wfm-stage-dot ${done ? 'done' : active ? 'current' : 'todo'}`} aria-hidden>
                    {done && <CheckCircle2 size={16} />}
                  </span>
                  <div>
                    <strong>{st.name}</strong>
                    <span>
                      {teamName(catalog, st.departmentCode) || 'No team'}
                      {st.formCode ? ` - ${formName(catalog, st.formCode)}` : ''}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <div className="wfm-stage-main">
        <header className="wfm-stage-main-head">
          <div className="wfm-stage-main-title">
            <h2>{stage.name}</h2>
            {isDone && <span className="wfm-pill active">Done</span>}
          </div>
          <p>
            Filled by {teamLabel}
            {stage.formCode ? ` in the ${formLabel}` : ''}. Answer 3 questions and this stage is done.
          </p>
        </header>

        {/* Question 1: Required fields (and section approvals) */}
        <section className="wfm-q-card">
          <div className="wfm-q-head">
            <span className={`wfm-q-badge ${reqFieldCount > 0 ? 'done' : ''}`}>
              {reqFieldCount > 0 ? <CheckCircle2 size={16} /> : '1'}
            </span>
            <div>
              <h3>Which parts of the {formLabel} must be filled?</h3>
              <p>{teamLabel} can’t submit until these are filled.</p>
            </div>
          </div>

          {!stage.formCode || sections.length === 0 ? (
            <p className="wfm-muted wfm-q-empty">This stage has no configurable form fields.</p>
          ) : (
            <div className="wfm-sec-list">
              {sections.map(sec => {
                const reqInSec = sec.fields.filter(f => mandatorySet.has(f.code)).length;
                const allInSec = sec.fields.length > 0 && reqInSec === sec.fields.length;
                const open = expandedSection === sec.name;
                const secAp = sec.sectionCode ? approvalOf(def, {scope: 'SECTION', stageKey: stage.key, sectionCode: sec.sectionCode}) : null;
                const statusText =
                  sec.fields.length === 0
                    ? 'Section'
                    : allInSec
                      ? 'All fields'
                      : reqInSec > 0
                        ? `Some fields - ${reqInSec} of ${sec.fields.length}`
                        : 'Optional';

                return (
                  <div key={sec.name} className={`wfm-sec-item ${open ? 'open' : ''}`}>
                    <div className="wfm-sec-row">
                      <button
                        type="button"
                        className="wfm-sec-trigger"
                        disabled={sec.fields.length === 0}
                        onClick={() => setExpandedSection(open ? null : sec.name)}
                      >
                        <strong>{sec.name}</strong>
                        <span className={`wfm-sec-status ${reqInSec > 0 ? 'req' : ''}`}>
                          {statusText}
                          {sec.fields.length > 0 && (open ? <ChevronDown size={14} /> : <ChevronRight size={14} />)}
                        </span>
                      </button>

                      {sec.isApproval && sec.sectionCode && (
                        <div className="wfm-sec-ap">
                          <ShieldCheck size={14} aria-hidden />
                          {secAp ? (
                            <span>Approved by {approvalSummary(catalog, secAp.approvalCode)}</span>
                          ) : (
                            <span className="muted">No section approval</span>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              className="wfm-link"
                              onClick={() =>
                                onPickApproval(
                                  {scope: 'SECTION', stageKey: stage.key, sectionCode: sec.sectionCode!},
                                  `Who approves "${sec.name}"?`,
                                  `Applies to the ${sec.name} section of ${stage.name}.`,
                                )
                              }
                            >
                              {secAp ? 'Change' : '+ Approval'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {open && sec.fields.length > 0 && (
                      <div className="wfm-sec-fields">
                        {canEdit && (
                          <div className="wfm-sec-bulk">
                            <button type="button" className="wfm-link" onClick={() => setSectionAll(sec.fields, true)}>
                              Require all ({sec.fields.length})
                            </button>
                            <span> - </span>
                            <button type="button" className="wfm-link" onClick={() => setSectionAll(sec.fields, false)}>
                              Make all optional
                            </button>
                          </div>
                        )}
                        <div className="wfm-field-grid">
                          {sec.fields.map(f => {
                            const checked = mandatorySet.has(f.code);
                            return (
                              <label key={f.code} className={`wfm-field-check ${checked ? 'on' : ''}`}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!canEdit}
                                  onChange={e => setFieldMandatory(f, e.target.checked)}
                                />
                                <span>{f.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Question 2: Documents */}
        <section className="wfm-q-card">
          <div className="wfm-q-head">
            <span className={`wfm-q-badge ${stageDocs.length > 0 ? 'done' : ''}`}>
              {stageDocs.length > 0 ? <CheckCircle2 size={16} /> : '2'}
            </span>
            <div>
              <h3>{stageDocs.length > 0 ? 'Documents to upload' : 'Which documents must be uploaded?'}</h3>
              <p>
                {stageDocs.length > 0 ? (
                  <>
                    {plural(stageDocs.length, 'document')}
                    {canEdit && (
                      <>
                        {' - '}
                        <button type="button" className="wfm-link" onClick={() => setPickingDocs(true)}>
                          + Add more
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  'Pick from the list. Each document can have its own approver.'
                )}
              </p>
            </div>
          </div>

          {stageDocs.length === 0 ? (
            <div className="wfm-doc-empty">
              <strong>No documents yet</strong>
              {canEdit && (
                <button type="button" className="wfm-btn primary sm" onClick={() => setPickingDocs(true)}>
                  <Plus size={15} />
                  Choose documents
                </button>
              )}
            </div>
          ) : (
            <div className="wfm-doc-list">
              {stageDocs.map(d => {
                const docAp = approvalOf(def, {scope: 'DOCUMENT', stageKey: stage.key, documentCode: d.documentCode});
                const canDocAp = canHaveApproval(def, catalog, {scope: 'DOCUMENT', stageKey: stage.key, documentCode: d.documentCode});
                const label = docName(catalog, d.documentCode);
                return (
                  <div key={d.documentCode} className="wfm-doc-row">
                    <strong className="wfm-doc-name">{label}</strong>
                    <div className="wfm-doc-right">
                      {canDocAp && (
                        <button
                          type="button"
                          className="wfm-doc-ap"
                          disabled={!canEdit}
                          onClick={() =>
                            onPickApproval(
                              {scope: 'DOCUMENT', stageKey: stage.key, documentCode: d.documentCode},
                              `Who approves "${label}"?`,
                              `Applies to the ${label} document in ${stage.name}.`,
                            )
                          }
                        >
                          {docAp ? `Approved by ${approvalSummary(catalog, docAp.approvalCode)}` : '+ Choose approver'}
                        </button>
                      )}
                      <button
                        type="button"
                        className={`wfm-doc-req ${d.isMandatory ? 'req' : ''}`}
                        disabled={!canEdit}
                        onClick={() => toggleDocRequired(d.documentCode)}
                        title="Click to toggle Required / Optional"
                      >
                        {d.isMandatory ? 'Required' : 'Optional'}
                      </button>
                      {canEdit && (
                        <button type="button" className="wfm-doc-del" aria-label={`Remove ${label}`} onClick={() => removeDoc(d.documentCode)}>
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Question 3: Stage approver */}
        <section className="wfm-q-card">
          <div className="wfm-q-head">
            <span className={`wfm-q-badge ${stageAp ? 'done' : ''}`}>{stageAp ? <CheckCircle2 size={16} /> : '3'}</span>
            <div className="wfm-q-head-grow">
              <h3>Who approves this stage?</h3>
              <p>
                {stageAp ? (
                  <>
                    {approvalSummary(catalog, stageAp.approvalCode)}
                    {canEdit && canStageAp && (
                      <>
                        {' - '}
                        <button
                          type="button"
                          className="wfm-link"
                          onClick={() =>
                            onPickApproval(
                              {scope: 'STAGE', stageKey: stage.key},
                              `Who approves ${stage.name}?`,
                              `After ${teamLabel} submits the ${formLabel}.`,
                            )
                          }
                        >
                          Change
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  `After ${teamLabel} submits the ${formLabel}.`
                )}
              </p>
              {!stageAp && canEdit && canStageAp && (
                <button
                  type="button"
                  className="wfm-link wfm-mt-sm"
                  onClick={() =>
                    onPickApproval(
                      {scope: 'STAGE', stageKey: stage.key},
                      `Who approves ${stage.name}?`,
                      `After ${teamLabel} submits the ${formLabel}.`,
                    )
                  }
                >
                  + Choose approvers
                </button>
              )}
              {!canStageAp && <span className="wfm-muted">This form does not support stage-level approval.</span>}
            </div>
          </div>
        </section>
      </div>

      {pickingDocs && (
        <DocumentsModal
          stageName={stage.name}
          catalog={catalog}
          initialCodes={stageDocs.map(d => d.documentCode)}
          onSave={saveDocuments}
          onClose={() => setPickingDocs(false)}
        />
      )}
    </div>
  );
}
