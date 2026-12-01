/** Workflow menu (C1–C5, A11) and host of the 4-step create/edit wizard (A1–A10, B1). */
import {AccessGate} from '@/features/crm/components/AccessGate';
import {useCrm} from '@/features/crm/components/CrmProvider';
import {hasAuthority} from '@/shared/lib/auth';
import {refreshMandatoryRules} from '@/shared/master-data';
import {AlertCircle, CheckCircle2, ChevronRight, Plus, Search, Trash2} from 'lucide-react';
import {Fragment, useCallback, useEffect, useMemo, useState} from 'react';
import {useSearchParams} from 'react-router';
import {workflowApi, type Catalog, type WorkflowHeader} from './api';
import {WorkflowWizard} from './editor/WorkflowWizard';
import {dateOf, plural, stepChipTint} from './model';
import {Dialog, Menu, type MenuItem} from './ui';
import {ActivityDrawer, HistoryDrawer} from './WorkflowHistory';

type Flow = NonNullable<WorkflowHeader['flow']>;
type FilterTab = 'ALL' | 'ACTIVE' | 'INACTIVE';

/** Steps & stages column in the workflow table: colored stage pills, "//" for parallel, "›" between steps. */
function StepsPreview({flow}: {flow?: Flow}) {
  const steps = useMemo(() => {
    const out: {order: number; groups: Flow}[] = [];
    for (const g of flow ?? []) {
      const sorted = {...g, stages: [...g.stages].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))};
      const last = out[out.length - 1];
      if (last && last.order === g.order) last.groups.push(sorted);
      else out.push({order: g.order, groups: [sorted]});
    }
    return out;
  }, [flow]);

  if (!steps.length) return <span className="wfm-muted">No steps yet</span>;

  return (
    <div className="wfm-steps-preview">
      {steps.map((step, si) => {
        const tint = stepChipTint(si);
        const stages = step.groups.flatMap(g => g.stages);
        return (
          <Fragment key={step.order}>
            {si > 0 && <ChevronRight size={14} className="wfm-steps-sep" aria-hidden />}
            <span className="wfm-step-tag">Step {si + 1}</span>
            {stages.map((st, idx) => {
              const parallelWithPrev = idx > 0 && st.order === stages[idx - 1].order;
              return (
                <Fragment key={`${st.name}-${idx}`}>
                  {idx > 0 && (
                    <span className="wfm-stage-sep" aria-hidden>
                      {parallelWithPrev ? '//' : '→'}
                    </span>
                  )}
                  <span className="wfm-stage-chip" style={{background: tint.bg, color: tint.fg}}>
                    {st.name}
                  </span>
                </Fragment>
              );
            })}
          </Fragment>
        );
      })}
    </div>
  );
}

function WorkflowSetup() {
  const {user, notify} = useCrm();
  const canEdit = hasAuthority(user, 'CRM_WORKFLOW_EDIT');
  const [params, setParams] = useSearchParams();

  const [rows, setRows] = useState<WorkflowHeader[] | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Active view: list, create wizard, or edit wizard for an existing workflow id
  const [mode, setMode] = useState<'list' | 'create' | {editId: string}>(() => {
    const id = params.get('id');
    return id ? {editId: id} : 'list';
  });

  // Banner shown right after activating a workflow (A11)
  const [justActivated, setJustActivated] = useState<string | null>(null);

  // Drawers & dialogs (C2, C3, C4, C5)
  const [historyOf, setHistoryOf] = useState<WorkflowHeader | null>(null);
  const [showActivity, setShowActivity] = useState(false);
  const [switchOffOf, setSwitchOffOf] = useState<WorkflowHeader | null>(null);
  const [deleteOf, setDeleteOf] = useState<WorkflowHeader | null>(null);

  const reload = useCallback(async () => {
    const [list, cat] = await Promise.all([workflowApi.list(), workflowApi.catalog()]);
    setRows(list);
    setCatalog(cat);
  }, []);

  useEffect(() => {
    reload().catch(e => notify(e instanceof Error ? e.message : 'Could not load workflows'));
  }, [reload, notify]);

  const setOpenId = (id: string | null) => {
    setMode(id ? {editId: id} : 'list');
    const next = new URLSearchParams(params);
    if (id) next.set('id', id);
    else next.delete('id');
    setParams(next, {replace: true});
  };

  const activeWorkflow = useMemo(() => (rows ?? []).find(r => r.isActive) ?? null, [rows]);
  const counts = useMemo(() => {
    const all = rows ?? [];
    const active = all.filter(r => r.isActive).length;
    return {all: all.length, active, inactive: all.length - active};
  }, [rows]);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows ?? []).filter(r => {
      if (filter === 'ACTIVE' && !r.isActive) return false;
      if (filter === 'INACTIVE' && r.isActive) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, filter, search]);

  async function handleActivate(w: WorkflowHeader) {
    setBusyId(w.id);
    try {
      await workflowApi.activate(w.id);
      await refreshMandatoryRules();
      await reload();
      setJustActivated(w.name);
      notify(`"${w.name}" is now active`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not activate workflow');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDuplicate(w: WorkflowHeader) {
    setBusyId(w.id);
    try {
      const created = await workflowApi.duplicate(w.id);
      await reload();
      notify(`Duplicated as "${created.workflow.name}"`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not duplicate workflow');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(w: WorkflowHeader) {
    setBusyId(w.id);
    try {
      await workflowApi.remove(w.id);
      setDeleteOf(null);
      await reload();
      notify(`Deleted "${w.name}"`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete workflow');
    } finally {
      setBusyId(null);
    }
  }

  if (!rows || !catalog) {
    return (
      <div className="wfm wfm-shell">
        <div className="loading-strip" />
      </div>
    );
  }

  if (mode === 'create' || typeof mode === 'object') {
    const editId = typeof mode === 'object' ? mode.editId : null;
    return (
      <WorkflowWizard
        workflowId={editId}
        workflows={rows}
        catalog={catalog}
        canEdit={canEdit}
        notify={notify}
        onExit={async info => {
          setOpenId(null);
          if (info?.activatedName) setJustActivated(info.activatedName);
          await reload();
        }}
      />
    );
  }

  return (
    <div className="wfm wfm-shell">
      <header className="wfm-head">
        <div>
          <h1>Workflow</h1>
          <p>The route an application takes: steps, stages, and the fields, documents and approvals each stage needs.</p>
        </div>
        <div className="wfm-head-actions">
          <button type="button" className="wfm-btn secondary" onClick={() => setShowActivity(true)}>
            Activity log
          </button>
          {canEdit && (
            <button type="button" className="wfm-btn primary" onClick={() => {setJustActivated(null); setMode('create');}}>
              <Plus size={16} />
              Create workflow
            </button>
          )}
        </div>
      </header>

      {justActivated ? (
        <div className="wfm-banner success" role="status">
          <span className="wfm-banner-icon" aria-hidden>
            <CheckCircle2 size={18} />
          </span>
          <div>
            <strong>“{justActivated}” is now active</strong>
            <p>New applications use it from now on. You can switch back from the menu at any time.</p>
          </div>
        </div>
      ) : activeWorkflow ? (
        <div className="wfm-banner info">
          <span className="wfm-banner-icon" aria-hidden>
            <CheckCircle2 size={18} />
          </span>
          <div>
            <strong>
              New applications use: {activeWorkflow.name}
              {activeWorkflow.freezeVersion != null ? ` · v${activeWorkflow.freezeVersion}` : ''}
            </strong>
            <p>Changing the active workflow doesn’t affect applications that already started.</p>
          </div>
        </div>
      ) : (
        <div className="wfm-banner warn">
          <span className="wfm-banner-icon" aria-hidden>
            <AlertCircle size={18} />
          </span>
          <div>
            <strong>No active workflow yet</strong>
            <p>Create a workflow and activate it so new applications can start.</p>
          </div>
        </div>
      )}

      <div className="wfm-toolbar">
        <div className="wfm-tabs" role="tablist" aria-label="Filter workflows">
          {([
            ['ALL', `All ${counts.all}`],
            ['ACTIVE', `Active ${counts.active}`],
            ['INACTIVE', `Not active ${counts.inactive}`],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={filter === key} className={filter === key ? 'on' : ''} onClick={() => setFilter(key)}>
              {label}
            </button>
          ))}
        </div>

        <label className="wfm-search">
          <Search size={15} aria-hidden />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search workflow" aria-label="Search workflow" />
        </label>
      </div>

      <section className="wfm-table-card">
        <table className="wfm-table">
          <thead>
            <tr>
              <th>WORKFLOW</th>
              <th>STEPS &amp; STAGES</th>
              <th>RUNNING</th>
              <th>LAST SAVED</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={5} className="wfm-empty-row">
                  {rows.length === 0 ? 'No workflows yet. Create your first workflow to get started.' : 'No workflows match this filter.'}
                </td>
              </tr>
            )}
            {visibleRows.map(w => {
              const items: MenuItem[] = [];
              if (canEdit) {
                if (w.isActive) {
                  items.push({label: 'Switch off', onClick: () => setSwitchOffOf(w)});
                } else {
                  items.push({label: 'Set as active', tone: 'primary', onClick: () => void handleActivate(w)});
                }
                items.push({label: 'Duplicate', onClick: () => void handleDuplicate(w)});
              }
              items.push({label: 'History', onClick: () => setHistoryOf(w)});
              if (canEdit && !w.isActive) {
                items.push({label: 'Delete', tone: 'danger', onClick: () => setDeleteOf(w)});
              }

              const apps = w.applications ?? 0;
              return (
                <tr key={w.id} className={busyId === w.id ? 'busy' : ''}>
                  <td>
                    <div className="wfm-wf-name">
                      <strong>{w.name}</strong>
                      <span className={`wfm-status ${w.isActive ? 'active' : 'inactive'}`}>
                        <i aria-hidden />
                        {w.isActive ? 'Active' : 'Not active'}
                      </span>
                    </div>
                    <div className="wfm-wf-code">
                      {w.code}
                      {w.freezeVersion != null ? ` · v${w.freezeVersion}` : ''}
                    </div>
                  </td>
                  <td>
                    <StepsPreview flow={w.flow} />
                  </td>
                  <td>
                    {apps > 0 ? <strong className="wfm-running">{plural(apps, 'application')}</strong> : <span className="wfm-muted">None</span>}
                  </td>
                  <td className="wfm-date">{w.frozenAt ? dateOf(w.frozenAt) : '—'}</td>
                  <td className="wfm-row-actions">
                    <button type="button" className="wfm-btn secondary sm" onClick={() => setOpenId(w.id)}>
                      Open
                    </button>
                    <Menu items={items} label={`More actions for ${w.name}`} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {historyOf && <HistoryDrawer workflow={historyOf} onClose={() => setHistoryOf(null)} />}
      {showActivity && <ActivityDrawer onClose={() => setShowActivity(false)} />}

      {/* C4: Switch off – ditolak */}
      {switchOffOf && (
        <Dialog
          title="The active workflow can’t be switched off"
          subtitle={`${switchOffOf.name} · Active`}
          icon={
            <span className="wfm-dialog-badge warn" aria-hidden>
              <AlertCircle size={20} />
            </span>
          }
          onClose={() => setSwitchOffOf(null)}
          actions={
            <>
              <button type="button" className="wfm-btn secondary" onClick={() => setSwitchOffOf(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="wfm-btn primary"
                onClick={() => {
                  setSwitchOffOf(null);
                  setFilter('INACTIVE');
                }}
              >
                Choose another workflow
              </button>
            </>
          }
        >
          <p className="wfm-dialog-text">New applications always need one active workflow.</p>
          <p className="wfm-dialog-text">Set another workflow as active first — this one then becomes Not active.</p>
        </Dialog>
      )}

      {/* C5: Delete workflow */}
      {deleteOf && (
        <Dialog
          title="Delete workflow?"
          subtitle={`${deleteOf.name}${deleteOf.freezeVersion != null ? ` · v${deleteOf.freezeVersion}` : ''} · ${deleteOf.used ? 'used by applications' : 'not used yet'}`}
          onClose={() => setDeleteOf(null)}
          actions={
            <>
              <button type="button" className="wfm-btn secondary" onClick={() => setDeleteOf(null)}>
                Cancel
              </button>
              {!deleteOf.used && (
                <button
                  type="button"
                  className="wfm-btn danger"
                  disabled={busyId === deleteOf.id}
                  onClick={() => void handleDelete(deleteOf)}
                >
                  <Trash2 size={15} />
                  {busyId === deleteOf.id ? 'Deleting…' : 'Delete workflow'}
                </button>
              )}
            </>
          }
        >
          {deleteOf.used ? (
            <p className="wfm-dialog-text">
              This workflow was used by applications, so it can’t be deleted. It stays kept as Not active.
            </p>
          ) : (
            <>
              <p className="wfm-dialog-text">Its steps, stages and settings are removed for good.</p>
              <p className="wfm-dialog-text">Workflows that were used can’t be deleted, only kept Not active.</p>
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}

export default function WorkflowRoute() {
  return (
    <AccessGate authority="CRM_WORKFLOW_VIEW" page="Workflow">
      <WorkflowSetup />
    </AccessGate>
  );
}
