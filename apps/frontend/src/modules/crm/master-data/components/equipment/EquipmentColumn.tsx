/** One Miller column for Unit & Asset (Unit Category, Brand, Type, Model, or Asset Name). */
import {useCanManageMasterData} from '@/modules/crm/master-data/hooks/useCanManageMasterData';
import type {MasterItem} from '@liugong/shared';
import {ChevronRight, Pencil, Plus} from 'lucide-react';
import type {EquipmentLevel, EquipmentLevelKey} from '../../hooks/useEquipmentLevels';

const EMPTY_PARENT_LABELS: Partial<Record<EquipmentLevelKey, string>> = {
  brand: 'Select a Unit Category.',
  unitType: 'Select a Brand.',
  modelName: 'Select a Type.',
  assetName: 'Select a Model.',
};

const COLUMN_TITLES: Record<EquipmentLevelKey, string> = {
  unitCategory: 'Unit Category',
  brand: 'Brand',
  unitType: 'Type',
  modelName: 'Model',
  assetName: 'Asset Name',
};

function childSubtitle(key: EquipmentLevelKey, item: MasterItem, countMap?: Map<string, number>): string {
  if (key === 'assetName') {
    return item.value;
  }
  const n = countMap?.get(item.value) || 0;
  if (key === 'unitCategory') return n === 1 ? '1 brand' : `${n} brands`;
  if (key === 'brand') return n === 1 ? '1 type' : `${n} types`;
  if (key === 'unitType') return n === 1 ? '1 model' : `${n} models`;
  return n === 1 ? '1 asset' : `${n} assets`;
}

export function EquipmentColumn({
  level: {key, parent, items, selected},
  childCountMap,
  hasSearch,
  onSelect,
  onAdd,
  onEdit,
}: {
  level: EquipmentLevel;
  childCountMap?: Map<string, number>;
  hasSearch: boolean;
  onSelect: (value: string) => void;
  onAdd: () => void;
  onEdit: (item: MasterItem) => void;
}) {
  const canManage = useCanManageMasterData();
  const title = COLUMN_TITLES[key];
  const isLeaf = key === 'assetName';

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
                  <span className="region-col-row-sub">{subtitle}</span>
                </div>
                <div className="region-col-row-right">
                  {!x.active && <span className="region-inactive-badge">Inactive</span>}
                  {!isLeaf && <ChevronRight size={14} className="region-col-chevron" />}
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
            {key !== 'unitCategory' && !parent
              ? EMPTY_PARENT_LABELS[key] || 'Select an item on the left.'
              : hasSearch
                ? `No matching ${title.toLowerCase()}.`
                : parent
                  ? `No ${title.toLowerCase()} in ${parent.name} yet.`
                  : `No ${title.toLowerCase()} added yet.`}
          </div>
        )}
      </div>
    </section>
  );
}
