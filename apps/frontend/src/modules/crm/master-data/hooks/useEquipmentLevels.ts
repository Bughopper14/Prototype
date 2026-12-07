/** Unit Category → Brand → Type → Model → Asset Name cascade (same selection & search behavior as Indonesian Region). */
import type {MasterItem} from '@liugong/shared';
import {useMemo, useState} from 'react';

export const EQUIPMENT_MILLER_LEVELS = [
  'unitCategory',
  'brand',
  'unitType',
  'modelName',
  'assetName',
] as const;

export type EquipmentLevelKey = (typeof EQUIPMENT_MILLER_LEVELS)[number];

export interface EquipmentLevel {
  key: EquipmentLevelKey;
  parent?: MasterItem;
  items: MasterItem[];
  selected?: MasterItem;
}

export function useEquipmentLevels(
  data: Record<string, MasterItem[]>,
  options: {search?: string} = {},
) {
  const [path, setPath] = useState<Record<string, string>>({});
  const searchQuery = (options.search || '').trim().toLowerCase();

  /** Precomputed child counts per parent code so each row shows "N brands", "N types", etc. */
  const childCounts = useMemo(() => {
    const countByParent = (rows: MasterItem[] | undefined) => {
      const map = new Map<string, number>();
      for (const r of rows || []) {
        const p = r.parentValue || '';
        if (!p) continue;
        map.set(p, (map.get(p) || 0) + 1);
      }
      return map;
    };
    return {
      unitCategory: countByParent(data.brand),
      brand: countByParent(data.unitType),
      unitType: countByParent(data.modelName),
      modelName: countByParent(data.assetName),
    } satisfies Partial<Record<EquipmentLevelKey, Map<string, number>>>;
  }, [data.assetName, data.brand, data.modelName, data.unitType]);

  /** Ancestor-aware search index across all 5 equipment levels (matches name or code). */
  const matchedIds = useMemo(() => {
    if (!searchQuery) return null;

    const unitCategories = new Set<string>();
    const brands = new Set<string>();
    const unitTypes = new Set<string>();
    const modelNames = new Set<string>();
    const assetNames = new Set<string>();

    const brandById = new Map((data.brand || []).map(b => [b.value, b]));
    const typeById = new Map((data.unitType || []).map(t => [t.value, t]));
    const modelById = new Map((data.modelName || []).map(m => [m.value, m]));

    const matchesItem = (x: MasterItem) =>
      x.name.toLowerCase().includes(searchQuery) || x.value.toLowerCase().includes(searchQuery);

    const addBrandAncestors = (brandVal?: string) => {
      if (!brandVal) return;
      brands.add(brandVal);
      const brand = brandById.get(brandVal);
      if (brand?.parentValue) unitCategories.add(brand.parentValue);
    };

    const addTypeAncestors = (typeVal?: string) => {
      if (!typeVal) return;
      unitTypes.add(typeVal);
      const unitType = typeById.get(typeVal);
      if (unitType?.parentValue) addBrandAncestors(unitType.parentValue);
    };

    const addModelAncestors = (modelVal?: string) => {
      if (!modelVal) return;
      modelNames.add(modelVal);
      const model = modelById.get(modelVal);
      if (model?.parentValue) addTypeAncestors(model.parentValue);
    };

    for (const c of data.unitCategory || []) {
      if (matchesItem(c)) unitCategories.add(c.value);
    }
    for (const b of data.brand || []) {
      if (matchesItem(b)) addBrandAncestors(b.value);
    }
    for (const t of data.unitType || []) {
      if (matchesItem(t)) addTypeAncestors(t.value);
    }
    for (const m of data.modelName || []) {
      if (matchesItem(m)) addModelAncestors(m.value);
    }
    for (const a of data.assetName || []) {
      if (matchesItem(a)) {
        assetNames.add(a.value);
        addModelAncestors(a.parentValue);
      }
    }

    return {unitCategory: unitCategories, brand: brands, unitType: unitTypes, modelName: modelNames, assetName: assetNames};
  }, [data.assetName, data.brand, data.modelName, data.unitCategory, data.unitType, searchQuery]);

  const levels: EquipmentLevel[] = [];
  for (const key of EQUIPMENT_MILLER_LEVELS) {
    const parent = levels.length ? levels.at(-1)?.selected : undefined;
    const rawItems =
      key === 'unitCategory'
        ? data.unitCategory || []
        : parent
          ? (data[key] || []).filter(x => x.parentValue === parent.value)
          : [];

    const visibleItems = rawItems.filter(x => {
      if (!matchedIds) return true;
      const parentMatchedDirectly =
        !!parent &&
        (parent.name.toLowerCase().includes(searchQuery) || parent.value.toLowerCase().includes(searchQuery));
      return matchedIds[key].has(x.value) || parentMatchedDirectly;
    });

    const selected = path[key]
      ? visibleItems.find(x => x.value === path[key])
      : undefined;

    levels.push({key, parent, items: visibleItems, selected});
  }

  /** Picks an item in one column (optionally toggling off if already selected) and clears deeper columns. */
  const select = (key: string, value: string, {toggle = false}: {toggle?: boolean} = {}) =>
    setPath(old => {
      const idx = EQUIPMENT_MILLER_LEVELS.indexOf(key as EquipmentLevelKey);
      if (toggle && old[key] === value) {
        const next = {...old};
        if (idx >= 0) {
          for (const k of EQUIPMENT_MILLER_LEVELS.slice(idx)) delete next[k];
        }
        return next;
      }
      const next = {...old, [key]: value};
      if (idx >= 0) {
        for (const child of EQUIPMENT_MILLER_LEVELS.slice(idx + 1)) delete next[child];
      }
      return next;
    });

  const clearSelection = () => setPath({});

  /** Navigates directly to a saved item's full Unit Category -> Brand -> Type -> Model -> Asset path. */
  const selectResolvedPath = (
    catalog: Record<string, MasterItem[]>,
    key: string,
    item: MasterItem,
  ) => {
    const idx = EQUIPMENT_MILLER_LEVELS.indexOf(key as EquipmentLevelKey);
    if (idx < 0) return;

    const next: Record<string, string> = {[key]: item.value};
    let curParent = item.parentValue;
    for (let i = idx - 1; i >= 0; i--) {
      if (!curParent) break;
      const ancestorKey = EQUIPMENT_MILLER_LEVELS[i];
      next[ancestorKey] = curParent;
      const ancestorRow = (catalog[ancestorKey] || []).find(x => x.value === curParent);
      curParent = ancestorRow?.parentValue;
    }
    setPath(next);
  };

  return {
    levels,
    childCounts,
    select,
    clearSelection,
    selectResolvedPath,
  };
}
