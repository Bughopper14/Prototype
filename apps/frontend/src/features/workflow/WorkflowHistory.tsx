/** Right drawers for workflow History (C2) and Activity log (C3). */
import {CheckCircle2} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {ApplicationsDialog} from '@/shared/ui/ApplicationsDialog';
import {workflowApi, type WorkflowHeader, type WorkflowHistoryRow, type WorkflowLogRow, type WorkflowVersion} from './api';
import {dateOf, dateTimeOf, plural, timeOf} from './model';
import {Drawer} from './ui';
import {VersionDetail} from './VersionDetail';

const ACTION_LABEL: Record<string, string> = {
  CREATE: 'Created',
  EDIT: 'Saved',
  RENAME: 'Renamed',
  ACTIVATE: 'Set as active',
  DEACTIVATE: 'Switched off',
  DELETE: 'Deleted',
};

function dayHeading(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, now)) return 'TODAY';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return 'YESTERDAY';
  return dateOf(iso).toUpperCase();
}

/** C2: Version history and activity timeline of one workflow. */
export function HistoryDrawer({workflow, onClose}: {workflow: WorkflowHeader; onClose: () => void}) {
  const [versions, setVersions] = useState<WorkflowHistoryRow[] | null>(null);
  const [activity, setActivity] = useState<WorkflowLogRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appsOf, setAppsOf] = useState<WorkflowHistoryRow | null>(null);
  const [detail, setDetail] = useState<WorkflowVersion | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([workflowApi.history(workflow.id), workflowApi.activity(workflow.id)])
      .then(([v, a]) => {
        if (!live) return;
        setVersions(v);
        setActivity(a);
      })
      .catch(e => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [workflow.id]);

  async function openVersion(freezeId: string) {
    setOpeningId(freezeId);
    try {
      setDetail(await workflowApi.version(workflow.id, freezeId));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <>
      <Drawer title="History" subtitle={workflow.name} onClose={onClose}>
        {error && <p className="wfm-err">{error}</p>}
        {!versions && !error && <p className="wfm-muted">Loading history…</p>}

        {versions && (
          <div className="wfm-ver-list">
            {versions.length === 0 && <p className="wfm-muted">No versions saved yet.</p>}
            {versions.map(v => {
              const isActiveVer = workflow.isActive && v.isLatest;
              const changes = v.changes ?? [];
              return (
                <article key={v.id} className="wfm-ver-card">
                  <div className="wfm-ver-head">
                    <div className="wfm-ver-left">
                      <strong>v{v.freezeVersion}</strong>
                      {isActiveVer ? (
                        <span className="wfm-pill active">Active</span>
                      ) : v.isLatest ? (
                        <span className="wfm-pill latest">Latest</span>
                      ) : null}
                    </div>
                    <span className="wfm-ver-meta">
                      {v.by ? `${v.by} · ` : ''}
                      {dateTimeOf(v.at)}
                    </span>
                  </div>

                  <ul className="wfm-ver-bullets">
                    {v.action === 'CREATED' ? (
                      <li>First version of this workflow</li>
                    ) : changes.length === 0 ? (
                      <li>Saved without changes</li>
                    ) : (
                      changes.slice(0, 5).map((c, idx) => (
                        <li key={idx}>
                          {c.label}
                          {c.detail ? ` (${c.detail})` : ''}
                        </li>
                      ))
                    )}
                    {changes.length > 5 && <li>and {changes.length - 5} more changes</li>}
                  </ul>

                  <div className="wfm-ver-foot">
                    <button
                      type="button"
                      className="wfm-link"
                      disabled={openingId === v.id}
                      onClick={() => void openVersion(v.id)}
                    >
                      {openingId === v.id ? 'Opening…' : 'View version'}
                    </button>
                    {v.applications > 0 ? (
                      <button type="button" className="wfm-ver-apps" onClick={() => setAppsOf(v)}>
                        {plural(v.applications, 'application')} running
                      </button>
                    ) : (
                      <span className="wfm-ver-apps muted">No applications</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {activity && activity.length > 0 && (
          <section className="wfm-act-section">
            <h3>ACTIVITY</h3>
            <ol className="wfm-act-timeline">
              {activity.map((row, idx) => (
                <li key={idx}>
                  <span className="wfm-act-dot" aria-hidden>
                    <CheckCircle2 size={16} />
                  </span>
                  <div className="wfm-act-copy">
                    <strong>
                      {row.action === 'EDIT' && row.version != null ? `v${row.version} saved` : (ACTION_LABEL[row.action] ?? row.action)}
                    </strong>
                    <span>{row.by ? `by ${row.by}` : row.summary}</span>
                  </div>
                  <time>{dateTimeOf(row.at)}</time>
                </li>
              ))}
            </ol>
          </section>
        )}
      </Drawer>

      {appsOf && (
        <ApplicationsDialog
          title={`Applications on ${workflow.name} · v${appsOf.freezeVersion}`}
          load={(q, page) => workflowApi.versionApplications(workflow.id, appsOf.id, q, page)}
          onClose={() => setAppsOf(null)}
        />
      )}
      {detail && <VersionDetail version={detail} onClose={() => setDetail(null)} />}
    </>
  );
}

/** C3: Activity log across all workflows, filterable by workflow and time range. */
export function ActivityDrawer({onClose}: {onClose: () => void}) {
  const [rows, setRows] = useState<WorkflowLogRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wfFilter, setWfFilter] = useState('ALL');
  const [range, setRange] = useState<'7' | '30' | 'ALL'>('30');

  useEffect(() => {
    let live = true;
    workflowApi
      .activity()
      .then(data => live && setRows(data))
      .catch(e => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, []);

  const workflowNames = useMemo(() => {
    if (!rows) return [];
    const seen = new Map<string, string>();
    for (const r of rows) {
      const label = r.name || r.code;
      if (!seen.has(r.code)) seen.set(r.code, label);
    }
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  const grouped = useMemo(() => {
    if (!rows) return [];
    const cutoff = range === 'ALL' ? 0 : Date.now() - Number(range) * 86_400_000;
    const filtered = rows.filter(r => {
      if (wfFilter !== 'ALL' && r.code !== wfFilter) return false;
      if (cutoff && new Date(r.at).getTime() < cutoff) return false;
      return true;
    });
    const groups: {day: string; items: WorkflowLogRow[]}[] = [];
    for (const item of filtered) {
      const day = dayHeading(item.at);
      const last = groups[groups.length - 1];
      if (last && last.day === day) last.items.push(item);
      else groups.push({day, items: [item]});
    }
    return groups;
  }, [rows, wfFilter, range]);

  return (
    <Drawer
      title="Activity log"
      subtitle="Every change to every workflow"
      onClose={onClose}
      tools={
        <>
          <select aria-label="Filter by workflow" value={wfFilter} onChange={e => setWfFilter(e.target.value)}>
            <option value="ALL">All workflows</option>
            {workflowNames.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
          <select aria-label="Filter by date range" value={range} onChange={e => setRange(e.target.value as '7' | '30' | 'ALL')}>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="ALL">All time</option>
          </select>
        </>
      }
    >
      {error && <p className="wfm-err">{error}</p>}
      {!rows && !error && <p className="wfm-muted">Loading activity…</p>}
      {rows && grouped.length === 0 && <p className="wfm-muted">No activity in this period.</p>}
      {grouped.map(g => (
        <section key={g.day} className="wfm-log-day">
          <h3>{g.day}</h3>
          <ol>
            {g.items.map((r, i) => {
              const title = r.action === 'EDIT' && r.version != null ? `v${r.version} saved` : (ACTION_LABEL[r.action] ?? r.action);
              const meta = [r.name || r.code, r.version != null ? `v${r.version}` : null, r.by ? `by ${r.by}` : null].filter(Boolean).join(' · ');
              return (
                <li key={i}>
                  <div className="wfm-log-copy">
                    <strong>{title}</strong>
                    <span>{meta}</span>
                    {r.summary && <small>{r.summary}</small>}
                  </div>
                  <time>{timeOf(r.at)}</time>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </Drawer>
  );
}
