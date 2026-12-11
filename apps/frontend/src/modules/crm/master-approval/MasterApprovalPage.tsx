import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {hasAuthority} from '@/shared/lib/auth';
import {levelsOf} from '@/modules/crm/workflow/model';
import {Modal} from '@/shared/ui/Modal';
import {
  AlertTriangle,
  ExternalLink,
  History,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {workflowHref} from '@/shared/lib/routes';
import {useNavigate} from 'react-router';
import {AuthorityPicker} from './AuthorityPicker';
import {
  masterApprovalApi,
  type ApprovalLevelInput,
  type ApprovalLog,
  type ApprovalVersion,
  type AuthorityChoice,
  type MasterApproval,
} from './api';
import {MasterExportActions} from '@/modules/crm/master-data/components/MasterExportActions';
import {useMasterTableSelection} from '@/modules/crm/master-data/hooks/useMasterTableSelection';
import {downloadCsv} from '@/modules/crm/master-data/masterFormat';
import {ApplicationsDialog} from '@/shared/ui/ApplicationsDialog';
import {VersionTimeline} from '@/shared/ui/VersionTimeline';
import {useEscapeKey} from '@/shared/lib/useEscapeKey';
import {useAsyncEffect} from '@/shared/lib/useAsyncEffect';

type Draft = {code: string | null; name: string; description: string; levels: ApprovalLevelInput[]};

const blank = (): Draft => ({
  code: null,
  name: '',
  description: '',
  levels: [{levelNo: 1, authorityName: ''}],
});

/** Vertical stepper approval chain: each level sits on its own row with aligned step numbers. */
function LevelsText({approval}: {approval: MasterApproval}) {
  const layers = levelsOf(approval);
  if (!layers.length) {
    return <span className="master-cell-muted">No approvers</span>;
  }
  return (
    <ol className="ma-table-flow">
      {layers.map((layer, i) => (
        <li key={layer.levelNo} className="ma-table-flow-item">
          <span className="ma-table-step-track" aria-hidden="true">
            <span className="ma-table-step-no" title={`Step ${i + 1}`}>
              {i + 1}
            </span>
          </span>
          <span className="ma-table-chips">
            {layer.authorities.map((a, k) => (
              <span key={a} className="ma-table-chip-wrap">
                {k > 0 && <span className="ma-table-amp">&amp;</span>}
                <span className="ma-table-chip" title={a}>
                  {a}
                </span>
              </span>
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** In the editor a row that PIC Marketing approves holds this marker instead of an authority name. */
const PIC = '@PIC_MARKETING';
const stepsOfDraft = (levels: ApprovalLevelInput[]): string[][] => {
  const byNo = new Map<number, string[]>();
  for (const l of [...levels].sort((a, b) => a.levelNo - b.levelNo))
    byNo.set(l.levelNo, [...(byNo.get(l.levelNo) || []), l.isPicMarketing ? PIC : l.authorityName]);
  return byNo.size ? [...byNo.values()] : [['']];
};

function ApprovalEditor({
  draft,
  authorities,
  onClose,
  onSaved,
  notify,
}: {
  draft: Draft;
  authorities: AuthorityChoice[];
  onClose: () => void;
  onSaved: () => void;
  notify: (m: string, tone?: 'info' | 'error') => void;
}) {
  const [name, setName] = useState(draft.name);
  const [description, setDescription] = useState(draft.description);
  const [steps, setSteps] = useState<string[][]>(() => stepsOfDraft(draft.levels));
  const [busy, setBusy] = useState(false);
  const known = useMemo(() => new Set(authorities.map(a => a.name)), [authorities]);

  useEscapeKey(onClose, !busy);

  const setApprover = (si: number, ai: number, value: string) =>
    setSteps(steps.map((st, i) => (i === si ? st.map((a, k) => (k === ai ? value : a)) : st)));
  const addApprover = (si: number) => setSteps(steps.map((st, i) => (i === si ? [...st, ''] : st)));
  const removeApprover = (si: number, ai: number) =>
    setSteps(steps.map((st, i) => (i === si ? st.filter((_, k) => k !== ai) : st)).filter(st => st.length));
  const addStep = () => setSteps([...steps, ['']]);
  const removeStep = (si: number) => setSteps(steps.filter((_, i) => i !== si));
  const complete = !!name.trim() && steps.length > 0 && steps.every(st => st.length > 0 && st.every(Boolean));

  const save = async () => {
    setBusy(true);
    try {
      const levels = steps.flatMap((st, i) =>
        st.map(v => ({levelNo: i + 1, authorityName: v === PIC ? '' : v, isPicMarketing: v === PIC})),
      );
      const body = {name, description: description || null, levels};
      if (draft.code) await masterApprovalApi.update(draft.code, body);
      else await masterApprovalApi.create(body);
      notify(draft.code ? 'Approval saved' : 'Approval created');
      onSaved();
    } catch (e: any) {
      notify(e.message || 'Could not save the approval', 'error');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="modal-scrim master-drawer-scrim"
      onClick={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <aside
        className="master-item-drawer master-approval-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={draft.code ? `Edit approval ${draft.code}` : 'New approval'}
      >
        <div className="master-drawer-head">
          <div>
            <h2>{draft.code ? `Edit approval ${draft.code}` : 'New approval'}</h2>
          </div>
          <button
            type="button"
            className="master-drawer-close"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form
          className="master-drawer-form"
          onSubmit={e => {
            e.preventDefault();
            if (complete && !busy) void save();
          }}
        >
          <div className="master-drawer-body ma-drawer-body">
            <label className="ma-field">
              <span>Name</span>
              <input name="approvalName"
                autoFocus
                value={name}
                onChange={e => setName(e.target.value)}
                maxLength={100}
                placeholder="For example: Legal first, then Business Partner and Credit Analyst"
              />
            </label>
            <label className="ma-field">
              <span>Description (optional)</span>
              <input name="approvalDescription" value={description} onChange={e => setDescription(e.target.value)} maxLength={500} />
            </label>

            <div className="ma-steps-help">
              <b>Who approves, step by step</b>
              <small>
                Step 1 is asked first. When everyone in a step has approved, the next step is asked. Put more
                than one approver in a step when all of them must approve it. An application that already started
                keeps the steps it started with.
              </small>
            </div>

            {steps.map((st, si) => (
              <section className="ma-step" key={si}>
                <header>
                  <span className="ma-level-no">{si + 1}</span>
                  <b>{si === 0 ? 'Step 1: asked first' : `Step ${si + 1}: after step ${si} is approved`}</b>
                  {steps.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove step ${si + 1}`}
                      className="wf-icon-btn danger"
                      title={`Remove step ${si + 1}`}
                      onClick={() => removeStep(si)}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </header>
                {st.map((a, ai) => (
                  <div className="ma-approver" key={ai}>
                    {a === PIC ? (
                      <div className="ma-pic-row">
                        <Users size={16} /> <b>PIC Marketing of the application approves this</b>
                      </div>
                    ) : (
                      <AuthorityPicker
                        value={a}
                        options={authorities}
                        taken={st}
                        onChange={v => setApprover(si, ai, v)}
                      />
                    )}
                    <label className="ma-pic-check">
                      <input name={`approver-${si}-${ai}-pic`}
                        type="checkbox"
                        checked={a === PIC}
                        onChange={e => setApprover(si, ai, e.target.checked ? PIC : '')}
                      />{' '}
                      PIC MKT
                    </label>
                    <button aria-label="Remove this approver"
                      type="button"
                      className="wf-icon-btn danger"
                      title="Remove this approver"
                      disabled={st.length < 2 && steps.length < 2}
                      onClick={() => removeApprover(si, ai)}
                    >
                      <Trash2 size={16} />
                    </button>
                    {a && a !== PIC && !known.has(a) && (
                      <p className="wf-apl-warn block">
                        <AlertTriangle size={14} /> This authority is not in User Management (or does not start
                        with CRM_ and end with APPROVE, APPROVAL or APPROVER).
                      </p>
                    )}
                  </div>
                ))}
                <button type="button" className="wf-apl-add" onClick={() => addApprover(si)}>
                  <Users size={14} /> Add an approver to step {si + 1} (all must approve)
                </button>
              </section>
            ))}

            <button type="button" className="wf-apl-add" onClick={addStep}>
              <Plus size={14} /> Add step {steps.length + 1} (asked after step {steps.length})
            </button>
            <p className="wf-muted">
              Need a new authority? Create it in User Management (its name must start with CRM_ and end with
              APPROVE, APPROVAL or APPROVER), then it appears in the list.
            </p>
          </div>

          <div className="master-drawer-footer">
            <div className="master-drawer-footer-status" />
            <div className="master-drawer-footer-actions">
              <button
                type="button"
                className="master-drawer-btn-secondary"
                disabled={busy}
                onClick={onClose}
              >
                Cancel
              </button>
              <button type="submit" className="master-add-primary-btn" disabled={busy || !complete}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </aside>
    </div>,
    document.body,
  );
}

const when = (v?: string | null) =>
  v ? new Date(v).toLocaleString('en-GB', {dateStyle: 'medium', timeStyle: 'short'}) : '-';

/** The history of one approval: its versions (what changed, where each is used, which applications run on it) and the log of who did what. */
function HistoryDialog({code, onClose}: {code: string; onClose: () => void}) {
  const [versions, setVersions] = useState<ApprovalVersion[] | null>(null);
  const [rows, setRows] = useState<ApprovalLog[] | null>(null);
  const [tab, setTab] = useState<'versions' | 'log'>('versions');
  const [appsOf, setAppsOf] = useState<ApprovalVersion | null>(null);
  const loadApps = useCallback(
    (q: string, page: number) => masterApprovalApi.versionApplications(code, appsOf!.id, q, page),
    [code, appsOf],
  );
  useAsyncEffect(async signal => {
    const [v, h] = await Promise.all([masterApprovalApi.versions(code).catch(() => []), masterApprovalApi.history(code).catch(() => [])]);
    if (signal.aborted) return;
    setVersions(v);
    setRows(h);
  }, [code]);
  return (
    <Modal title="History of this approval" onClose={onClose} className="wf-apl-modal wf-history-modal">
      <div className="wf-apl-modal-body">
        <div className="vt-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'versions'}
            className={tab === 'versions' ? 'on' : ''}
            onClick={() => setTab('versions')}
          >
            Versions{versions ? ` (${versions.length})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'log'}
            className={tab === 'log' ? 'on' : ''}
            onClick={() => setTab('log')}
          >
            Activity log{rows ? ` (${rows.length})` : ''}
          </button>
        </div>
        {tab === 'versions' && (
          <>
            {!versions && <p className="wf-muted">Loading…</p>}
            {versions && (
              <VersionTimeline
                versions={versions}
                noun="approval"
                onViewApplications={setAppsOf}
                facts={v => (
                  <span>
                    {v.levels.length} level{v.levels.length === 1 ? '' : 's'}:{' '}
                    {v.levels.map(l => `${l.levelNo}. ${l.label}`).join(' → ') || '-'}
                  </span>
                )}
                extra={v => (
                  <details className="vt-uses">
                    <summary>
                      Used by {v.workflows.length} workflow version{v.workflows.length === 1 ? '' : 's'}
                    </summary>
                    {v.workflows.length > 0 && (
                      <ul className="vt-usedlist">
                        {v.workflows.map(w => (
                          <li key={w.freezeId}>
                            <b>{w.name}</b><span className="vt-muted">, version {w.freezeVersion}</span>
                            <ul>
                              {w.places.map((p, i) => (
                                <li key={i}>{p}</li>
                              ))}
                            </ul>
                          </li>
                        ))}
                      </ul>
                    )}
                  </details>
                )}
              />
            )}
          </>
        )}
        {tab === 'log' && (
          <>
            {!rows && <p className="wf-muted">Loading…</p>}
            {rows && !rows.length && <p className="wf-muted">Nothing was recorded yet.</p>}
            {rows && rows.length > 0 && (
              <ol className="ma-versions">
                {rows.map((r, i) => (
                  <li key={i} className={`ma-version ${r.action === 'DELETE' ? 'inactive' : 'draft'}`}>
                    <header>
                      <b>{r.summary}</b>
                    </header>
                    <div className="ma-version-meta">
                      <span>{when(r.at)}</span>
                      {r.by && <span>by {r.by}</span>}
                    </div>
                    {(r.before || r.after) && (
                      <ul className="ma-diff">
                        {r.before && <li className="removed">− {r.before}</li>}
                        {r.after && <li className="added">+ {r.after}</li>}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
        <div className="wf-apl-foot">
          <button type="button" className="wf-btn primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      {appsOf && (
        <ApplicationsDialog
          title={`Applications on version ${appsOf.freezeVersion}`}
          load={loadApps}
          onClose={() => setAppsOf(null)}
        />
      )}
    </Modal>
  );
}

/** Master approval: single-row approval table with inline ORDER OF APPROVERS, USED IN, RUNNING, and right side drawer editor. */
export function MasterApprovals({
  hideHeaderActions = false,
  externalAddTrigger = 0,
  onChanged,
}: {
  hideHeaderActions?: boolean;
  externalAddTrigger?: number;
  onChanged?: () => void;
} = {}) {
  const {notify, user} = useCrm();
  const canEdit = hasAuthority(user, 'CRM_MASTER-APPROVAL_EDIT');
  const navigate = useNavigate();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof masterApprovalApi.list>>>([]);
  const [authorities, setAuthorities] = useState<AuthorityChoice[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [q, setQ] = useState('');
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const [wfMenu, setWfMenu] = useState<string | null>(null);
  const prevTriggerRef = useRef(externalAddTrigger);

  useEffect(() => {
    if (externalAddTrigger !== prevTriggerRef.current) {
      prevTriggerRef.current = externalAddTrigger;
      setDraft(blank());
    }
  }, [externalAddTrigger]);

  useEffect(() => {
    if (!wfMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.ma-wf-wrap')) setWfMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWfMenu(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [wfMenu]);

  const reload = useCallback(
    () =>
      masterApprovalApi
        .list()
        .then(setRows)
        .catch(e => notify(e.message, 'error')),
    [notify],
  );
  useEffect(() => {
    void reload();
    masterApprovalApi
      .authorities()
      .then(setAuthorities)
      .catch(e => notify(e.message, 'error'));
  }, [reload, notify]);

  const query = q.trim().toLowerCase();
  const shown = useMemo(
    () =>
      rows.filter(
        a =>
          !query ||
          `${a.code} ${a.name} ${a.description || ''} ${a.levels
            .map(l => (l.isPicMarketing ? 'PIC Marketing' : l.authorityName))
            .join(' ')}`
            .toLowerCase()
            .includes(query),
      ),
    [rows, query],
  );

  const allKeys = useMemo(() => rows.map(r => r.code), [rows]);
  const visibleKeys = useMemo(() => shown.map(r => r.code), [shown]);
  const {
    selectedKeys,
    selectedCount,
    allVisibleSelected,
    someVisibleSelected,
    toggleRow,
    toggleAllVisible,
    clearSelection,
  } = useMasterTableSelection(allKeys, visibleKeys);

  const selectedRows = useMemo(() => rows.filter(r => selectedKeys.has(r.code)), [rows, selectedKeys]);

  function exportApprovals(list: typeof rows, filename: string) {
    if (!list.length) return;
    const headers = ['Name', 'Code', 'Description', 'Order of Approvers', 'Used In', 'Running'];
    const dataRows = list.map(a => {
      const flowText = levelsOf(a)
        .map((layer, idx) => `${idx + 1}. ${layer.authorities.join(' & ')}`)
        .join(' -> ');
      const usedInText = a.workflows.length
        ? `${a.workflows.length} workflow${a.workflows.length === 1 ? '' : 's'} (${a.workflows.map(w => w.name).join('; ')})`
        : 'Not used';
      const runningCount = a.applications ?? 0;
      const runningText = runningCount > 0 ? `${runningCount} app${runningCount === 1 ? '' : 's'}` : '0';
      return [a.name, a.code, a.description || '', flowText || 'No approvers', usedInText, runningText];
    });
    downloadCsv(filename, headers, dataRows);
  }

  function openEdit(a: MasterApproval) {
    setDraft({
      code: a.code,
      name: a.name,
      description: a.description || '',
      levels: a.levels.map(l => ({
        levelNo: l.levelNo,
        authorityName: l.authorityName,
        isPicMarketing: l.isPicMarketing,
      })),
    });
  }

  return (
    <div className="ma-workspace">
      <div className="master-table-toolbar">
        <div className="master-search-box ma-search-box">
          <Search size={15} />
          <input name="searchApprovals"
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search an approval or an authority"
            aria-label="Search approvals"
          />
        </div>

        <div className="ma-toolbar-right">
          <span className="master-cell-muted">
            {query
              ? `${shown.length} of ${rows.length} approvals`
              : `${rows.length} ${rows.length === 1 ? 'approval' : 'approvals'}`}
          </span>
          <MasterExportActions
            selectedCount={selectedCount}
            totalVisibleCount={shown.length}
            onClearSelection={clearSelection}
            onExportSelected={() => exportApprovals(selectedRows, 'master-approvals-selected.csv')}
            onExportAll={() => exportApprovals(shown, 'master-approvals.csv')}
          />
          {!hideHeaderActions && canEdit && (
            <button type="button" className="master-add-primary-btn" onClick={() => setDraft(blank())}>
              <Plus size={15} />
              <span>New approval</span>
            </button>
          )}
        </div>
      </div>

      <div className="master-table-card">
        <div className="master-table-scroll">
          <table className="master-modern-table ma-modern-table">
            <thead>
              <tr>
                <th className="master-col-check">
                  <input name="selectAllApprovals"
                    type="checkbox"
                    className="master-table-checkbox"
                    checked={allVisibleSelected}
                    ref={el => {
                      if (el) el.indeterminate = someVisibleSelected;
                    }}
                    disabled={shown.length === 0}
                    onChange={toggleAllVisible}
                    aria-label="Select all visible approvals"
                  />
                </th>
                <th>APPROVAL</th>
                <th>ORDER OF APPROVERS</th>
                <th>USED IN</th>
                <th>RUNNING</th>
                <th className="master-col-menu" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {shown.map(a => {
                const wfOpen = wfMenu === a.code;
                const isSelected = selectedKeys.has(a.code);
                return (
                  <tr key={a.code} className={isSelected ? 'is-selected' : undefined}>
                    <td className="master-col-check">
                      <input name={`select-${a.code}`}
                        type="checkbox"
                        className="master-table-checkbox"
                        checked={isSelected}
                        onChange={() => toggleRow(a.code)}
                        aria-label={`Select ${a.name}`}
                      />
                    </td>
                    <td className="ma-cell-approval">
                      <div className="ma-table-title" title={a.code}>
                        {a.name}
                      </div>
                      {a.description && <div className="ma-table-sub">{a.description}</div>}
                    </td>

                    <td className="ma-cell-flow">
                      <LevelsText approval={a} />
                    </td>

                    <td className="ma-cell-used-in">
                      {a.workflows.length === 0 ? (
                        <span className="master-cell-muted">Not used</span>
                      ) : (
                        <div className="ma-wf-wrap">
                          <button
                            type="button"
                            className="ma-wf-trigger"
                            aria-expanded={wfOpen}
                            onClick={() => setWfMenu(wfOpen ? null : a.code)}
                          >
                            <span>
                              {a.workflows.length} workflow{a.workflows.length === 1 ? '' : 's'}
                            </span>
                          </button>
                          {wfOpen && (
                            <div className="ma-wf-popover" role="menu">
                              {a.workflows.map(w => (
                                <button
                                  key={w.id}
                                  type="button"
                                  role="menuitem"
                                  className="master-row-menu-item"
                                  onClick={() => {
                                    setWfMenu(null);
                                    navigate(workflowHref(w.id));
                                  }}
                                >
                                  <ExternalLink size={13} />
                                  <span>{w.name}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="ma-cell-running">
                      {(a.applications ?? 0) > 0 ? (
                        <span className="master-cell-used">
                          {a.applications} app{a.applications === 1 ? '' : 's'}
                        </span>
                      ) : (
                        <span className="master-cell-muted">—</span>
                      )}
                    </td>

                    <td className="master-col-menu">
                      <div className="master-row-actions">
                        <button
                          type="button"
                          className="master-row-action-btn"
                          aria-label={`History for ${a.name}`}
                          onClick={() => setHistoryOf(a.code)}
                        >
                          <History size={13} />
                          <span>History</span>
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            className="master-row-action-btn"
                            aria-label={`Edit ${a.name}`}
                            onClick={() => openEdit(a)}
                          >
                            <Pencil size={13} />
                            <span>Edit</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {!shown.length && (
                <tr>
                  <td colSpan={6} className="master-table-empty">
                    No approval found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {historyOf && <HistoryDialog code={historyOf} onClose={() => setHistoryOf(null)} />}
      {draft && (
        <ApprovalEditor
          key={draft.code || 'new'}
          draft={draft}
          authorities={authorities}
          notify={notify}
          onClose={() => setDraft(null)}
          onSaved={() => {
            setDraft(null);
            void reload();
            onChanged?.();
          }}
        />
      )}
    </div>
  );
}
