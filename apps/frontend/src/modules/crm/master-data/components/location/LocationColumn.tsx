/** One Miller column (Province, City / Regency, District, or Sub-District / Village). */
import {useCanManageMasterData} from '@/modules/crm/master-data/hooks/useCanManageMasterData';
import type {MasterItem} from '@liugong/shared';
import {ChevronRight, Pencil, Plus} from 'lucide-react';
import type {LocationLevel} from '../../hooks/useLocationLevels';

const EMPTY_PARENT_LABELS: Partial<Record<LocationLevel['key'], string>> = {
  city: 'Select a Province.',
  district: 'Select a City / Regency.',
  village: 'Select a District.',
};

const COLUMN_TITLES: Record<LocationLevel['key'], string> = {
  province: 'Province',
  city: 'City / Regency',
  district: 'District',
  village: 'Sub-District / Village',
};

function childSubtitle(key: LocationLevel['key'], item: MasterItem, countMap?: Map<string, number>): string {
  if (key === 'village') {
    return item.zipCode ? `ZIP ${item.zipCode}` : 'No ZIP linked';
  }
  const n = countMap?.get(item.value) || 0;
  if (key === 'province') return n === 1 ? '1 city' : `${n} cities`;
  if (key === 'city') return n === 1 ? '1 district' : `${n} districts`;
  return n === 1 ? '1 sub-district' : `${n} sub-districts`;
}

export function LocationColumn({
  level: {key, parent, items, selected},
  childCountMap,
  hasSearch,
  onSelect,
  onAdd,
  onEdit,
}: {
  level: LocationLevel;
  childCountMap?: Map<string, number>;
  hasSearch: boolean;
  onSelect: (value: string) => void;
  onAdd: () => void;
  onEdit: (item: MasterItem) => void;
}) {
  const canManage = useCanManageMasterData();
  const title = COLUMN_TITLES[key];

  return (
    <section className="region-col-card" aria-label={title}>
      <header className="region-col-head">
        <div className="region-col-title-group">
          <h4>{title}</h4>
          <span className="region-col-count">{items.length}</span>
        </div>
        {canManage && (
          <button
            type="button"
            className="region-col-add-btn"
            aria-label={`Add ${title}`}
            title={`Add ${title}`}
            onClick={onAdd}
          >
            <Plus size={16} />
          </button>
        )}
      </header>

      <div className="region-col-scroll">
        {items.map(x => {
          const isSelected = selected?.value === x.value;
          const subtitle = childSubtitle(key, x, childCountMap);
          return (
            <div
              key={x.value}
              className={`region-col-row ${isSelected ? 'selected' : ''} ${!x.active ? 'inactive' : ''}`}
            >
              <button
                type="button"
                className="region-col-row-btn"
                aria-pressed={isSelected}
                onClick={() => onSelect(x.value)}
              >
                <div className="region-col-row-main">
                  <span className="region-col-row-name">{x.name}</span>
                  <span className="region-col-row-sub">
                    {subtitle}
                    {key === 'province' && x.region ? `, ${x.region}` : ''}
                  </span>
                </div>
                <div className="region-col-row-right">
                  {!x.active && <span className="region-inactive-badge">Inactive</span>}
                  {key !== 'village' && <ChevronRight size={14} className="region-col-chevron" />}
                </div>
              </button>
              {canManage && (
                <button
                  type="button"
                  className="region-row-edit-btn"
                  aria-label={`Edit ${x.name}`}
                  title={`Edit ${x.name}`}
                  onClick={e => {
                    e.stopPropagation();
                    onEdit(x);
                  }}
                >
                  <Pencil size={13} />
                </button>
              )}
            </div>
          );
        })}

        {!items.length && (
          <div className="region-col-empty">
            {!parent
              ? EMPTY_PARENT_LABELS[key] || 'Select a region on the left.'
              : hasSearch
                ? 'No matching regions.'
                : `No ${title.toLowerCase()} in ${parent.name} yet.`}
          </div>
        )}
      </div>
    </section>
  );
}
