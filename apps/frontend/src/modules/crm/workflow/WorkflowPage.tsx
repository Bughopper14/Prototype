import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {hasAuthority} from '@/shared/lib/auth';
import {refreshMandatoryRules} from '@/shared/master-data';
import {Modal} from '@/shared/ui/Modal';
import {toCode} from '@liugong/shared';
import {ArrowDown, ArrowUp, ArrowUpDown, Check, Plus, X} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {claimBottomToastSlot, releaseBottomToastSlot} from '@/shared/lib/toast-order';
import {useNavigate, useParams} from 'react-router';
import {workflowHref} from '@/shared/lib/routes';
import {ActivityLog} from '@/shared/ui/ActivityLog';
import {workflowApi, type Catalog, type WorkflowHeader, type WorkflowLogRow} from './api';
import {WorkflowHistory} from './WorkflowHistory';
import {WorkflowEditor} from './editor/WorkflowEditor';
import {useConfirm} from '@/shared/ui/ConfirmDialog';
import {useAsyncEffect} from '@/shared/lib/useAsyncEffect';
import {ErrorPage} from '@/shared/ui/ErrorPage';

const STATUS_LABEL = {ACTIVE: 'Active', INACTIVE: 'Not active'} as const;

type Flow = NonNullable<WorkflowHeader['flow']>;

const STAGE_CHIP_TONES = [
  {bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8'},
  {bg: '#f5f3ff', border: '#ddd6fe', text: '#6d28d9'},
  {bg: '#ecfdf5', border: '#a7f3d0', text: '#047857'},
  {bg: '#fff7ed', border: '#fed7aa', text: '#c2410c'},
];

const formatSavedDate = (iso: string | null) => {
  if (!iso) return 'Not yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not yet';
  return d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
};

/** Numbered workflow steps (by group order); stages within the same step only show "same time" when they share the same stage order. */
function StepsSummary({flow}: {flow: Flow}) {
  const steps = useMemo(() => {
    const byGroup = new Map<number, {order: number; buckets: Map<number, {name: string; toneIdx: number}[]>}>();
    flow.forEach((g, gi) => {
      if (!g.stages.length) return;
      const sorted = [...g.stages].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
      let group = byGroup.get(g.order);
      if (!group) {
        group = {order: g.order, buckets: new Map()};
        byGroup.set(g.order, group);
      }
      for (const s of sorted) {
        const list = group.buckets.get(s.order) ?? [];
        list.push({name: s.name, toneIdx: gi % STAGE_CHIP_TONES.length});
        group.buckets.set(s.order, list);
      }
    });
    return [...byGroup.values()]
      .sort((a, b) => a.order - b.order)
      .map(g => ({
        order: g.order,
        subSteps: [...g.buckets.entries()].sort((a, b) => a[0] - b[0]).map(([stageOrder, stages]) => ({stageOrder, stages})),
      }));
  }, [flow]);

  if (!steps.length) return <span className="wf-muted-sm">No steps yet</span>;

  return (
    <div className="wf-steps-col">
      {steps.map((step, si) => (
        <div key={step.order} className={`wf-step-line ${si < steps.length - 1 ? 'has-next' : ''}`}>
          <span className="wf-step-num">{si + 1}</span>
          <div className="wf-step-stages">
            {step.subSteps.map(sub => {
              const together = sub.stages.length > 1;
              return together ? (
                <div key={sub.stageOrder} style={{display: 'flex', alignItems: 'center', gap: 10}}>
                  <div className="wf-step-stages">
                    {sub.stages.map((st, idx) => (
                      <span key={`${st.name}-${idx}`} className="wf-stage-name">
                        {st.name}
                      </span>
                    ))}
                  </div>
                  <span className="wf-step-sametime">
                    <span className="wf-step-bracket" aria-hidden="true" />
                    parallel
                  </span>
                </div>
              ) : (
                sub.stages.map((st, idx) => (
                  <span key={`${sub.stageOrder}-${st.name}-${idx}`} className="wf-stage-name">
                    {st.name}
                  </span>
                ))
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The code the backend will give the workflow: the standard code (@liugong/shared), hyphens, never underscores. */
const previewCode = toCode;

function NewWorkflowDialog({
  rows,
  onClose,
  onCreated,
  notify,
}: {
  rows: WorkflowHeader[];
  onClose: () => void;
  onCreated: (id: string) => void;
  notify: (m: string, tone?: 'info' | 'error') => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const code = previewCode(name);
  const taken = rows.some(r => r.code === code);
  async function create() {
    setBusy(true);
    try {
      const r = await workflowApi.create({name: name.trim(), description: description.trim() || undefined});
      onCreated(r.workflow.id);
    } catch (e: any) {
      notify(e.message || 'Could not create the workflow', 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="New workflow" onClose={onClose} className="wf-new-modal">
      <div className="wf-new">
        <p className="wf-new-lead">
          The workflow starts empty. You add its groups, stages, required fields and documents on the next
          screen, then activate it.
        </p>

        <label className="wf-new-field">
          <span>
            Name{' '}
            <em className="req" title="Required" aria-label="required">
              *
            </em>
          </span>
          <input
            value={name}
            autoFocus
            placeholder="e.g. Fast-track repeat order"
            maxLength={150}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && name.trim() && !busy && void create()}
          />
          <small className={taken ? 'warn' : ''}>
            {code ? (
              <>
                Code: <b>{taken ? `${code} (taken, a number is added)` : code}</b>
              </>
            ) : (
              'The code is made from the name.'
            )}
          </small>
        </label>

        <label className="wf-new-field">
          <span>
            Description <em className="opt">optional</em>
          </span>
          <textarea
            value={description}
            rows={2}
            maxLength={500}
            placeholder="What is this workflow for?"
            onChange={e => setDescription(e.target.value)}
          />
        </label>

        <div className="wf-new-actions">
          <button type="button" className="wf-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="wf-btn primary big" disabled={busy || !name.trim()} onClick={create}>
            <Plus size={18} /> {busy ? 'Creating…' : 'Create workflow'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** The log of every workflow, also the ones that were deleted (their versions stay, this log says who deleted them). */
function AllLogDialog({onClose}: {onClose: () => void}) {
  const [rows, setRows] = useState<WorkflowLogRow[] | null>(null);
  useAsyncEffect(async signal => {
    const r = await workflowApi.activity().catch(() => []);
    if (!signal.aborted) setRows(r);
  }, []);
  return (
    <Modal
      variant="drawer"
      hideHeader
      title="Activity log of all workflows"
      onClose={onClose}
      className="wf-history-drawer"
    >
      <header className="wf-drawer-head">
        <div>
          <h4>Activity log</h4>
          <p>All workflows (including deleted)</p>
        </div>
        <button type="button" className="wf-icon-btn" onClick={onClose} aria-label="Close activity log">
          <X size={18} />
        </button>
      </header>
      <div className="wf-drawer-body">
        <div className="vt-wrap">
          {rows ? (
            <ActivityLog
              rows={rows.map(r => ({
                action: r.action,
                summary: r.summary,
                by: r.by,
                at: r.at,
                version: r.version,
                workflow: r.name ?? r.code,
              }))}
            />
          ) : (
            <div className="loading-strip" />
          )}
        </div>
      </div>
    </Modal>
  );
}

function HistoryDialog({workflow, onClose}: {workflow: WorkflowHeader; onClose: () => void}) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof workflowApi.history>> | null>(null);
  useAsyncEffect(async signal => {
    const r = await workflowApi.history(workflow.id).catch(() => []);
    if (!signal.aborted) setRows(r);
  }, [workflow.id]);

  return (
    <Modal
      variant="drawer"
      hideHeader
      title={`History of ${workflow.name}`}
      onClose={onClose}
      className="wf-history-drawer"
    >
      <header className="wf-drawer-head">
        <div>
          <h4>History</h4>
          <p>{workflow.name}</p>
        </div>
        <button type="button" className="wf-icon-btn" onClick={onClose} aria-label="Close history">
          <X size={18} />
        </button>
      </header>
      <div className="wf-drawer-body">
        {!rows ? (
          <div className="loading-strip" />
        ) : (
          <WorkflowHistory workflowId={workflow.id} rows={rows} />
        )}
      </div>
    </Modal>
  );
}

function WorkflowListSkeleton({
  canEdit,
  onNew,
  onOpenLog,
}: {
  canEdit: boolean;
  onNew: () => void;
  onOpenLog: () => void;
}) {
  return (
    <>
      <header className="wf-cat-head">
        <div>
          <h3>Workflow</h3>
          <p>Set up the stages an application goes through, and the fields and documents each stage requires.</p>
        </div>
        <div className="wf-cat-head-actions">
          <button type="button" className="wf-btn" onClick={onOpenLog}>
            Activity log
          </button>
          {canEdit && (
            <button type="button" className="wf-btn primary" onClick={onNew}>
              <Plus size={16} /> Create new workflow
            </button>
          )}
        </div>
      </header>

      <div className="wf-start-banner wf-skel-banner">
        <span className="wf-skel wf-skel-circle" />
        <div className="wf-skel-lines">
          <span className="wf-skel wf-skel-line w-40" />
          <span className="wf-skel wf-skel-line w-70" />
        </div>
      </div>

      <div className="wf-filter-bar">
        <span className="wf-filter-pill active">All statuses <em className="wf-filter-count">—</em></span>
        <span className="wf-filter-pill">Active <em className="wf-filter-count">—</em></span>
        <span className="wf-filter-pill">Not active <em className="wf-filter-count">—</em></span>
      </div>

      <div className="wf-table-card">
        <div className="wf-table-head">
          <span>APPLICATIONS</span>
          <span>WORKFLOW</span>
          <span>STEPS &amp; STAGES</span>
          <span>LAST SAVED</span>
          <span className="wf-th-actions">ACTION</span>
        </div>
        {[1, 2, 3].map(i => (
          <div key={i} className="wf-table-row wf-skel-row">
            <div><span className="wf-skel wf-skel-pill w-35" /></div>
            <div className="wf-skel-lines">
              <span className="wf-skel wf-skel-line w-65" />
              <span className="wf-skel wf-skel-line w-85" />
              <span className="wf-skel wf-skel-line w-90" />
            </div>
            <div className="wf-skel-lines">
              <span className="wf-skel wf-skel-line w-80" />
              <span className="wf-skel wf-skel-line w-45" />
            </div>
            <div><span className="wf-skel wf-skel-line w-60" /></div>
            <div className="wf-skel-end"><span className="wf-skel wf-skel-btn" /></div>
          </div>
        ))}
        {canEdit && (
          <div className="wf-table-footer">
            <button type="button" className="wf-dashed-new" onClick={onNew}>
              <span className="wf-dashed-title"><Plus size={15} /> Create new workflow</span>
              <span className="wf-dashed-sub">Start empty, then add groups, stages and documents</span>
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function WorkflowList({
  rows,
  loading,
  onOpen,
  onNew,
  onChanged,
  notify,
}: {
  rows: WorkflowHeader[];
  loading: boolean;
  onOpen: (id: string) => void;
  onNew: () => void;
  onChanged: () => void;
  notify: (m: string, tone?: 'info' | 'error') => void;
}) {
  const {user} = useCrm();
  // Reading a workflow needs CRM_WORKFLOW_VIEW; creating, changing, deleting and switching the active one need CRM_WORKFLOW_EDIT
  const canEdit = hasAuthority(user, 'CRM_WORKFLOW_EDIT');
  const [statusFilter, setStatusFilter] = useState<'ALL' | keyof typeof STATUS_LABEL>('ALL');
  const [savedSort, setSavedSort] = useState<'none' | 'desc' | 'asc'>('none');
  const [confirmAsk, confirmDialog] = useConfirm();
  const [history, setHistory] = useState<WorkflowHeader | null>(null);
  const [logAll, setLogAll] = useState(false);

  async function run(fn: () => Promise<unknown>, done: string) {
    try {
      await fn();
      void refreshMandatoryRules();
      notify(done);
      onChanged();
    } catch (e: any) {
      notify(e.message, 'error');
    }
  }
  const activate = async (w: WorkflowHeader) =>
    (await confirmAsk({
      title: 'Set workflow active',
      message: `New applications will start in "${w.name}". Applications that are already running keep the version they started with, and the current active workflow is switched off.`,
      confirmLabel: 'Set active',
      icon: 'power',
    })) && run(() => workflowApi.activate(w.id), `${w.name} is now active`);

  const deactivate = async (w: WorkflowHeader) =>
    (await confirmAsk({
      title: 'Switch workflow off',
      message: 'New applications cannot be created until another workflow is set active. Running applications are not affected.',
      confirmLabel: 'Switch off',
      tone: 'danger',
      icon: 'off',
    })) && run(() => workflowApi.deactivate(w.id), `${w.name} switched off`);

  const remove = async (w: WorkflowHeader) =>
    (await confirmAsk({
      title: 'Delete workflow',
      message: `"${w.name}" is going to be deleted. Applications that already run on it keep their version and are not affected.`,
      confirmLabel: 'Delete',
      tone: 'danger',
      icon: 'trash',
    })) && run(() => workflowApi.remove(w.id), `${w.name} deleted`);

  const stateOf = (w: WorkflowHeader) => (w.isActive ? 'ACTIVE' : 'INACTIVE');
  const activeWorkflow = rows.find(w => w.isActive) ?? null;
  const activeCount = rows.filter(w => w.isActive).length;
  const inactiveCount = rows.length - activeCount;
  const filtered = rows.filter(w => statusFilter === 'ALL' || stateOf(w) === statusFilter);
  const shown = useMemo(() => {
    if (savedSort === 'none') return filtered;
    const dir = savedSort === 'desc' ? -1 : 1;
    return [...filtered].sort((a, b) => {
      const ta = a.frozenAt ? new Date(a.frozenAt).getTime() : 0;
      const tb = b.frozenAt ? new Date(b.frozenAt).getTime() : 0;
      return (ta - tb) * dir;
    });
  }, [filtered, savedSort]);

  if (loading) {
    return (
      <>
        <WorkflowListSkeleton canEdit={canEdit} onNew={onNew} onOpenLog={() => setLogAll(true)} />
        {logAll && <AllLogDialog onClose={() => setLogAll(false)} />}
      </>
    );
  }

  return (
    <>
      <header className="wf-cat-head">
        <div>
          <h3>Workflow</h3>
          <p>Set up the stages an application goes through, and the fields and documents each stage requires.</p>
        </div>
        <div className="wf-cat-head-actions">
          <button
            type="button"
            className="wf-btn"
            onClick={() => setLogAll(true)}
            title="Who created, saved, activated or deleted which workflow"
          >
            Activity log
          </button>
          {canEdit && (
            <button type="button" className="wf-btn primary" onClick={onNew}>
              <Plus size={16} /> Create new workflow
            </button>
          )}
        </div>
      </header>

      <div className={`wf-start-banner ${activeWorkflow ? 'has-active' : 'no-active'}`}>
        {activeWorkflow ? (
          <>
            <span className="wf-start-icon ok">
              <Check size={14} strokeWidth={2.75} />
            </span>
            <div className="wf-start-text">
              <p className="wf-start-title">
                New applications start in <b>{activeWorkflow.name} · v{activeWorkflow.freezeVersion ?? 0}</b>
              </p>
            </div>
          </>
        ) : (
          <div className="wf-start-text">
            <p className="wf-start-title warn">No workflow is active</p>
            <p className="wf-start-sub warn">
              New applications cannot be created until another workflow is set active. Running applications are not affected.
            </p>
          </div>
        )}
      </div>

      <div className="wf-filter-bar" role="tablist" aria-label="Filter workflows by status">
        <button
          type="button"
          role="tab"
          aria-selected={statusFilter === 'ALL'}
          className={`wf-filter-pill ${statusFilter === 'ALL' ? 'active' : ''}`}
          onClick={() => setStatusFilter('ALL')}
        >
          All statuses <span className="wf-filter-count">{rows.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={statusFilter === 'ACTIVE'}
          className={`wf-filter-pill ${statusFilter === 'ACTIVE' ? 'active' : ''}`}
          onClick={() => setStatusFilter('ACTIVE')}
        >
          Active <span className="wf-filter-count">{activeCount}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={statusFilter === 'INACTIVE'}
          className={`wf-filter-pill ${statusFilter === 'INACTIVE' ? 'active' : ''}`}
          onClick={() => setStatusFilter('INACTIVE')}
        >
          Not active <span className="wf-filter-count">{inactiveCount}</span>
        </button>
      </div>

      <div className="wf-table-card">
        <div className="wf-table-head">
          <span>APPLICATIONS</span>
          <span>WORKFLOW</span>
          <span>STEPS &amp; STAGES</span>
          <button
            type="button"
            className={`wf-th-sort ${savedSort !== 'none' ? 'active' : ''}`}
            onClick={() => setSavedSort(s => (s === 'none' ? 'desc' : s === 'desc' ? 'asc' : 'none'))}
            title={
              savedSort === 'desc'
                ? 'Sorted newest first (click for oldest first)'
                : savedSort === 'asc'
                  ? 'Sorted oldest first (click to reset)'
                  : 'Sort by Last Saved'
            }
          >
            <span>LAST SAVED</span>
            {savedSort === 'desc' ? <ArrowDown size={12} /> : savedSort === 'asc' ? <ArrowUp size={12} /> : <ArrowUpDown size={12} />}
          </button>
          <span className="wf-th-actions">ACTION</span>
        </div>

        {shown.length === 0 ? (
          <div className="wf-table-empty">
            No {statusFilter === 'ACTIVE' ? 'active' : statusFilter === 'INACTIVE' ? 'inactive' : ''} workflows found.
          </div>
        ) : (
          shown.map(w => {
            const stageCount = (w.flow || []).reduce((n, g) => n + g.stages.length, 0);
            const appCount = w.applications ?? 0;
            return (
              <div key={w.id} className="wf-table-row">
                <div className="wf-col-apps">
                  <span className="wf-metric-val">{appCount}</span>
                </div>

                <div className="wf-col-main">
                  <div className="wf-col-title-line">
                    <span className="wf-row-name">{w.name}</span>
                    <span className={`wf-status-pill ${w.isActive ? 'active' : 'inactive'}`}>
                      <i className="wf-status-dot" />
                      {STATUS_LABEL[stateOf(w)]}
                    </span>
                  </div>
                  <div className="wf-row-code">
                    {w.code} · v{w.freezeVersion ?? 0}
                  </div>
                  {w.description && <p className="wf-row-desc">{w.description}</p>}
                </div>
                <div className="wf-col-steps">
                  <StepsSummary flow={w.flow || []} />
                </div>

                <div className="wf-col-saved">
                  <span className="wf-metric-val">{formatSavedDate(w.frozenAt)}</span>
                </div>

                <div className="wf-col-actions">
                  <button type="button" className="wf-action-btn navy" onClick={() => setHistory(w)}>
                    History
                  </button>
                  {canEdit && w.isActive && (
                    <button type="button" className="wf-action-btn danger" onClick={() => deactivate(w)}>
                      Switch off
                    </button>
                  )}
                  {canEdit && !w.isActive && (
                    <>
                      <button
                        type="button"
                        className="wf-action-btn danger"
                        onClick={() => remove(w)}
                        title="Delete this workflow (its versions stay)"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        className="wf-action-btn green"
                        onClick={() => activate(w)}
                        disabled={stageCount === 0}
                        title={stageCount === 0 ? 'Add at least one stage first' : undefined}
                      >
                        Set active
                      </button>
                    </>
                  )}
                  <button type="button" className="wf-manage-btn" onClick={() => onOpen(w.id)}>
                    {canEdit ? 'Manage steps & stages' : 'See details'} ({stageCount})
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {confirmDialog}
      {history && <HistoryDialog workflow={history} onClose={() => setHistory(null)} />}
      {logAll && <AllLogDialog onClose={() => setLogAll(false)} />}
    </>
  );
}

function WorkflowSetup({onLoadError}: {onLoadError: (error: unknown) => void}) {
  const {notify: crmNotify} = useCrm();
  const navigate = useNavigate();
  const {workflowId} = useParams<{workflowId?: string}>();
  const [rows, setRows] = useState<WorkflowHeader[]>([]);
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const dismissToast = useCallback(() => {
    setToast(null);
    releaseBottomToastSlot(dismissToast);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(dismissToast, 4500);
    return () => window.clearTimeout(t);
  }, [toast, dismissToast]);

  const notify = useCallback(
    (m: string, tone?: 'info' | 'error') => {
      if (tone === 'error') {
        crmNotify(m, 'error');
        return;
      }
      claimBottomToastSlot(dismissToast);
      setToast(m);
    },
    [crmNotify, dismissToast],
  );

  const openId = workflowId ? decodeURIComponent(workflowId) : null;

  /** The list was read once: from then on a failed reload is only a message, the list stays. */
  const listedRef = useRef(false);
  const reload = useCallback(
    () =>
      workflowApi
        .list()
        .then(list => {
          listedRef.current = true;
          setRows(list);
        })
        .catch(e => (listedRef.current ? notify(e.message, 'error') : onLoadError(e)))
        .finally(() => setLoading(false)),
    [notify, onLoadError],
  );
  useAsyncEffect(async signal => {
    try {
      const c = await workflowApi.catalog();
      if (!signal.aborted) setCatalog(c);
    } catch (e: any) {
      // no workflow opens without the catalog: the error screen instead of loading forever
      if (!signal.aborted) onLoadError(e);
    }
  }, [onLoadError]);

  useEffect(() => {
    if (!openId) void reload();
  }, [openId, reload]);

  return (
    <div className="wf-page">
      {openId && !catalog ? (
        <div className="loading-strip" />
      ) : openId && catalog ? (
        <WorkflowEditor
          id={openId}
          catalog={catalog}
          notify={notify}
          onBack={() => navigate(workflowHref())}
          onLoadError={onLoadError}
        />
      ) : (
        <>
          <WorkflowList
            rows={rows}
            loading={loading}
            onOpen={id => navigate(workflowHref(id))}
            onNew={() => setCreating(true)}
            onChanged={reload}
            notify={notify}
          />
          {creating && (
            <NewWorkflowDialog
              rows={rows}
              notify={notify}
              onClose={() => setCreating(false)}
              onCreated={id => {
                setCreating(false);
                void reload();
                navigate(workflowHref(id));
              }}
            />
          )}
        </>
      )}
      {toast && (
        <div className="wf-toast" role="status" aria-live="polite">
          <span className="wf-toast-icon"><Check size={13} strokeWidth={3} /></span>
          <span>{toast}</span>
          <button type="button" className="wf-toast-close" onClick={dismissToast} aria-label="Dismiss notification">
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

export default function WorkflowRoute() {
  const {workflowId} = useParams<{workflowId?: string}>();
  /** The list that could not be loaded (no id) or a workflow that could not be opened (unknown id): the error screen replaces the whole page, heading included, like an unknown application or customer (BUG-013). */
  const [loadError, setLoadError] = useState<{id?: string; error: unknown} | null>(null);
  const onLoadError = useCallback((error: unknown) => setLoadError(error ? {id: workflowId, error} : null), [workflowId]);
  const failed = loadError && loadError.id === workflowId ? loadError.error : null;
  if (failed)
    return (
      <ErrorPage
        error={failed}
        subject="Workflow"
        homeHref={workflowId ? workflowHref() : undefined}
        homeLabel={workflowId ? 'Back to workflows' : undefined}
      />
    );
  return (
    <AccessGate authority="CRM_WORKFLOW_VIEW">
      <WorkflowSetup onLoadError={onLoadError} />
    </AccessGate>
  );
}
