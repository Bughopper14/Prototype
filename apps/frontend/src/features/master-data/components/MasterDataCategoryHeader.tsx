import {Plus} from 'lucide-react';
import type {MasterCategoryDef} from '../catalogConfig';

export function MasterDataCategoryHeader({
  category,
  addLabel,
  onAdd,
  canAdd,
}: {
  category: MasterCategoryDef;
  addLabel?: string;
  onAdd?: () => void;
  canAdd?: boolean;
}) {
  return (
    <div className="master-detail-top">
      <div className="master-detail-header">
        <div className="master-detail-heading">
          <div className="master-detail-eyebrow">{category.sectionTitle}</div>
          <h2>{category.title}</h2>
          <p>{category.subtitle}</p>
        </div>

        {canAdd && onAdd && (
          <div className="master-detail-actions">
            <button type="button" className="master-add-primary-btn" onClick={onAdd}>
              <Plus size={15} />
              <span>{addLabel || `Add ${category.singular}`}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
