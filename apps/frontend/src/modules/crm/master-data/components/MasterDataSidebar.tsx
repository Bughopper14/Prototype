import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {hasAuthority} from '@/shared/lib/auth';
import type {MasterItem} from '@liugong/shared';
import {
  Banknote,
  Briefcase,
  ChevronsLeft,
  ChevronsRight,
  FileCheck,
  FileText,
  LayoutGrid,
  ListChecks,
  MapPin,
  Search,
  User,
  type LucideIcon,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {ALL_MASTER_SECTIONS, type MasterCategoryDef, type MasterSectionDef} from '../catalogConfig';
import type {MasterOverviewMetaPayload} from '../masterFormat';

const COLLAPSE_STORAGE_KEY = 'crm.masterSidebarCollapsed';

const SECTION_ICONS: Record<string, LucideIcon> = {
  'customer-pic': User,
  'project-asset': Briefcase,
  legal: FileText,
  financing: Banknote,
  general: LayoutGrid,
  address: MapPin,
  'documents-approval': FileCheck,
  'business-rules': ListChecks,
};

function readInitialCollapsed(): boolean {
  try {
    const saved = window.localStorage.getItem(COLLAPSE_STORAGE_KEY);
    return saved === null ? true : saved === '1';
  } catch {
    return true;
  }
}

/** Collapsible static left navigation menu (icon rail or expanded list) shown across Master Data. */
export function MasterDataSidebar({
  activeCategoryId,
  data,
  meta,
  onSelect,
}: {
  activeCategoryId: string;
  data: Record<string, MasterItem[]>;
  meta: MasterOverviewMetaPayload | null;
  onSelect: (categoryId: string) => void;
}) {
  const {user} = useCrm();
  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);
  const [search, setSearch] = useState('');
  const [flyout, setFlyout] = useState<{sectionId: string; top: number; left: number} | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);

  const accessibleSections = useMemo(
    () =>
      ALL_MASTER_SECTIONS.map(sec => ({
        ...sec,
        items: sec.items.filter(
          item => !item.requiresAuthority || hasAuthority(user, item.requiresAuthority),
        ),
      })).filter(sec => sec.items.length > 0),
    [user],
  );

  const visibleSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accessibleSections;
    return accessibleSections
      .map(sec => ({
        ...sec,
        items: sec.items.filter(
          item =>
            item.title.toLowerCase().includes(q) ||
            item.sectionTitle.toLowerCase().includes(q) ||
            item.subtitle.toLowerCase().includes(q) ||
            (item.searchKeywords || '').toLowerCase().includes(q),
        ),
      }))
      .filter(sec => sec.items.length > 0);
  }, [accessibleSections, search]);

  const activeSectionId = useMemo(
    () => accessibleSections.find(sec => sec.items.some(item => item.id === activeCategoryId))?.id || '',
    [accessibleSections, activeCategoryId],
  );

  const flyoutSection: MasterSectionDef | undefined = useMemo(
    () => (flyout ? accessibleSections.find(sec => sec.id === flyout.sectionId) : undefined),
    [accessibleSections, flyout],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_STORAGE_KEY, collapsed ? '1' : '0');
    } catch {}
    if (!collapsed) setFlyout(null);
  }, [collapsed]);

  useEffect(() => {
    if (!flyout) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (flyoutRef.current?.contains(target) || railRef.current?.contains(target)) return;
      setFlyout(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFlyout(null);
    };
    const closeFlyout = () => setFlyout(null);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', closeFlyout);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', closeFlyout);
    };
  }, [flyout]);

  function itemCount(item: MasterCategoryDef): string {
    if (item.levelCount) return String(item.levelCount);
    if (item.special === 'master-approval') return meta ? String(meta.approvalsCount) : '—';
    if (item.special === 'business-rules') return meta ? String(meta.businessRulesCount) : '—';
    if (item.special === 'form-field-rules') return meta ? String(meta.ruleFieldsCount) : '—';
    if (item.special === 'document-rules') return meta ? String(meta.ruleDocumentsCount) : '—';
    if (item.special === 'document-mapping') return meta ? String(meta.documentMappingsCount) : '—';
    return String(item.groupKey ? data[item.groupKey]?.length || 0 : 0);
  }

  function toggleSectionFlyout(sectionId: string, buttonEl: HTMLButtonElement) {
    if (flyout?.sectionId === sectionId) {
      setFlyout(null);
      return;
    }
    const rect = buttonEl.getBoundingClientRect();
    const isNarrow = window.innerWidth <= 860;
    const estimatedHeight = 280;
    const top = isNarrow
      ? Math.min(rect.bottom + 8, window.innerHeight - estimatedHeight)
      : Math.max(66, Math.min(rect.top, window.innerHeight - estimatedHeight));
    const left = isNarrow ? Math.max(12, Math.min(rect.left, window.innerWidth - 260)) : rect.right + 10;
    setFlyout({sectionId, top, left});
  }

  function handleSelectCategory(categoryId: string) {
    setFlyout(null);
    onSelect(categoryId);
  }

  if (collapsed) {
    return (
      <aside className="master-sidebar is-collapsed" aria-label="Master data categories">
        <div className="master-sidebar-inner master-rail-inner" ref={railRef}>
          <button
            type="button"
            className="master-sidebar-toggle-btn"
            onClick={() => setCollapsed(false)}
            title="Expand menu"
            aria-label="Expand master data menu"
            aria-expanded={false}
          >
            <ChevronsRight size={15} />
          </button>

          <nav className="master-rail-nav" aria-label="Master data groups">
            {accessibleSections.map(sec => {
              const Icon = SECTION_ICONS[sec.id] || FileText;
              const hasActiveItem = sec.id === activeSectionId;
              const isOpen = flyout?.sectionId === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  className={`master-rail-group-btn ${hasActiveItem ? 'active' : ''} ${isOpen ? 'is-open' : ''}`}
                  title={sec.title}
                  aria-label={sec.title}
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  onClick={e => toggleSectionFlyout(sec.id, e.currentTarget)}
                >
                  <Icon size={18} strokeWidth={1.9} />
                </button>
              );
            })}
          </nav>
        </div>

        {flyout && flyoutSection && (
          <div
            ref={flyoutRef}
            className="master-rail-flyout"
            role="menu"
            aria-label={flyoutSection.title}
            style={{top: flyout.top, left: flyout.left}}
          >
            <div className="master-rail-flyout-head">
              {(() => {
                const FlyoutIcon = SECTION_ICONS[flyoutSection.id] || FileText;
                return <FlyoutIcon size={14} />;
              })()}
              <span>{flyoutSection.title}</span>
            </div>
            <div className="master-rail-flyout-list">
              {flyoutSection.items.map(item => {
                const active = item.id === activeCategoryId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    className={`master-sidebar-item ${active ? 'active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => handleSelectCategory(item.id)}
                  >
                    <span className="master-sidebar-item-title">{item.title}</span>
                    <span className="master-sidebar-item-count">{itemCount(item)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </aside>
    );
  }

  return (
    <aside className="master-sidebar" aria-label="Master data categories">
      <div className="master-sidebar-inner">
        <div className="master-sidebar-head">
          <div className="master-sidebar-head-row">
            <h2>Master data</h2>
            <button
              type="button"
              className="master-sidebar-toggle-btn is-compact"
              onClick={() => setCollapsed(true)}
              title="Collapse menu"
              aria-label="Collapse master data menu"
              aria-expanded={true}
            >
              <ChevronsLeft size={15} />
            </button>
          </div>
          <p>Dropdown choices &amp; approval flows.</p>
          <div className="master-search-box master-sidebar-search">
            <Search size={14} />
            <input name="searchCategory"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Find a category"
              aria-label="Find a category"
            />
          </div>
        </div>

        <nav className="master-sidebar-nav" aria-label="Master data sections">
          {visibleSections.map(sec => {
            const Icon = SECTION_ICONS[sec.id] || FileText;
            return (
              <div key={sec.id} className="master-sidebar-section">
                <div className="master-sidebar-section-title">
                  <Icon size={13} className="master-sidebar-section-icon" aria-hidden="true" />
                  <span>{sec.title}</span>
                </div>
                <div className="master-sidebar-list">
                  {sec.items.map(item => {
                    const active = item.id === activeCategoryId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`master-sidebar-item ${active ? 'active' : ''}`}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => handleSelectCategory(item.id)}
                      >
                        <span className="master-sidebar-item-title">{item.title}</span>
                        <span className="master-sidebar-item-count">{itemCount(item)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {!visibleSections.length && <div className="master-sidebar-empty">No matching category</div>}
        </nav>
      </div>
    </aside>
  );
}
