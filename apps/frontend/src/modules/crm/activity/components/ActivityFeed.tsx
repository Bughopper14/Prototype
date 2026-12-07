/**
 * The audit trail, newest first and grouped by day. Filtered by stage (or the whole application), item, action, person and date; on the
 * page of every application also by application. Read only: there is nothing to mark.
 */
import {ActivityChanges} from '@/modules/crm/activity/components/feed/card/ActivityChanges';
import {MultiSelectFilter} from '@/shared/ui/MultiSelectFilter';
import {formatClock, formatDay, getActionBadge} from '@/modules/crm/activity/lib/activity-format';
import {type SystemActivity} from '@/modules/crm/activity/lib/types';
import {DateRangeFilter} from '@/modules/crm/applications/components/DateRangeFilter';
import {ArrowUpRight} from 'lucide-react';
import {Fragment, useMemo, useState} from 'react';
import './ActivityFeed.css';

const PAGE = 50;

interface ActivityPageProps {
  activities: SystemActivity[];
  onOpen: (applicationId: string, tabIndex?: number) => void;
  /** The stages of the application, in order. Left out on the page of every application: the stages of the entries are offered. */
  stages?: {code: string; name: string}[];
  /** Show which application each entry belongs to, and filter by it. */
  showApplication?: boolean;
  title?: string;
  subtitle?: string;
  emptyMessage?: string;
}

const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
const applicationOf = (a: SystemActivity) => a.applicationNumber || a.applicationId || '';

type Key = 'stage' | 'item' | 'action' | 'person' | 'application';
type Chosen = Record<Key, string[]>;

const NOTHING: Chosen = {stage: [], item: [], action: [], person: [], application: []};
const KEYS = Object.keys(NOTHING) as Key[];
const VALUE_OF: Record<Key, (a: SystemActivity) => string> = {
  stage: a => a.stage || '',
  item: a => a.section || '',
  action: a => getActionBadge(a.actionType).label,
  person: a => a.actionBy || '',
  application: applicationOf,
};

/** Does the entry pass every filter, leaving `except` out? A filter with nothing chosen lets everything through. */
const passes = (a: SystemActivity, chosen: Chosen, except?: Key) => KEYS.every(k => k === except || !chosen[k].length || chosen[k].includes(VALUE_OF[k](a)));

export function ActivityPage({activities, onOpen, stages, showApplication, title, subtitle, emptyMessage}: ActivityPageProps) {
  const [chosen, setChosen] = useState<Chosen>(NOTHING);
  const [dates, setDates] = useState<{from: Date | null; to: Date | null}>({from: null, to: null});
  const [shown, setShown] = useState(PAGE);

  const stageOptions = useMemo(() => {
    if (stages) return stages;
    const found = new Map<string, {code: string; name: string; order: number}>();
    for (const a of activities) if (a.stage) found.set(a.stage, {code: a.stage, name: a.stageName || a.stage, order: a.stageOrder ?? 0});
    return [...found.values()].sort((a, b) => a.order - b.order);
  }, [stages, activities]);
  const items = useMemo(() => unique(activities.map(a => a.section)), [activities]);
  const actions = useMemo(() => unique(activities.map(VALUE_OF.action)), [activities]);
  const people = useMemo(() => unique(activities.map(a => a.actionBy)), [activities]);
  const applications = useMemo(() => {
    const found = new Map(activities.map(a => [applicationOf(a), `${applicationOf(a)} ${a.companyName}`.trim()]));
    return [...found].filter(([value]) => value).sort((a, b) => a[0].localeCompare(b[0]));
  }, [activities]);

  // whole days: from the start of the first to the end of the last
  const first = dates.from ? new Date(dates.from).setHours(0, 0, 0, 0) : -Infinity;
  const last = dates.to ? new Date(dates.to).setHours(23, 59, 59, 999) : Infinity;
  const inDates = activities.filter(a => {
    const at = new Date(a.timestamp).getTime();
    return at >= first && at <= last;
  });
  const list = inDates.filter(a => passes(a, chosen));
  const visible = list.slice(0, shown);
  const isFiltered = KEYS.some(k => chosen[k].length) || !!(dates.from || dates.to);
  const columns = showApplication ? 8 : 7;

  /** The options of one filter, each with its number of entries under the other filters. */
  const optionsOf = (key: Key, options: {value: string; label: string}[]) => {
    const others = inDates.filter(a => passes(a, chosen, key));
    return options.map(o => ({...o, count: others.filter(a => VALUE_OF[key](a) === o.value).length}));
  };
  const choose = (next: Chosen) => {
    setChosen(next);
    setShown(PAGE);
  };
  const set = (key: Key) => (values: string[]) => choose({...chosen, [key]: values});
  const chooseDates = (from: Date | null, to: Date | null) => {
    setDates({from, to});
    setShown(PAGE);
  };

  const counter = (
    <span className="af-count">
      {list.length} {list.length === 1 ? 'entry' : 'entries'}
    </span>
  );

  return (
    <section className="af-card" aria-label="Activity">
      {(title || subtitle) && (
        <div className="af-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {counter}
        </div>
      )}

      <div className={`app-table-toolbar af-toolbar${title || subtitle ? ' below-head' : ''}`}>
        {showApplication && (
          <MultiSelectFilter
            label="Application"
            noun={['application', 'applications']}
            wide
            applyMode="draft"
            searchable={6}
            options={optionsOf('application', applications.map(([value, label]) => ({value, label})))}
            selected={chosen.application}
            onChange={set('application')}
          />
        )}
        <MultiSelectFilter
          label="Stage"
          noun={['stage', 'stages']}
          allLabel={showApplication ? 'All' : 'Whole application'}
          applyMode="draft"
          searchable={6}
          options={optionsOf('stage', stageOptions.map(s => ({value: s.code, label: s.name})))}
          selected={chosen.stage}
          onChange={set('stage')}
        />
        <MultiSelectFilter label="Item" noun={['item', 'items']} applyMode="draft" searchable={6} options={optionsOf('item', items.map(v => ({value: v, label: v})))} selected={chosen.item} onChange={set('item')} />
        <MultiSelectFilter label="Action" noun={['action', 'actions']} applyMode="draft" searchable={6} options={optionsOf('action', actions.map(v => ({value: v, label: v})))} selected={chosen.action} onChange={set('action')} />
        <MultiSelectFilter label="Person" noun={['person', 'people']} applyMode="draft" searchable={6} options={optionsOf('person', people.map(v => ({value: v, label: v})))} selected={chosen.person} onChange={set('person')} />
        <DateRangeFilter from={dates.from} to={dates.to} onChange={chooseDates} footerLabel="Activity date" />
        {isFiltered && (
          <button
            type="button"
            className="app-table-clear-all"
            onClick={() => {
              choose(NOTHING);
              chooseDates(null, null);
            }}
          >
            Clear all
          </button>
        )}
        {!title && !subtitle && <div className="af-toolbar-count">{counter}</div>}
      </div>

      {list.length === 0 ? (
        <div className="af-empty">{activities.length === 0 ? emptyMessage || 'No activity yet.' : 'No activity matches these filters.'}</div>
      ) : (
        <div className="af-scroll">
          <table className="af-table">
            <thead>
              <tr>
                <th className="af-time">Time</th>
                <th className="af-person">Person</th>
                <th className="af-action">Action</th>
                {showApplication && <th className="af-app">Application</th>}
                <th className="af-item">Item</th>
                <th className="af-stage">Stage</th>
                <th>Activity</th>
                <th className="af-open" aria-label="Open" />
              </tr>
            </thead>
            <tbody>
              {visible.map((a, i) => {
                const badge = getActionBadge(a.actionType);
                const day = formatDay(a.timestamp);
                return (
                  <Fragment key={a.id}>
                    {(i === 0 || formatDay(visible[i - 1].timestamp) !== day) && (
                      <tr className="af-day">
                        <td colSpan={columns}>{day}</td>
                      </tr>
                    )}
                    <tr>
                      <td className="af-time">{formatClock(a.timestamp)}</td>
                      <td>
                        <strong>{a.actionBy || '-'}</strong>
                        <small>{a.userRole}</small>
                      </td>
                      <td>
                        <span className="af-badge" style={{background: badge.bg, color: badge.text}}>
                          {badge.label}
                        </span>
                      </td>
                      {showApplication && (
                        <td>
                          <strong>{a.companyName || '-'}</strong>
                          <small>{a.applicationNumber}</small>
                        </td>
                      )}
                      <td>
                        <strong>{a.section || '-'}</strong>
                      </td>
                      <td>{a.stageName || '-'}</td>
                      <td className="af-what">
                        <div>{a.title}</div>
                        {a.details && <p>{a.details}</p>}
                        <ActivityChanges item={a} />
                      </td>
                      <td className="af-open">
                        {a.applicationId && (showApplication || a.tabIndex != null) && (
                          <button type="button" className="af-link" onClick={() => onOpen(a.applicationId!, a.tabIndex ?? undefined)} title="Open where this happened">
                            Open <ArrowUpRight size={12} />
                          </button>
                        )}
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {list.length > visible.length && (
        <div className="af-more">
          <button type="button" className="af-link" onClick={() => setShown(n => n + PAGE)}>
            Show {Math.min(PAGE, list.length - visible.length)} more
          </button>
        </div>
      )}
    </section>
  );
}
