import {useCrm} from '@/features/crm/components/CrmProvider';
import {hasAuthority} from '@/shared/lib/auth';
import type {MasterItem} from '@liugong/shared';
import {ArrowLeft, ChevronDown, ChevronRight, Plus, Search} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {ALL_MASTER_SECTIONS, type MasterCategoryDef} from '../catalogConfig';
import {formatCountLabel, type MasterOverviewMetaPayload} from '../masterFormat';

export function MasterDataCategoryHeader({
  category,
  data,
  meta,
  onBack,
  onSelectCategory,
  addLabel,
  onAdd,
  canAdd,
}: {
  category: MasterCategoryDef;
  data: Record<string, MasterItem[]>;
  meta: MasterOverviewMetaPayload | null;
  onBack: () => void;
  onSelectCategory: (categoryId: string) => void;
  addLabel?: string;
  onAdd?: () => void;
  canAdd?: boolean;
}) {
  const {user} = useCrm();
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!menuOpen) {
      setSearch('');
      setHasMoreBelow(false);
      return;
    }
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
      updateScrollHint();
    }, 20);
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  function updateScrollHint() {
    const el = listRef.current;
    if (!el) return setHasMoreBelow(false);
    setHasMoreBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 6);
  }

  const accessibleSections = useMemo(
    () =>
      ALL_MASTER_SECTIONS.map(sec => ({
        ...sec,
        items: sec.items.filter(item => !item.requiresAuthority || hasAuthority(user, item.requiresAuthority)),
      })).filter(sec => sec.items.length > 0),
    [user],
  );

  const totalCategoryCount = useMemo(
    () => accessibleSections.reduce((sum, sec) => sum + sec.items.length, 0),
    [accessibleSections],
  );

  const sections = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accessibleSections;
    return accessibleSections
      .map(sec => ({
        ...sec,
        items: sec.items.filter(
          item =>
            item.title.toLowerCase().includes(q) ||
            item.sectionTitle.toLowerCase().includes(q) ||
            (item.searchKeywords || '').toLowerCase().includes(q),
        ),
      }))
      .filter(sec => sec.items.length > 0);
  }, [accessibleSections, search]);

  useEffect(() => {
    if (menuOpen) updateScrollHint();
  }, [menuOpen, sections]);

  function rowCountLabel(item: MasterCategoryDef): string {
    if (item.levelCount) return formatCountLabel(item.levelCount, 'level', 'levels');
    if (item.special === 'master-approval') return meta ? String(meta.approvalsCount) : '—';
    return String(item.groupKey ? data[item.groupKey]?.length || 0 : 0);
  }

  return (
    <div className="master-detail-top">
      <div className="master-breadcrumb" role="navigation" aria-label="Breadcrumb">
        <button type="button" className="master-crumb-btn" onClick={onBack}>
          Master data
        </button>
        <ChevronRight size={13} className="master-crumb-sep" aria-hidden="true" />
        <button type="button" className="master-crumb-btn" onClick={onBack}>
          {category.sectionTitle}
        </button>
        <ChevronRight size={13} className="master-crumb-sep" aria-hidden="true" />
        <span className="master-crumb-current">{category.title}</span>
      </div>

      <div className="master-detail-header">
        <div className="master-detail-heading">
          <h2>{category.title}</h2>
          <p>{category.subtitle}</p>
        </div>

        <div className="master-detail-actions">
          <button
            type="button"
            className="master-back-btn"
            onClick={onBack}
            title="Back to Master data home screen"
          >
            <ArrowLeft size={14} />
            <span>Back to Master data</span>
          </button>

          <div className="master-switch-wrap" ref={wrapRef}>
            <button
              type="button"
              className="master-switch-btn"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => setMenuOpen(v => !v)}
            >
              <span>Switch category</span>
              <ChevronDown size={14} />
            </button>

            {menuOpen && (
              <div className="master-switch-popover" role="menu" aria-label="Switch category">
                <div className="master-switch-search-wrap">
                  <div className="master-switch-search">
                    <Search size={14} />
                    <input
                      ref={searchInputRef}
                      type="search"
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder={`Search ${totalCategoryCount} categories`}
                      aria-label={`Search ${totalCategoryCount} categories`}
                    />
                  </div>
                </div>
                <div className="master-switch-list" ref={listRef} onScroll={updateScrollHint}>
                  {sections.map(sec => (
                    <div key={sec.id} className="master-switch-group">
                      <div className="master-switch-group-title">{sec.title}</div>
                      {sec.items.map(item => {
                        const active = item.id === category.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="menuitem"
                            className={`master-switch-option ${active ? 'active' : ''}`}
                            onClick={() => {
                              setMenuOpen(false);
                              onSelectCategory(item.id);
                            }}
                          >
                            <span className="master-switch-option-title">{item.title}</span>
                            <span className="master-switch-option-count">{rowCountLabel(item)}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  {!sections.length && <div className="master-switch-empty">No matching category</div>}
                </div>
                {hasMoreBelow && !search.trim() && (
                  <div className="master-switch-footer-hint">Scroll for more categories</div>
                )}
              </div>
            )}
          </div>

          {canAdd && onAdd && (
            <button type="button" className="master-add-primary-btn" onClick={onAdd}>
              <Plus size={15} />
              <span>{addLabel || `Add ${category.singular}`}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
