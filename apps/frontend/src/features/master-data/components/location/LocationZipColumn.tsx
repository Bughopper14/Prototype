/** 5th column (ZIP code) of the Indonesian Region Miller view. */
import {useCanManageMasterData} from '@/features/master-data/hooks/useCanManageMasterData';
import type {MasterItem} from '@liugong/shared';
import {Pencil, Plus} from 'lucide-react';

export function LocationZipColumn({
  items,
  selectedCity,
  selectedVillage,
  hasSearch,
  onAdd,
  onEdit,
}: {
  items: MasterItem[];
  selectedCity?: MasterItem;
  selectedVillage?: MasterItem;
  hasSearch: boolean;
  onAdd: () => void;
  onEdit: (item: MasterItem) => void;
}) {
  const canManage = useCanManageMasterData();
  const linkedZip = selectedVillage?.zipCode;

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
                  <span className="region-col-row-sub">{z.name}</span>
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
