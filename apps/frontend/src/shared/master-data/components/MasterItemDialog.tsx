/** Slide-over side drawer to add or edit one master-data item (with full cascading parent chain & DB usage summary). */
import {api} from '@/shared/lib/api';
import {
  DOCUMENT_FILE_TYPE_OPTIONS,
  MAX_ACCEPTED_FILE_TYPES_COLUMN_LENGTH,
  QUICK_ADD_DOCUMENT_FILE_TYPES,
  isCoreDocumentFileType,
  masterGroups,
  normalizeDocumentFileTypes,
  parseCustomDocumentFileType,
  safeUUID,
  serializeDocumentFileTypes,
  sortableMasterGroups,
  type MasterItem,
} from '@liugong/shared';
import {Plus, X} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  addMasterItem,
  equipmentChildren,
  locationGroups,
  saveCatalog,
  savePostalCodeItem,
  setMasterData,
  useMasterData,
} from '../catalog/store';

interface DrawerUsageSummary {
  usedIn: number;
  inProgressCount: number;
  businessPartnersCount: number;
  childItemsCount: number;
  childLabel: string | null;
  workflowDocsCount: number;
}

const VALUE_LIMITS: Record<string, number> = {
  postalCode: 20,
  currency: 5,
  branchCode: 20,
  brand: 50,
  paymentMethod: 50,
  position: 100,
  projectRole: 100,
  applicationSource: 100,
  province: 100,
  city: 100,
  district: 100,
  village: 100,
  modelName: 100,
};

const GROUP_SINGULAR_LABELS: Record<string, string> = {
  branchCode: 'branch',
  companyType: 'business category',
  industrySegment: 'industry',
  businessRole: 'business role',
  position: 'PIC position',
  locationStatus: 'premises status',
  projectRole: 'project role',
  applicationSource: 'application source',
  unitCategory: 'unit category',
  brand: 'brand',
  unitType: 'unit type',
  modelName: 'model',
  assetName: 'asset name',
  facilityPurpose: 'facility purpose',
  remarkCategoryId: 'remarks category',
  representativeType: 'representative type',
  designation: 'designation',
  positions: 'stakeholder position',
  financingMethod: 'financing method',
  currency: 'currency',
  paymentMethod: 'payment timing',
  preanInvestmentPlanOptions: 'investment plan option',
  preanRecommendations: 'recommendation',
  preanProjectStatuses: 'project status',
  preanSignatoryRoles: 'signatory role',
  country: 'country',
  province: 'province',
  city: 'city / regency',
  district: 'district',
  village: 'sub-district / village',
  postalCode: 'ZIP code',
  bankOrFinInstitution: 'institution',
  documents: 'document type',
};

const GROUP_SECTIONS: Record<string, string> = {
  branchCode: 'Customer & PIC',
  companyType: 'Customer & PIC',
  industrySegment: 'Customer & PIC',
  businessRole: 'Customer & PIC',
  position: 'Customer & PIC',
  locationStatus: 'Customer & PIC',
  projectRole: 'Project & Asset',
  applicationSource: 'Project & Asset',
  unitCategory: 'Project & Asset',
  brand: 'Project & Asset',
  unitType: 'Project & Asset',
  modelName: 'Project & Asset',
  assetName: 'Project & Asset',
  facilityPurpose: 'Project & Asset',
  bankOrFinInstitution: 'Project & Asset',
  remarkCategoryId: 'Legal',
  representativeType: 'Legal',
  designation: 'Legal',
  positions: 'Legal',
  financingMethod: 'Financing',
  currency: 'Financing',
  paymentMethod: 'Financing',
  preanInvestmentPlanOptions: 'Financing',
  preanRecommendations: 'Pre-Analysis',
  preanProjectStatuses: 'Pre-Analysis',
  preanSignatoryRoles: 'Pre-Analysis',
  country: 'Address',
  province: 'Address',
  city: 'Address',
  district: 'Address',
  village: 'Address',
  postalCode: 'Address',
  documents: 'Documents & Approval',
};

/** Ordered ancestor chain rendered top-to-bottom when adding or editing hierarchical master items. */
const PARENT_CHAINS: Record<string, string[]> = {
  province: ['country'],
  city: ['country', 'province'],
  district: ['province', 'city'],
  village: ['province', 'city', 'district'],
  postalCode: ['province', 'city'],
  brand: ['unitCategory'],
  unitType: ['unitCategory', 'brand'],
  modelName: ['unitCategory', 'brand', 'unitType'],
  assetName: ['unitCategory', 'brand', 'unitType', 'modelName'],
};

const CHAIN_LABELS: Record<string, string> = {
  country: 'Country',
  province: 'Province',
  city: 'City / Regency',
  district: 'District',
  village: 'Sub-District / Village',
  unitCategory: 'Unit Category',
  brand: 'Brand',
  unitType: 'Type',
  modelName: 'Model',
};

function buildInitialChain(
  groupKey: string,
  chain: string[],
  data: Record<string, MasterItem[]>,
  directParentValue: string,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!chain.length) return result;

  result[chain[chain.length - 1]] = directParentValue || '';
  for (let i = chain.length - 2; i >= 0; i--) {
    const childKey = chain[i + 1];
    const childVal = result[childKey];
    const childRow = childVal ? (data[childKey] || []).find(x => x.value === childVal) : undefined;
    result[chain[i]] = childRow?.parentValue || '';
  }

  if ((groupKey === 'city' || groupKey === 'province') && !result.country) {
    result.country =
      data.country?.find(x => x.value === 'ID' && x.active)?.value ||
      data.country?.find(x => x.active)?.value ||
      '';
  }
  return result;
}

export function MasterItemDialog({
  groupKey,
  item,
  onClose,
  onSaved,
  parentValue,
  defaultDistrictId,
  defaultVillageId,
}: {
  groupKey: string;
  item?: MasterItem;
  onClose: () => void;
  onSaved?: (item: MasterItem) => void;
  parentValue?: string;
  defaultDistrictId?: string;
  defaultVillageId?: string;
}) {
  const data = useMasterData();
  const group = masterGroups.find(x => x.key === groupKey)!;
  const singular = GROUP_SINGULAR_LABELS[groupKey] || group.name.toLowerCase();
  const displaySection = GROUP_SECTIONS[groupKey] || group.section;
  const isUuidLocation = locationGroups.has(groupKey);
  const requiresParent = isUuidLocation || groupKey === 'postalCode' || equipmentChildren.has(groupKey);
  const supportsActive = groupKey !== 'documents';
  const codeLimit = VALUE_LIMITS[groupKey] || 150;
  const parentChain = PARENT_CHAINS[groupKey] || (group.parent ? [group.parent] : []);

  const initialDirectParent = group.parent
    ? item
      ? item.parentValue || ''
      : data[group.parent]?.find(x => x.value === parentValue || x.name === parentValue)?.value ||
        (groupKey === 'province'
          ? data.country?.find(x => x.value === 'ID' && x.active)?.value || data.country?.find(x => x.active)?.value
          : '') ||
        ''
    : '';

  const [chainValues, setChainValues] = useState<Record<string, string>>(() =>
    buildInitialChain(groupKey, parentChain, data, initialDirectParent),
  );

  const [draft, setDraft] = useState<MasterItem>(() =>
    item
      ? {
          ...item,
          institutionType: item.institutionType || 'BANK',
          deedScope: item.deedScope || 'ALL',
          timing: item.timing || 'arrear',
          ...(groupKey === 'documents'
            ? {acceptedFileTypes: normalizeDocumentFileTypes(item.acceptedFileTypes)}
            : {}),
        }
      : {
          value: '',
          name: '',
          active: true,
          parentValue: initialDirectParent,
          role: 'BS',
          required: false,
          timing: 'arrear',
          institutionType: 'BANK',
          deedScope: 'ALL',
          symbol: '',
          title: '',
          section: '',
          description: '',
          ...(groupKey === 'documents'
            ? {acceptedFileTypes: normalizeDocumentFileTypes(undefined)}
            : {}),
        },
  );
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [usageDetails, setUsageDetails] = useState<DrawerUsageSummary | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [availableExtraTypes, setAvailableExtraTypes] = useState<string[]>(() =>
    groupKey === 'documents'
      ? normalizeDocumentFileTypes(item?.acceptedFileTypes).filter(k => !isCoreDocumentFileType(k))
      : [],
  );
  const [showAddFileType, setShowAddFileType] = useState(false);
  const [newFileTypeInput, setNewFileTypeInput] = useState('');
  const [newFileTypeError, setNewFileTypeError] = useState('');
  const [selectedVillageIds, setSelectedVillageIds] = useState<string[]>(() => {
    if (groupKey !== 'postalCode') return [];
    if (item) {
      const cityId = item.parentValue || initialDirectParent;
      const distIds = new Set(
        (data.district || []).filter(d => d.parentValue === cityId).map(d => d.value),
      );
      return (data.village || [])
        .filter(v => v.active && v.zipCode === item.value && !!v.parentValue && distIds.has(v.parentValue))
        .map(v => v.value);
    }
    return defaultVillageId ? [defaultVillageId] : [];
  });
  const [selectedPostalDistrictId, setSelectedPostalDistrictId] = useState<string>(() => {
    if (groupKey !== 'postalCode') return '';
    const cityId = item?.parentValue || initialDirectParent;
    const distInCity = new Set((data.district || []).filter(d => d.parentValue === cityId).map(d => d.value));
    if (defaultDistrictId && distInCity.has(defaultDistrictId)) return defaultDistrictId;
    if (defaultVillageId) {
      const vDist = data.village?.find(v => v.value === defaultVillageId)?.parentValue || '';
      if (vDist && distInCity.has(vDist)) return vDist;
    }
    if (item && cityId) {
      const linked = (data.village || []).find(
        v => v.active && v.zipCode === item.value && !!v.parentValue && distInCity.has(v.parentValue),
      );
      if (linked?.parentValue) return linked.parentValue;
    }
    return '';
  });

  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [busy, onClose]);

  useEffect(() => {
    if (!item) {
      setUsageDetails(null);
      return;
    }
    let active = true;
    setLoadingUsage(true);
    const parentQuery = item.parentValue ? `?parentValue=${encodeURIComponent(item.parentValue)}` : '';
    api(
      `/master-data/groups/${encodeURIComponent(groupKey)}/items/${encodeURIComponent(item.value)}/usage${parentQuery}`,
    )
      .then((res: DrawerUsageSummary) => {
        if (active) setUsageDetails(res);
      })
      .catch(() => {
        if (active) setUsageDetails(null);
      })
      .finally(() => {
        if (active) setLoadingUsage(false);
      });
    return () => {
      active = false;
    };
  }, [groupKey, item]);

  function handleChainChange(idx: number, nextValue: string) {
    const nextChain = {...chainValues, [parentChain[idx]]: nextValue};
    for (let j = idx + 1; j < parentChain.length; j++) {
      nextChain[parentChain[j]] = '';
    }
    setChainValues(nextChain);

    const lastParent = parentChain.length ? nextChain[parentChain[parentChain.length - 1]] || '' : '';
    const cityChanged = groupKey === 'village' && parentChain[idx] !== 'district';
    if (groupKey === 'postalCode' && lastParent !== draft.parentValue) {
      setSelectedPostalDistrictId('');
      setSelectedVillageIds([]);
    }
    setDraft(prev => ({
      ...prev,
      parentValue: lastParent,
      ...(cityChanged ? {zipCode: ''} : {}),
    }));
  }

  const validation = useMemo(() => {
    const list = data[groupKey] || [];
    const trimmedName = groupKey === 'postalCode' ? draft.value.trim() : draft.name.trim();
    const typedCode = draft.value.trim();
    const effectiveCode = isUuidLocation ? item?.value || 'uuid' : typedCode || trimmedName;

    let nameError = '';
    let codeError = '';
    let parentError = '';

    if (groupKey !== 'postalCode') {
      if (attempted && !trimmedName) {
        nameError = 'Name is required.';
      } else if (trimmedName && !isUuidLocation) {
        const dupName = list.find(
          x =>
            (!item || x.value !== item.value) &&
            (x.parentValue || '') === (draft.parentValue || '') &&
            x.name.trim().toLocaleLowerCase() === trimmedName.toLocaleLowerCase(),
        );
        if (dupName) {
          nameError = `Name "${trimmedName}" is already used in ${group.name}.`;
        }
      }
    }

    if (groupKey === 'postalCode' || (!isUuidLocation && !item)) {
      const countryCode =
        (chainValues.province && data.province?.find(p => p.value === chainValues.province)?.parentValue) || 'ID';
      if (groupKey === 'postalCode' && attempted && !typedCode) {
        codeError = 'ZIP code is required.';
      } else if (groupKey === 'postalCode' && typedCode && countryCode === 'ID' && !/^\d{5}$/.test(typedCode)) {
        codeError = 'Indonesian ZIP codes must be 5 digits.';
      } else if (effectiveCode) {
        if (effectiveCode.length > codeLimit) {
          codeError = `Code cannot exceed ${codeLimit} characters.`;
        } else {
          const dupCode = list.find(
            x =>
              !(item && x.value === item.value && (groupKey !== 'postalCode' || (x.parentValue || '') === (item.parentValue || ''))) &&
              (groupKey !== 'postalCode' || (x.parentValue || '') === (draft.parentValue || '')) &&
              x.value.toLowerCase() === effectiveCode.toLowerCase(),
          );
          if (dupCode && (typedCode || !nameError)) {
            codeError =
              groupKey === 'postalCode'
                ? `ZIP code ${effectiveCode} already exists in this city / regency.`
                : `Code ${effectiveCode} is already used by "${dupCode.name}". Codes must be unique.`;
          }
        }
      }
    }

    if (requiresParent && group.parent && !draft.parentValue && attempted) {
      const missingAncestors = parentChain
        .filter(k => !chainValues[k])
        .map(k => CHAIN_LABELS[k] || masterGroups.find(x => x.key === k)?.name || k);
      parentError = `Please select ${missingAncestors.join(' -> ')} first.`;
    } else if (groupKey === 'postalCode' && attempted && !selectedVillageIds.length) {
      parentError = 'Please select at least one Sub-District / Village.';
    }

    const errorCount = [nameError, codeError, parentError].filter(Boolean).length;
    return {nameError, codeError, parentError, errorCount};
  }, [
    attempted,
    chainValues,
    codeLimit,
    data,
    draft.name,
    draft.parentValue,
    draft.value,
    group.name,
    group.parent,
    groupKey,
    isUuidLocation,
    item,
    parentChain,
    requiresParent,
    selectedVillageIds.length,
  ]);

  async function save() {
    setAttempted(true);
    setSubmitError('');

    const trimmedName = groupKey === 'postalCode' ? draft.value.trim() : draft.name.trim();
    if (!trimmedName || validation.errorCount > 0) return;
    if (requiresParent && group.parent && !draft.parentValue) return;
    if (groupKey === 'postalCode' && (!draft.value.trim() || !selectedVillageIds.length)) return;

    setBusy(true);
    try {
      const value = isUuidLocation ? item?.value || safeUUID() : draft.value.trim() || trimmedName;
      const row: MasterItem = {
        ...draft,
        value,
        name: trimmedName,
      };
      if (groupKey === 'postalCode') {
        await savePostalCodeItem({
          originalPostalCode: item?.value,
          originalCityId: item?.parentValue,
          cityId: draft.parentValue || '',
          postalCode: value,
          active: draft.active,
          villageIds: selectedVillageIds,
        });
      } else {
        const next = {
          ...data,
          [groupKey]: item
            ? data[groupKey].map(x =>
                x.value === item.value && (groupKey !== 'postalCode' || x.parentValue === item.parentValue)
                  ? row
                  : x,
              )
            : [...data[groupKey], row],
        };
        if (item) await saveCatalog(next, groupKey);
        else await addMasterItem(groupKey, row);
      }
      onSaved?.(row);
      onClose();
    } catch (e: any) {
      setSubmitError(e?.message || 'Failed to save item.');
      try {
        const latest = await api('/master-data');
        setMasterData(latest);
      } catch {}
    } finally {
      setBusy(false);
    }
  }

  const canSubmit =
    !busy &&
    (groupKey === 'postalCode' || !!draft.name.trim()) &&
    validation.errorCount === 0 &&
    (!requiresParent || !group.parent || !!draft.parentValue) &&
    (groupKey !== 'postalCode' || (!!draft.value.trim() && selectedVillageIds.length > 0));

  const selectedCityForZip =
    chainValues.city ||
    (groupKey === 'village'
      ? data.district?.find(d => d.value === draft.parentValue)?.parentValue || ''
      : '');

  const postalDistrictOptions = useMemo(() => {
    if (groupKey !== 'postalCode' || !selectedCityForZip) return [];
    return (data.district || [])
      .filter(d => (d.active || d.value === selectedPostalDistrictId) && d.parentValue === selectedCityForZip)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.district, groupKey, selectedCityForZip, selectedPostalDistrictId]);

  const postalSubDistrictOptions = useMemo(() => {
    if (groupKey !== 'postalCode' || !selectedCityForZip) return [];
    const distMap = new Map(
      (data.district || [])
        .filter(d => d.parentValue === selectedCityForZip && d.active)
        .map(d => [d.value, d.name]),
    );
    return (data.village || [])
      .filter(v => (v.active || selectedVillageIds.includes(v.value)) && !!v.parentValue && distMap.has(v.parentValue))
      .map(v => ({
        value: v.value,
        name: v.name,
        districtId: v.parentValue || '',
        districtName: distMap.get(v.parentValue || '') || '',
        zipCode: v.zipCode || '',
      }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.districtName.localeCompare(b.districtName));
  }, [data.district, data.village, groupKey, selectedCityForZip, selectedVillageIds]);

  const filteredPostalSubDistrictOptions = useMemo(
    () =>
      selectedPostalDistrictId
        ? postalSubDistrictOptions.filter(o => o.districtId === selectedPostalDistrictId)
        : postalSubDistrictOptions,
    [postalSubDistrictOptions, selectedPostalDistrictId],
  );

  const postalSubDistrictMap = useMemo(
    () => new Map(postalSubDistrictOptions.map(v => [v.value, v])),
    [postalSubDistrictOptions],
  );

  const extraUsageParts: string[] = [];
  if (usageDetails?.businessPartnersCount) {
    extraUsageParts.push(
      usageDetails.businessPartnersCount === 1 ? '1 customer' : `${usageDetails.businessPartnersCount} customers`,
    );
  }
  if (usageDetails?.childItemsCount && usageDetails.childLabel) {
    extraUsageParts.push(usageDetails.childLabel);
  }
  if (usageDetails?.workflowDocsCount) {
    extraUsageParts.push(
      usageDetails.workflowDocsCount === 1 ? '1 workflow stage' : `${usageDetails.workflowDocsCount} workflow stages`,
    );
  }

  return createPortal(
    <div
      className="modal-scrim master-drawer-scrim"
      onClick={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <aside
        className="master-item-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`${item ? 'Edit' : 'Add'} ${singular}`}
      >
        <div className="master-drawer-head">
          <div>
            <h2>{item ? `Edit ${singular}` : `Add ${singular}`}</h2>
            <p className="master-drawer-sub">
              {item
                ? groupKey === 'postalCode'
                  ? `${
                      selectedVillageIds
                        .map(id => postalSubDistrictMap.get(id)?.name)
                        .filter(Boolean)
                        .slice(0, 2)
                        .join(', ') ||
                      data.city?.find(c => c.value === item.parentValue)?.name ||
                      'ZIP code'
                    }, ${item.value}`
                  : `${item.name}${!isUuidLocation ? `, ${item.value}` : ''}`
                : `${displaySection}, ${group.name}`}
            </p>
          </div>
          <button
            type="button"
            className="master-drawer-close"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form
          className="master-drawer-form"
          onSubmit={e => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="master-drawer-body">
            {parentChain.length > 0 && (
              <div className={parentChain.length > 1 ? 'master-parent-chain-box' : undefined}>
                {parentChain.length > 1 && (
                  <div className="master-parent-chain-title">Parent hierarchy</div>
                )}
                {parentChain.map((ancestorKey, idx) => {
                  const prevKey = idx > 0 ? parentChain[idx - 1] : null;
                  const prevValue = prevKey ? chainValues[prevKey] || '' : null;
                  const currentValue = chainValues[ancestorKey] || '';
                  const label =
                    CHAIN_LABELS[ancestorKey] || masterGroups.find(x => x.key === ancestorKey)?.name || ancestorKey;
                  const options = (data[ancestorKey] || []).filter(x => {
                    if (prevKey && prevValue && x.parentValue && x.parentValue !== prevValue) return false;
                    if (prevKey && !prevValue) return false;
                    return x.active || x.value === currentValue;
                  });
                  const disabled = !!prevKey && !prevValue;
                  const isMissingDirect =
                    attempted && requiresParent && !currentValue && idx === parentChain.length - 1;

                  return (
                    <div key={ancestorKey} className="master-drawer-field">
                      <label htmlFor={`master-field-parent-${ancestorKey}`}>{label}</label>
                      <select
                        id={`master-field-parent-${ancestorKey}`}
                        className={isMissingDirect || (validation.parentError && !currentValue) ? 'is-invalid' : undefined}
                        disabled={disabled}
                        value={currentValue}
                        onChange={e => handleChainChange(idx, e.target.value)}
                      >
                        {requiresParent || idx < parentChain.length - 1 ? (
                          <option value="">
                            {disabled
                              ? `Select ${CHAIN_LABELS[prevKey!] || 'parent'} first`
                              : `Select ${label.toLowerCase()}…`}
                          </option>
                        ) : (
                          <option value="">All / No parent</option>
                        )}
                        {options.map(x => (
                          <option key={x.value} value={x.value}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
                {groupKey === 'postalCode' && (
                  <>
                    <div className="master-drawer-field">
                      <label htmlFor="master-field-postal-district">District</label>
                      <select
                        id="master-field-postal-district"
                        disabled={!selectedCityForZip}
                        value={selectedPostalDistrictId}
                        onChange={e => setSelectedPostalDistrictId(e.target.value)}
                      >
                        <option value="">
                          {!selectedCityForZip ? 'Select City / Regency first' : 'All districts in city'}
                        </option>
                        {postalDistrictOptions.map(d => (
                          <option key={d.value} value={d.value}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="master-drawer-field">
                      <label htmlFor="master-field-postal-subdistrict">Sub-District / Village</label>
                      {selectedVillageIds.length > 0 && (
                        <div className="master-file-types-grid" role="list" aria-label="Linked sub-districts">
                          {selectedVillageIds.map(id => {
                            const sub = postalSubDistrictMap.get(id);
                            const label = sub
                              ? sub.districtName
                                ? `${sub.name} (${sub.districtName})`
                                : sub.name
                              : data.village?.find(v => v.value === id)?.name || id;
                            return (
                              <button
                                key={id}
                                type="button"
                                className="master-file-chip is-active"
                                title={`Remove ${label}`}
                                onClick={() => setSelectedVillageIds(prev => prev.filter(x => x !== id))}
                              >
                                <span>{label}</span>
                                <X size={12} aria-hidden="true" />
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <select
                        id="master-field-postal-subdistrict"
                        disabled={!selectedCityForZip}
                        value=""
                        onChange={e => {
                          const vId = e.target.value;
                          if (!vId) return;
                          setSelectedVillageIds(prev => (prev.includes(vId) ? prev : [...prev, vId]));
                        }}
                      >
                        <option value="">
                          {!selectedCityForZip
                            ? 'Select City / Regency first'
                            : filteredPostalSubDistrictOptions.every(o => selectedVillageIds.includes(o.value))
                              ? 'All sub-districts in this selection linked'
                              : 'Select existing sub-district…'}
                        </option>
                        {filteredPostalSubDistrictOptions
                          .filter(o => !selectedVillageIds.includes(o.value))
                          .map(o => (
                            <option key={o.value} value={o.value}>
                              {selectedPostalDistrictId
                                ? o.name
                                : o.districtName
                                  ? `${o.name} (${o.districtName})`
                                  : o.name}
                              {o.zipCode && o.zipCode !== draft.value.trim() ? ` — ZIP ${o.zipCode}` : ''}
                            </option>
                          ))}
                      </select>
                      <span className="master-field-hint">
                        Pick one or more Sub-Districts / Villages (e.g. Kebon Kacang, Kebon Melati).
                      </span>
                    </div>
                  </>
                )}
                {validation.parentError && <span className="master-field-error">{validation.parentError}</span>}
              </div>
            )}

            {groupKey !== 'postalCode' && (
              <div className="master-drawer-field">
                <label htmlFor="master-field-name">Name</label>
                <input
                  id="master-field-name"
                  className={validation.nameError ? 'is-invalid' : undefined}
                  autoFocus
                  maxLength={150}
                  placeholder={`e.g. ${
                    groupKey === 'branchCode' ? 'Makassar 01' : `Enter ${singular} name`
                  }`}
                  value={draft.name}
                  onChange={e => setDraft({...draft, name: e.target.value})}
                />
                {validation.nameError && <span className="master-field-error">{validation.nameError}</span>}
              </div>
            )}

            {!isUuidLocation && (
              <div className="master-drawer-field">
                <label htmlFor="master-field-code">{groupKey === 'postalCode' ? 'ZIP code' : 'Code'}</label>
                <input
                  id="master-field-code"
                  className={validation.codeError ? 'is-invalid' : undefined}
                  disabled={!!item && groupKey !== 'postalCode'}
                  maxLength={codeLimit}
                  placeholder={
                    groupKey === 'postalCode'
                      ? 'e.g. 76114'
                      : `e.g. ${groupKey === 'branchCode' ? 'MKS01' : 'Auto-generated if empty'}`
                  }
                  value={draft.value}
                  onChange={e => setDraft({...draft, value: e.target.value})}
                />
                {validation.codeError ? (
                  <span className="master-field-error">{validation.codeError}</span>
                ) : item ? (
                  <span className="master-field-hint">
                    {groupKey === 'postalCode'
                      ? 'You can change this ZIP code (must stay unique within the selected City / Regency).'
                      : usageDetails && usageDetails.usedIn > 0
                        ? "Code can't be changed after it is used in applications."
                        : 'Code cannot be changed once created.'}
                  </span>
                ) : (
                  <span className="master-field-hint">
                    Must be unique (max {codeLimit} chars)
                    {groupKey === 'postalCode' ? '.' : ', auto-filled from Name if blank.'}
                  </span>
                )}
              </div>
            )}

            {groupKey === 'province' && (
              <div className="master-drawer-field">
                <label htmlFor="master-field-region">Region (optional)</label>
                <input
                  id="master-field-region"
                  maxLength={100}
                  placeholder="Region name (optional)"
                  value={draft.region || ''}
                  onChange={e => setDraft({...draft, region: e.target.value})}
                />
              </div>
            )}

            {groupKey === 'village' && (
              <div className="master-drawer-field">
                <label htmlFor="master-field-zip">ZIP code (optional)</label>
                <select
                  id="master-field-zip"
                  disabled={!selectedCityForZip}
                  value={draft.zipCode || ''}
                  onChange={e => setDraft({...draft, zipCode: e.target.value})}
                >
                  <option value="">
                    {selectedCityForZip ? 'No ZIP code linked' : 'Select City / Regency first'}
                  </option>
                  {(data.postalCode || [])
                    .filter(
                      x =>
                        x.value === draft.zipCode ||
                        (x.active && (!x.parentValue || x.parentValue === selectedCityForZip)),
                    )
                    .map(x => (
                      <option key={`${x.parentValue || ''}|${x.value}`} value={x.value}>
                        {x.name && x.name !== x.value ? `${x.value} — ${x.name}` : x.value}
                      </option>
                    ))}
                </select>
                <span className="master-field-hint">
                  Filtered to ZIP codes registered under the selected City / Regency.
                </span>
              </div>
            )}

            {groupKey === 'currency' && (
              <div className="master-drawer-field">
                <label htmlFor="master-field-symbol">Symbol (optional)</label>
                <input
                  id="master-field-symbol"
                  maxLength={10}
                  placeholder="e.g. Rp, $, €"
                  value={draft.symbol || ''}
                  onChange={e => setDraft({...draft, symbol: e.target.value})}
                />
              </div>
            )}

            {groupKey === 'preanRecommendations' && (
              <div className="master-drawer-field">
                <label htmlFor="master-field-negative">
                  <input
                    id="master-field-negative"
                    type="checkbox"
                    checked={!!draft.negative}
                    onChange={e => setDraft({...draft, negative: e.target.checked})}
                  />{' '}
                  Negative recommendation
                </label>
                <span className="master-field-hint">Shown in red on the Pre-Analysis form.</span>
              </div>
            )}

            {groupKey === 'preanProjectStatuses' && (
              <div className="master-drawer-field">
                <label htmlFor="master-field-requires-remarks">
                  <input
                    id="master-field-requires-remarks"
                    type="checkbox"
                    checked={!!draft.requiresRemarks}
                    onChange={e => setDraft({...draft, requiresRemarks: e.target.checked})}
                  />{' '}
                  Needs remarks
                </label>
                <span className="master-field-hint">The Pre-Analysis form asks for remarks when this status is chosen.</span>
              </div>
            )}

            {groupKey === 'bankOrFinInstitution' && (
              <div className="master-drawer-field">
                <label htmlFor="master-field-inst-type">Institution type</label>
                <select
                  id="master-field-inst-type"
                  value={draft.institutionType || 'BANK'}
                  onChange={e => setDraft({...draft, institutionType: e.target.value})}
                >
                  <option value="BANK">Bank</option>
                  <option value="MULTIFINANCE">Multifinance</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            )}

            {groupKey === 'remarkCategoryId' && (
              <div className="master-drawer-field">
                <label htmlFor="master-field-deed-scope">Deed scope</label>
                <select
                  id="master-field-deed-scope"
                  value={draft.deedScope || 'ALL'}
                  onChange={e => setDraft({...draft, deedScope: e.target.value})}
                >
                  <option value="ALL">All deeds</option>
                  <option value="ESTABLISHMENT">Establishment deed</option>
                  <option value="AMENDMENT">Amendment deed</option>
                </select>
              </div>
            )}

            {groupKey === 'paymentMethod' && (
              <div className="master-drawer-field">
                <label htmlFor="master-field-timing">Payment timing rule</label>
                <select
                  id="master-field-timing"
                  value={draft.timing || 'arrear'}
                  onChange={e => setDraft({...draft, timing: e.target.value})}
                >
                  <option value="arrear">Paid in arrear (end of period)</option>
                  <option value="advance">Paid in advance (start of period)</option>
                </select>
              </div>
            )}

            {groupKey === 'documents' && (
              <>
                <div className="master-drawer-field">
                  <label htmlFor="master-field-doc-title">Display title</label>
                  <input
                    id="master-field-doc-title"
                    maxLength={200}
                    placeholder="Defaults to Name if blank"
                    value={draft.title || ''}
                    onChange={e => setDraft({...draft, title: e.target.value})}
                  />
                </div>
                <div className="master-drawer-field">
                  <label htmlFor="master-field-doc-section">Default section (optional)</label>
                  <input
                    id="master-field-doc-section"
                    maxLength={150}
                    placeholder="e.g. Legal Documents"
                    value={draft.section || ''}
                    onChange={e => setDraft({...draft, section: e.target.value})}
                  />
                </div>
                <div className="master-drawer-field">
                  <label htmlFor="master-field-doc-desc">Description (optional)</label>
                  <textarea
                    id="master-field-doc-desc"
                    rows={3}
                    maxLength={500}
                    placeholder="Notes about this document requirement"
                    value={draft.description || ''}
                    onChange={e => setDraft({...draft, description: e.target.value})}
                  />
                </div>
                <div className="master-drawer-field">
                  <label>Accepted files</label>
                  {(() => {
                    const current = normalizeDocumentFileTypes(draft.acceptedFileTypes);
                    const chipKeys = Array.from(
                      new Set([
                        ...DOCUMENT_FILE_TYPE_OPTIONS.map(o => o.key),
                        ...availableExtraTypes,
                        ...current.filter(k => !isCoreDocumentFileType(k)),
                      ]),
                    );

                    const toggleFileType = (key: string) => {
                      const isActive = current.includes(key);
                      if (isActive && current.length === 1) return;
                      const next = isActive
                        ? current.filter(k => k !== key)
                        : normalizeDocumentFileTypes([...current, key]);
                      setDraft(prev => ({...prev, acceptedFileTypes: next}));
                    };

                    const addFileType = (raw: string) => {
                      const parsed = parseCustomDocumentFileType(raw);
                      if (!parsed.ok) {
                        setNewFileTypeError(parsed.error);
                        return;
                      }
                      const key = parsed.key;
                      if (!isCoreDocumentFileType(key) && !availableExtraTypes.includes(key)) {
                        setAvailableExtraTypes(prev => [...prev, key]);
                      }
                      if (!current.includes(key)) {
                        const candidate = normalizeDocumentFileTypes([...current, key]);
                        if (serializeDocumentFileTypes(candidate).length > MAX_ACCEPTED_FILE_TYPES_COLUMN_LENGTH) {
                          setNewFileTypeError('Too many file types enabled for one document.');
                          return;
                        }
                        setDraft(prev => ({...prev, acceptedFileTypes: candidate}));
                      }
                      setNewFileTypeInput('');
                      setNewFileTypeError('');
                    };

                    return (
                      <>
                        <div className="master-file-types-grid" role="group" aria-label="Accepted files">
                          {chipKeys.map(key => {
                            const isActive = current.includes(key);
                            const isLastSelected = isActive && current.length === 1;
                            return (
                              <button
                                key={key}
                                type="button"
                                role="checkbox"
                                aria-checked={isActive}
                                className={`master-file-chip ${isActive ? 'is-active' : ''}`}
                                title={
                                  isLastSelected
                                    ? 'At least one file type must remain enabled'
                                    : `Toggle ${key}`
                                }
                                onClick={() => toggleFileType(key)}
                              >
                                {key}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            className={`master-file-chip is-add ${showAddFileType ? 'is-open' : ''}`}
                            aria-expanded={showAddFileType}
                            onClick={() => {
                              setShowAddFileType(v => !v);
                              setNewFileTypeError('');
                            }}
                          >
                            <Plus size={13} />
                            <span>Add file type</span>
                          </button>
                        </div>

                        {showAddFileType && (
                          <div className="master-file-add-panel">
                            <div className="master-file-add-presets" aria-label="Common file types">
                              <span className="master-file-add-label">Quick add:</span>
                              {QUICK_ADD_DOCUMENT_FILE_TYPES.map(preset => {
                                const alreadyAdded = current.includes(preset);
                                return (
                                  <button
                                    key={preset}
                                    type="button"
                                    className={`master-file-preset-chip ${alreadyAdded ? 'is-active' : ''}`}
                                    onClick={() => (alreadyAdded ? toggleFileType(preset) : addFileType(preset))}
                                    title={alreadyAdded ? `Remove ${preset}` : `Add ${preset}`}
                                  >
                                    {alreadyAdded ? preset : `+ ${preset}`}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="master-file-add-row">
                              <input
                                type="text"
                                maxLength={16}
                                aria-label="Custom file type extension"
                                placeholder="Other extension (e.g. .tiff, .rtf, .xml)"
                                value={newFileTypeInput}
                                onChange={e => {
                                  setNewFileTypeInput(e.target.value);
                                  if (newFileTypeError) setNewFileTypeError('');
                                }}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    addFileType(newFileTypeInput);
                                  }
                                }}
                              />
                              <button
                                type="button"
                                className="master-file-add-submit"
                                onClick={() => addFileType(newFileTypeInput)}
                              >
                                Add
                              </button>
                            </div>
                            {newFileTypeError && <span className="master-field-error">{newFileTypeError}</span>}
                          </div>
                        )}
                      </>
                    );
                  })()}
                  <span className="master-field-hint">
                    Choose which file types are allowed when uploading this document (minimum 1).
                  </span>
                </div>
              </>
            )}

            {sortableMasterGroups.has(groupKey) && (
              <div className="master-drawer-field">
                <label htmlFor="master-field-sort">Sort order (optional)</label>
                <input
                  id="master-field-sort"
                  type="number"
                  min={1}
                  step={1}
                  placeholder="Auto (placed last)"
                  value={draft.sortOrder ?? ''}
                  onChange={e =>
                    setDraft({
                      ...draft,
                      sortOrder:
                        e.target.value === '' ? undefined : Math.max(1, Math.floor(Number(e.target.value))),
                    })
                  }
                />
                <span className="master-field-hint">Lowest number is listed first in dropdowns.</span>
              </div>
            )}

            {supportsActive && (
              <div className="master-drawer-toggle-row">
                <div>
                  <span className="master-drawer-toggle-label">Active</span>
                  <p className="master-field-hint">
                    {draft.active
                      ? 'Active options appear in dropdowns right away.'
                      : 'Inactive options are hidden from new dropdown selections.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.active}
                  aria-label="Active"
                  className={`master-toggle-switch ${draft.active ? 'on' : 'off'}`}
                  onClick={() => setDraft({...draft, active: !draft.active})}
                >
                  <span className="master-toggle-thumb" />
                </button>
              </div>
            )}

            {item && (
              <div className="master-drawer-used-wrap">
                <div className="master-drawer-used-card">
                  <div className="master-drawer-used-title">USED IN</div>
                  {loadingUsage ? (
                    <div className="master-drawer-used-muted">Checking database references…</div>
                  ) : usageDetails ? (
                    <>
                      <div className="master-drawer-used-primary">
                        {usageDetails.usedIn === 0 ? (
                          'Not used in any applications yet'
                        ) : (
                          <>
                            {usageDetails.usedIn}{' '}
                            {usageDetails.usedIn === 1 ? 'application' : 'applications'}
                            {usageDetails.inProgressCount > 0 && ` (${usageDetails.inProgressCount} in progress)`}
                          </>
                        )}
                      </div>
                      {extraUsageParts.length > 0 && (
                        <div className="master-drawer-used-muted">{extraUsageParts.join(', ')}</div>
                      )}
                    </>
                  ) : (
                    <div className="master-drawer-used-muted">Usage details unavailable</div>
                  )}
                </div>
                <p className="master-field-hint">
                  Changes apply to new selections. Existing applications keep their value.
                </p>
              </div>
            )}

            {submitError && (
              <div className="error" role="alert">
                {submitError}
              </div>
            )}
          </div>

          <div className="master-drawer-footer">
            <div className="master-drawer-footer-status">
              {validation.errorCount > 0 && (
                <span>
                  Fix {validation.errorCount} {validation.errorCount === 1 ? 'field' : 'fields'} to continue
                </span>
              )}
            </div>
            <div className="master-drawer-footer-actions">
              <button
                type="button"
                className="master-drawer-btn-secondary"
                disabled={busy}
                onClick={onClose}
              >
                Cancel
              </button>
              <button type="submit" className="master-add-primary-btn" disabled={!canSubmit}>
                {busy ? 'Saving…' : item ? 'Save changes' : `Add ${singular}`}
              </button>
            </div>
          </div>
        </form>
      </aside>
    </div>,
    document.body,
  );
}
