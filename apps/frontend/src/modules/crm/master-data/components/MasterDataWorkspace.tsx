import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {MasterApprovals} from '@/modules/crm/master-approval/MasterApprovalPage';
import {useCanManageMasterData} from '@/modules/crm/master-data/hooks/useCanManageMasterData';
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
  findCategoryById,
  resolveCategoryParam,
  type MasterCategoryDef,
} from '../catalogConfig';
import type {MasterOverviewMetaPayload} from '../masterFormat';
import {MasterDataCategoryHeader} from './MasterDataCategoryHeader';
import {MasterDataSidebar} from './MasterDataSidebar';
import {CatalogGroupView} from './catalog/CatalogGroupView';
import {EquipmentConfiguration} from './equipment/EquipmentConfiguration';
import {LocationConfiguration} from './location/LocationConfiguration';
import {BusinessRulesView} from './rules/BusinessRulesView';
import {DocumentRulesView} from './rules/DocumentRulesView';
import {FormFieldRulesView} from './rules/FormFieldRulesView';
import {DocumentMappingView} from './mapping/DocumentMappingView';

export function MasterDataWorkspace() {
  const {user} = useCrm();
  const data = useMasterData();
  const canManage = useCanManageMasterData();
  const canEditApprovals = hasAuthority(user, 'CRM_MASTER-APPROVAL_EDIT');
  const {category: categoryParam, level: levelParam} = useParams();
  const navigate = useNavigate();

  const {categoryId} = resolveCategoryParam(categoryParam, levelParam);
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

  const canSee = (cat: MasterCategoryDef) =>
    !cat.requiresAuthority || hasAuthority(user, cat.requiresAuthority);
  const requestedCategory = categoryId ? findCategoryById(categoryId) : undefined;
  const visibleCategory = requestedCategory && canSee(requestedCategory) ? requestedCategory : undefined;
  const defaultCategory = findCategoryById(DEFAULT_MASTER_CATEGORY_ID);
  const activeCategory =
    visibleCategory ||
    (defaultCategory && canSee(defaultCategory) ? defaultCategory : ALL_MASTER_CATEGORIES.find(canSee));

  function openCategory(id: string) {
    if (EQUIPMENT_LEVELS.some(lvl => lvl.key === id) || id === 'equipment') {
      navigate(masterDataHref('unit-asset'));
    } else {
      navigate(masterDataHref(categorySlug(id)));
    }
  }

  if (!activeCategory) return null;

  const isApprovalView = activeCategory.special === 'master-approval';
  const isBusinessRules = activeCategory.special === 'business-rules';
  const canHeaderAdd = isApprovalView
    ? canEditApprovals
    : canManage && (!activeCategory.special || isBusinessRules);
  const addButtonLabel = isApprovalView ? 'New approval' : `Add ${activeCategory.singular}`;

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
            <MasterApprovals hideHeaderActions externalAddTrigger={addTrigger} onChanged={loadOverview} />
          </div>
        ) : isBusinessRules ? (
          <BusinessRulesView externalAddTrigger={addTrigger} onChanged={loadOverview} />
        ) : activeCategory.special === 'form-field-rules' ? (
          <FormFieldRulesView onChanged={loadOverview} />
        ) : activeCategory.special === 'document-rules' ? (
          <DocumentRulesView onChanged={loadOverview} />
        ) : activeCategory.special === 'document-mapping' ? (
          <DocumentMappingView />
        ) : activeCategory.special === 'equipment' ? (
          <div className="master-detail-body">
            <EquipmentConfiguration embedded />
          </div>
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
