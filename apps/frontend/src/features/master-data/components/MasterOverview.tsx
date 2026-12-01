import {useCrm} from '@/features/crm/components/CrmProvider';
import {hasAuthority} from '@/shared/lib/auth';
import type {MasterItem} from '@liugong/shared';
import {ChevronRight, Search} from 'lucide-react';
import {useMemo, useState} from 'react';
import {MASTER_OVERVIEW_COLUMNS, type MasterCategoryDef} from '../catalogConfig';
import {formatCountLabel, formatMasterDate, type MasterOverviewMetaPayload} from '../masterFormat';

export function MasterOverview({
  data,
  meta,
  onSelect,
}: {
  data: Record<string, MasterItem[]>;
  meta: MasterOverviewMetaPayload | null;
  onSelect: (categoryId: string) => void;
}) {
  const {user} = useCrm();
  const [search, setSearch] = useState('');

  const query = search.trim().toLowerCase();

  const columns = useMemo(() => {
    const canSee = (cat: MasterCategoryDef) => !cat.requiresAuthority || hasAuthority(user, cat.requiresAuthority);
    const matches = (cat: MasterCategoryDef) => {
      if (!query) return true;
      return (
        cat.title.toLowerCase().includes(query) ||
        cat.sectionTitle.toLowerCase().includes(query) ||
        cat.subtitle.toLowerCase().includes(query) ||
        (cat.searchKeywords || '').toLowerCase().includes(query)
      );
    };
    return MASTER_OVERVIEW_COLUMNS.map(col => ({
      ...col,
      sections: col.sections
        .map(sec => ({
          ...sec,
          items: sec.items.filter(cat => canSee(cat) && matches(cat)),
        }))
        .filter(sec => sec.items.length > 0),
    }));
  }, [query, user]);

  const visibleCategoryCount = useMemo(
    () => columns.reduce((sum, col) => sum + col.sections.reduce((s, sec) => s + sec.items.length, 0), 0),
    [columns],
  );

  function badgeLabel(cat: MasterCategoryDef): string {
    if (cat.levelCount) {
      return formatCountLabel(cat.levelCount, 'level', 'levels');
    }
    if (cat.special === 'master-approval') {
      const count = meta ? meta.approvalsCount : 0;
      return meta ? formatCountLabel(count, 'item', 'items') : '—';
    }
    const count = cat.groupKey ? data[cat.groupKey]?.length || 0 : 0;
    return formatCountLabel(count, 'item', 'items');
  }

  return (
    <div className="master-overview">
      <div className="master-overview-head">
        <h2>Master data</h2>
        <p>Dropdown choices, documents and approval flows used across the CRM.</p>
      </div>

      <div className="master-overview-toolbar">
        <div className="master-search-box master-overview-search">
          <Search size={15} />
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Find a category, e.g. Branch, Currency"
            aria-label="Find a master data category"
          />
        </div>
        <div className="master-overview-meta">
          <span>{formatCountLabel(visibleCategoryCount, 'category', 'categories')}</span>
          {meta?.lastChangedAt && (
            <>
              <span aria-hidden="true">|</span>
              <span>
                last change {formatMasterDate(meta.lastChangedAt)}
                {meta.lastChangedBy ? ` by ${meta.lastChangedBy}` : ''}
              </span>
            </>
          )}
        </div>
      </div>

      {visibleCategoryCount === 0 ? (
        <div className="master-overview-empty">
          No categories match &ldquo;{search.trim()}&rdquo;. Try another keyword such as Branch, Legal, or Currency.
        </div>
      ) : (
        <div className="master-overview-grid">
          {columns.map(col => (
            <div key={col.id} className="master-overview-col">
              {col.sections.map(sec => (
                <section key={sec.id} className="master-overview-card" aria-label={sec.title}>
                  <header className="master-overview-card-head">
                    <span className="master-overview-card-title">{sec.title}</span>
                    <span className="master-overview-card-count">
                      {formatCountLabel(sec.items.length, 'category', 'categories')}
                    </span>
                  </header>
                  <div className="master-overview-list">
                    {sec.items.map(cat => (
                      <button
                        key={cat.id}
                        type="button"
                        className="master-overview-item"
                        onClick={() => onSelect(cat.id)}
                      >
                        <span className="master-overview-item-title">{cat.title}</span>
                        <span className="master-overview-item-right">
                          <span className="master-overview-item-count">{badgeLabel(cat)}</span>
                          <ChevronRight size={14} className="master-overview-item-chevron" />
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
