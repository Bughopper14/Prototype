import type {MasterItem} from '@liugong/shared';
import {EQUIPMENT_LEVELS} from '../../catalogConfig';
import {CatalogGroupView} from './CatalogGroupView';

export function EquipmentHierarchyView({
  levelKey,
  onSelectLevel,
  data,
  addTrigger,
}: {
  levelKey: string;
  onSelectLevel: (key: string) => void;
  data: Record<string, MasterItem[]>;
  addTrigger: number;
}) {
  return (
    <div className="master-equipment-wrap">
      <div className="master-level-tabs" role="tablist" aria-label="Unit and Asset hierarchy levels">
        {EQUIPMENT_LEVELS.map((lvl, index) => {
          const active = lvl.key === levelKey;
          const count = data[lvl.key]?.length || 0;
          return (
            <button
              key={lvl.key}
              type="button"
              role="tab"
              aria-selected={active}
              className={`master-level-tab ${active ? 'active' : ''}`}
              onClick={() => onSelectLevel(lvl.key)}
            >
              <span className="master-level-step">{index + 1}</span>
              <span>{lvl.title}</span>
              <span className="master-level-count">{count}</span>
            </button>
          );
        })}
      </div>

      <CatalogGroupView
        key={levelKey}
        groupKey={levelKey}
        data={data}
        hideHeader
        externalAddTrigger={addTrigger}
      />
    </div>
  );
}
