import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {hasAuthority} from '@/shared/lib/auth';
import {formatDate} from '@/shared/lib/format';
import {refreshMandatoryRules} from '@/shared/master-data';
import {PageHeading} from '@/modules/crm/shell/components/PageHeading';
import {Modal} from '@/shared/ui/Modal';
import {toCode} from '@liugong/shared';
import {ChevronRight, Layers, Lock, Pencil, Plus, Power, Trash2, Zap, History} from 'lucide-react';
import {Fragment, useCallback, useEffect, useMemo, useState} from 'react';
import {useNavigate, useParams} from 'react-router';
import {workflowHref} from '@/shared/lib/routes';
import {ActivityLog} from '@/shared/ui/ActivityLog';
import {workflowApi, type Catalog, type WorkflowHeader, type WorkflowLogRow} from './api';
import {WorkflowHistory} from './WorkflowHistory';
import {WorkflowEditor} from './editor/WorkflowEditor';
import {GROUP_COLORS} from './palette';
import {useConfirm} from '@/shared/ui/ConfirmDialog';
import {useAsyncEffect} from '@/shared/lib/useAsyncEffect';
import {ErrorPage} from '@/shared/ui/ErrorPage';
import {errorKindOf, errorReferenceOf} from '@/shared/lib/error-pages';

const STATUS_LABEL = {ACTIVE: 'Active', INACTIVE: 'Not active'} as const;

type Flow = NonNullable<WorkflowHeader['flow']>;

/** The pipeline of a workflow as colored chips: one color per group, steps separated by an arrow, parallel stages marked. */
function Pipeline({flow}: {flow: Flow}) {
  const steps = useMemo(() => {
    const out: {order: number; groups: {name: string; color: string; stages: Flow[number]['stages']}[]}[] =
      [];
    flow.forEach((g, gi) => {
      const group = {
        name: g.name,
        color: GROUP_COLORS[gi % GROUP_COLORS.length],
        stages: [...g.stages].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
      };
      const last = out[out.length - 1];
      if (last && last.order === g.order) last.groups.push(group);
      else out.push({order: g.order, groups: [group]});
    });
    return out;
  }, [flow]);
  const stageCount = flow.reduce((n, g) => n + g.stages.length, 0);

  if (!steps.length)
    return (
      <div className="wf-pipe empty">
        <b>Pipeline</b>
        <span>No step yet. Open the workflow to add the first group.</span>
      </div>
    );
  return (
    <div className="wf-pipe">
      <b>
        Pipeline ({steps.length} step{steps.length === 1 ? '' : 's'}, {stageCount} stage
        {stageCount === 1 ? '' : 's'})
      </b>
      <div className="wf-pipe-row">
        {steps.map((step, si) => (
          <Fragment key={step.order}>
            {si > 0 && <ChevronRight size={16} className="wf-pipe-arrow" />}
            <div className="wf-pipe-step">
              {step.groups.flatMap(g =>
                g.stages.map(s => {
                  const parallel =
                    step.groups.length > 1 || g.stages.filter(x => x.order === s.order).length > 1;
                  return (
                    <span
                      key={`${g.name}-${s.name}`}
                      className="wf-chip-stage"
                      style={{borderColor: g.color, color: g.color, background: `${g.color}12`}}
                      title={g.name}
                    >
                      {si + 1}. {s.name}
                      <em>
                        {parallel ? <Zap size={12} /> : <Lock size={12} />}{' '}
                        {parallel ? 'Parallel' : 'Sequential'}
                      </em>
                    </span>
                  );
                }),
              )}
            </div>
          </Fragment>
        ))}
      </div>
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
          <input name="workflowName"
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
          <textarea name="workflowDescription"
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
    <Modal title="Activity log of all workflows" onClose={onClose} className="wf-history-modal">
      <div className="vt-wrap">{rows ? <ActivityLog rows={rows.map(r => ({action: r.action, summary: r.summary, by: r.by, at: r.at, version: r.version, workflow: r.name ?? r.code}))} /> : <div className="loading-strip" />}</div>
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
    <Modal title={`History of ${workflow.name}`} onClose={onClose} className="wf-history-modal">
      {!rows ? (
        <div className="loading-strip" />
      ) : (
        <WorkflowHistory workflowId={workflow.id} rows={rows} />
      )}
    </Modal>
  );
}

function WorkflowList({
  rows,
  onOpen,
  onNew,
  onChanged,
  notify,
}: {
  rows: WorkflowHeader[];
  onOpen: (id: string) => void;
  onNew: () => void;
  onChanged: () => void;
  notify: (m: string, tone?: 'info' | 'error') => void;
}) {
  const {user} = useCrm();
  // Reading a workflow needs CRM_WORKFLOW_VIEW; creating, changing, deleting and switching the active one need CRM_WORKFLOW_EDIT
  const canEdit = hasAuthority(user, 'CRM_WORKFLOW_EDIT');
  const [statusFilter, setStatusFilter] = useState<'ALL' | keyof typeof STATUS_LABEL>('ALL');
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

  const remove = async (w: WorkflowHeader) =>
    (await confirmAsk({
      title: 'Delete workflow',
      message: `"${w.name}" is deleted. Applications that already run on it keep their version and are not affected.`,
      confirmLabel: 'Delete',
      tone: 'danger',
      icon: 'off',
    })) && run(() => workflowApi.remove(w.id), `${w.name} deleted`);

  const stateOf = (w: WorkflowHeader) => (w.isActive ? 'ACTIVE' : 'INACTIVE');
  const shown = rows.filter(w => statusFilter === 'ALL' || stateOf(w) === statusFilter);

  return (
    <>
      <header className="wf-top">
        <div className="wf-top-icon">
          <Layers size={28} />
        </div>
        <div className="wf-top-text">
          <h3>Workflow Catalog</h3>
          <p>
            Pick a workflow to <b>manage its steps, stages and documents</b>, or create a new one. New
            applications always start in the <b>active</b> workflow.
          </p>
        </div>
        <select name="workflowStatusFilter"
          className="wf-status-filter"
          aria-label="Filter workflows by status"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value as 'ALL' | keyof typeof STATUS_LABEL)}
        >
          <option value="ALL">All statuses</option>
          <option value="ACTIVE">{STATUS_LABEL.ACTIVE}</option>
          <option value="INACTIVE">{STATUS_LABEL.INACTIVE}</option>
        </select>
        <button type="button" className="wf-btn" onClick={() => setLogAll(true)} title="Who created, saved, activated or deleted which workflow">
          <History size={17} /> Activity log
        </button>
        {canEdit && (
          <button type="button" className="wf-btn primary" onClick={onNew}>
            <Plus size={17} /> Create new workflow
          </button>
        )}
      </header>

      <div className="wf-note-banner">
        <p>
          A workflow is the route an application takes. Steps run from left to right, groups in the same step
          run together, and each stage lists the fields and documents it requires. A workflow can be
          edited at any time: every save makes a new version. Applications that are already running stay on the version they started with.
        </p>
      </div>

      <div className="wf-cards">
        {shown.map(w => {
          const stageCount = (w.flow || []).reduce((n, g) => n + g.stages.length, 0);
          return (
            <article key={w.id} className={`wf-card ${stateOf(w).toLowerCase()}`}>
              <header>
                <span className="wf-codechip">{w.code}</span>
                <span className="wf-ver">v{w.freezeVersion ?? 0}</span>
                <span className="wf-spacer" />
                <span className={`wf-badge ${stateOf(w).toLowerCase()}`}>{STATUS_LABEL[stateOf(w)]}</span>
              </header>
              <h4>{w.name}</h4>
              <p className="wf-desc">{w.description || 'No description.'}</p>
              <dl className="wf-stats">
                <div>
                  <dt>Applications</dt>
                  <dd>{w.applications ?? 0}</dd>
                </div>
                <div>
                  <dt>Last saved</dt>
                  <dd>{w.frozenAt ? formatDate(w.frozenAt) : 'Not yet'}</dd>
                </div>
              </dl>
              <Pipeline flow={w.flow || []} />
              <button type="button" className="wf-open" onClick={() => onOpen(w.id)}>
                <Pencil size={16} /> {canEdit ? 'Manage steps & stages' : 'See details'} (
                {stageCount})
              </button>
              <footer>
                <button type="button" className="wf-btn small" onClick={() => setHistory(w)}>
                  <History size={15} /> History
                </button>
                {canEdit && !w.isActive && (
                  <button
                    type="button"
                    className="wf-btn small"
                    onClick={() => remove(w)}
                    disabled={!!w.used}
                    title={w.used ? 'This workflow was used by applications, so it cannot be deleted. It stays Not active.' : 'Delete this workflow (its versions stay)'}
                  >
                    <Trash2 size={15} /> Delete
                  </button>
                )}
                {canEdit && !w.isActive && (
                  <button
                    type="button"
                    className="wf-btn small accent"
                    onClick={() => activate(w)}
                    disabled={stageCount === 0}
                    title={stageCount === 0 ? 'Add at least one stage first' : undefined}
                  >
                    <Power size={15} /> Set active
                  </button>
                )}
              </footer>
            </article>
          );
        })}
        {canEdit && (
          <button type="button" className="wf-card-new" onClick={onNew}>
            <Plus size={26} />
            <b>Create new workflow</b>
            <span>Start empty, then add groups, stages and documents</span>
          </button>
        )}
      </div>
      {confirmDialog}
      {history && <HistoryDialog workflow={history} onClose={() => setHistory(null)} />}
      {logAll && <AllLogDialog onClose={() => setLogAll(false)} />}
    </>
  );
}

function WorkflowSetup({onLoadError}: {onLoadError: (error: unknown) => void}) {
  const {notify} = useCrm();
  const navigate = useNavigate();
  const {workflowId} = useParams<{workflowId?: string}>();
  const [rows, setRows] = useState<WorkflowHeader[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [creating, setCreating] = useState(false);

  const openId = workflowId ? decodeURIComponent(workflowId) : null;

  const reload = useCallback(
    () =>
      workflowApi
        .list()
        .then(setRows)
        .catch(e => notify(e.message, 'error')),
    [notify],
  );
  useAsyncEffect(async signal => {
    try {
      const c = await workflowApi.catalog();
      if (!signal.aborted) setCatalog(c);
    } catch (e: any) {
      if (!signal.aborted) notify(e.message, 'error');
    }
  }, [notify]);

  useEffect(() => {
    if (!openId) void reload();
  }, [openId, reload]);

  if (openId && !catalog) {
    return (
      <div className="wf-page">
        <div className="loading-strip" />
      </div>
    );
  }

  if (openId && catalog)
    return (
      <div className="wf-page">
        <WorkflowEditor
          id={openId}
          catalog={catalog}
          notify={notify}
          onBack={() => navigate(workflowHref())}
          onLoadError={onLoadError}
        />
      </div>
    );

  return (
    <div className="wf-page">
      <WorkflowList
        rows={rows}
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
    </div>
  );
}

export default function WorkflowRoute() {
  const {workflowId} = useParams<{workflowId?: string}>();
  /** A workflow that could not be opened (unknown id): the error screen replaces the whole page, heading included, like an unknown application or customer (BUG-013). */
  const [loadError, setLoadError] = useState<{id: string; error: unknown} | null>(null);
  const onLoadError = useCallback((error: unknown) => setLoadError(error && workflowId ? {id: workflowId, error} : null), [workflowId]);
  const failed = loadError && loadError.id === workflowId ? loadError.error : null;
  if (failed)
    return (
      <ErrorPage
        kind={errorKindOf(failed) ?? 'server-error'}
        subject="Workflow"
        reference={errorReferenceOf(failed)}
        onRetry={() => window.location.reload()}
        homeHref={workflowHref()}
        homeLabel="Back to workflows"
        embedded
      />
    );
  return (
    <>
      <PageHeading page="Workflow" />
      <AccessGate authority="CRM_WORKFLOW_VIEW">
        <WorkflowSetup onLoadError={onLoadError} />
      </AccessGate>
    </>
  );
}
