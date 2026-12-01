import {useCrm} from '@/features/crm/components/CrmProvider';
import {MasterApprovals} from '@/features/master-approval/MasterApprovalPage';
import {useCanManageMasterData} from '@/features/master-data/hooks/useCanManageMasterData';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {masterDataHref} from '@/shared/lib/routes';
import {useMasterData} from '@/shared/master-data';
import {useCallback, useEffect, useState} from 'react';
import {useNavigate, useParams} from 'react-router';
import {
  ALL_MASTER_CATEGORIES,
  categorySlug,
  DEFAULT_MASTER_CATEGORY_ID,
  EQUIPMENT_LEVELS,
  equipmentLevelSlug,
  findCategoryById,
  resolveCategoryParam,
  type MasterCategoryDef,
} from '../catalogConfig';
import type {MasterOverviewMetaPayload} from '../masterFormat';
import {MasterDataCategoryHeader} from './MasterDataCategoryHeader';
import {MasterDataSidebar} from './MasterDataSidebar';
import {CatalogGroupView} from './catalog/CatalogGroupView';
import {EquipmentHierarchyView} from './catalog/EquipmentHierarchyView';
import {LocationConfiguration} from './location/LocationConfiguration';

export function MasterDataWorkspace() {
  const {user} = useCrm();
  const data = useMasterData();
  const canManage = useCanManageMasterData();
  const canEditApprovals = hasAuthority(user, 'CRM_MASTER-APPROVAL_EDIT');
  const {category: categoryParam, level: levelParam} = useParams();
  const navigate = useNavigate();

  const {categoryId, equipmentLevel} = resolveCategoryParam(categoryParam, levelParam);
  const [addTrigger, setAddTrigger] = useState(0);
  const [overviewMeta, setOverviewMeta] = useState<MasterOverviewMetaPayload | null>(null);

  const loadOverview = useCallback(() => {
    let active = true;
    api('/master-data/overview')
      .then((res: MasterOverviewMetaPayload) => {
        if (active) setOverviewMeta(res);
      })
      .catch(() => {
        if (active) setOverviewMeta(null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => loadOverview(), [data, categoryId, loadOverview]);

  const canSee = (cat: MasterCategoryDef) => !cat.requiresAuthority || hasAuthority(user, cat.requiresAuthority);
  const requestedCategory = categoryId ? findCategoryById(categoryId) : undefined;
  const visibleCategory = requestedCategory && canSee(requestedCategory) ? requestedCategory : undefined;
  const defaultCategory = findCategoryById(DEFAULT_MASTER_CATEGORY_ID);
  const activeCategory =
    visibleCategory ||
    (defaultCategory && canSee(defaultCategory) ? defaultCategory : ALL_MASTER_CATEGORIES.find(canSee));

  function openCategory(id: string) {
    if (EQUIPMENT_LEVELS.some(lvl => lvl.key === id)) {
      navigate(masterDataHref('unit-asset', equipmentLevelSlug(id)));
    } else if (id === 'equipment') {
      navigate(masterDataHref('unit-asset'));
    } else {
      navigate(masterDataHref(categorySlug(id)));
    }
  }

  function selectEquipmentLevel(levelKey: string) {
    navigate(masterDataHref('unit-asset', equipmentLevelSlug(levelKey)));
  }

  if (!activeCategory) return null;

  const activeEquipmentLevel = EQUIPMENT_LEVELS.find(lvl => lvl.key === equipmentLevel) || EQUIPMENT_LEVELS[0];
  const isApprovalView = activeCategory.special === 'master-approval';
  const canHeaderAdd = isApprovalView
    ? canEditApprovals
    : canManage && (!activeCategory.special || activeCategory.special === 'equipment');
  const addButtonLabel = isApprovalView
    ? 'New approval'
    : activeCategory.special === 'equipment'
      ? `Add ${activeEquipmentLevel.singular}`
      : `Add ${activeCategory.singular}`;

  return (
    <div className="master-split-layout">
      <MasterDataSidebar
        activeCategoryId={activeCategory.id}
        data={data}
        meta={overviewMeta}
        onSelect={openCategory}
      />

      <section className="master-main-pane" aria-label={activeCategory.title}>
        <MasterDataCategoryHeader
          category={activeCategory}
          canAdd={canHeaderAdd}
          addLabel={addButtonLabel}
          onAdd={() => setAddTrigger(n => n + 1)}
        />

        {activeCategory.special === 'location' ? (
          <div className="master-detail-body">
            <LocationConfiguration embedded />
          </div>
        ) : isApprovalView ? (
          <div className="master-detail-approval-body">
            <MasterApprovals
              hideHeaderActions
              externalAddTrigger={addTrigger}
              onChanged={loadOverview}
            />
          </div>
        ) : activeCategory.special === 'equipment' ? (
          <EquipmentHierarchyView
            levelKey={equipmentLevel}
            onSelectLevel={selectEquipmentLevel}
            data={data}
            addTrigger={addTrigger}
          />
        ) : (
          <CatalogGroupView
            key={activeCategory.groupKey}
            groupKey={activeCategory.groupKey!}
            data={data}
            hideHeader
            externalAddTrigger={addTrigger}
          />
        )}
      </section>
    </div>
  );
}
