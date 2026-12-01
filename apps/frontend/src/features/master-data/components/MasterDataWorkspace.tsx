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
  categorySlug,
  EQUIPMENT_LEVELS,
  equipmentLevelSlug,
  findCategoryById,
  resolveCategoryParam,
} from '../catalogConfig';
import type {MasterOverviewMetaPayload} from '../masterFormat';
import {MasterDataCategoryHeader} from './MasterDataCategoryHeader';
import {MasterOverview} from './MasterOverview';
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

  const category = categoryId ? findCategoryById(categoryId) : undefined;
  const visibleCategory =
    category && (!category.requiresAuthority || hasAuthority(user, category.requiresAuthority))
      ? category
      : undefined;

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

  if (!visibleCategory) {
    return (
      <div className="panel">
        <MasterOverview data={data} meta={overviewMeta} onSelect={openCategory} />
      </div>
    );
  }

  const activeEquipmentLevel = EQUIPMENT_LEVELS.find(lvl => lvl.key === equipmentLevel) || EQUIPMENT_LEVELS[0];
  const isApprovalView = visibleCategory.special === 'master-approval';
  const canHeaderAdd = isApprovalView
    ? canEditApprovals
    : canManage && (!visibleCategory.special || visibleCategory.special === 'equipment');
  const addButtonLabel = isApprovalView
    ? 'New approval'
    : visibleCategory.special === 'equipment'
      ? `Add ${activeEquipmentLevel.singular}`
      : `Add ${visibleCategory.singular}`;

  return (
    <div className="panel master-detail-panel">
      <MasterDataCategoryHeader
        category={visibleCategory}
        data={data}
        meta={overviewMeta}
        onBack={() => navigate(masterDataHref())}
        onSelectCategory={openCategory}
        canAdd={canHeaderAdd}
        addLabel={addButtonLabel}
        onAdd={() => setAddTrigger(n => n + 1)}
      />

      {visibleCategory.special === 'location' ? (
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
      ) : visibleCategory.special === 'equipment' ? (
        <EquipmentHierarchyView
          levelKey={equipmentLevel}
          onSelectLevel={selectEquipmentLevel}
          data={data}
          addTrigger={addTrigger}
        />
      ) : (
        <CatalogGroupView
          key={visibleCategory.groupKey}
          groupKey={visibleCategory.groupKey!}
          data={data}
          hideHeader
          externalAddTrigger={addTrigger}
        />
      )}
    </div>
  );
}
