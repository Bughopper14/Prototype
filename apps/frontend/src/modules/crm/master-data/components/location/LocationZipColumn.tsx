/** 5th column (ZIP code) of the Indonesian Region Miller view. */
import {useMemo} from 'react';
import {useCanManageMasterData} from '@/modules/crm/master-data/hooks/useCanManageMasterData';
import type {MasterItem} from '@liugong/shared';
import {Pencil, Plus} from 'lucide-react';

function formatSubDistrictLabel(names: string[] | undefined): string {
  if (!names?.length) return 'No sub-district linked';
  if (names.length <= 2) return names.join(', ');
  return `${names.slice(0, 2).join(', ')} (+${names.length - 2})`;
}

export function LocationZipColumn({
  items,
  cityVillages = [],
  selectedCity,
  selectedVillage,
  hasSearch,
  onAdd,
  onEdit,
}: {
  items: MasterItem[];
  cityVillages?: MasterItem[];
  selectedCity?: MasterItem;
  selectedVillage?: MasterItem;
  hasSearch: boolean;
  onAdd: () => void;
  onEdit: (item: MasterItem) => void;
}) {
  const canManage = useCanManageMasterData();
  const linkedZip = selectedVillage?.zipCode;

  const villagesByZip = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const v of cityVillages) {
      if (!v.active || !v.zipCode) continue;
      const list = map.get(v.zipCode) || [];
      list.push(v.name);
      map.set(v.zipCode, list);
    }
    return map;
  }, [cityVillages]);

  return (
    <section className="region-col-card" aria-label="ZIP code">
      <header className="region-col-head">
        <div className="region-col-title-group">
          <h4>ZIP code</h4>
          <span className="region-col-count">{items.length}</span>
        </div>
        {canManage && (
          <button
            type="button"
            className="region-col-add-btn"
            aria-label="Add ZIP code"
            title="Add ZIP code"
            onClick={onAdd}
          >
            <Plus size={16} />
          </button>
        )}
      </header>

      <div className="region-col-scroll">
        {items.map(z => {
          const isLinked = !!linkedZip && linkedZip === z.value;
          return (
            <div
              key={`${z.parentValue || ''}|${z.value}`}
              className={`region-col-row ${isLinked ? 'selected' : ''} ${!z.active ? 'inactive' : ''}`}
            >
              <div className="region-zip-row-body">
                <div className="region-col-row-main">
                  <span className="region-zip-code">{z.value}</span>
                  <span className="region-col-row-sub">{formatSubDistrictLabel(villagesByZip.get(z.value))}</span>
                </div>
                <div className="region-col-row-right">
                  {isLinked && z.active && <span className="region-linked-badge">Village ZIP</span>}
                  {!z.active && <span className="region-inactive-badge">Inactive</span>}
                </div>
              </div>
              {canManage && (
                <button
                  type="button"
                  className="region-row-edit-btn"
                  aria-label={`Edit ZIP code ${z.value}`}
                  title={`Edit ${z.value}`}
                  onClick={() => onEdit(z)}
                >
                  <Pencil size={13} />
                </button>
              )}
            </div>
          );
        })}

        {!items.length && (
          <div className="region-col-empty">
            {!selectedCity
              ? 'Select a City / Regency.'
              : selectedVillage && !selectedVillage.zipCode
                ? `No ZIP code linked to ${selectedVillage.name} yet.`
                : hasSearch
                  ? 'No matching ZIP codes.'
                  : selectedVillage
                    ? `ZIP code ${selectedVillage.zipCode} for ${selectedVillage.name} is inactive or missing.`
                    : `No ZIP codes in ${selectedCity.name} yet.`}
          </div>
        )}
      </div>

      {canManage && (
        <div className="region-zip-footer">
          <button type="button" className="region-zip-add-footer-btn" onClick={onAdd}>
            <Plus size={14} />
            <span>Add ZIP code</span>
          </button>
        </div>
      )}
    </section>
  );
}
