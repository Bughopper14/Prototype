/** Country → province → city → district → village (sub-district) + postal code cascade. */
import type {MasterItem} from '@liugong/shared';
import {useMemo, useState} from 'react';

export const LOCATION_LEVELS = ['province', 'city', 'district', 'village'] as const;

export interface LocationLevel {
  key: 'province' | 'city' | 'district' | 'village';
  parent?: MasterItem;
  items: MasterItem[];
  selected?: MasterItem;
}

export function useLocationLevels(
  data: Record<string, MasterItem[]>,
  options: {search?: string} = {},
) {
  const [countryValue, setCountryValue] = useState('');
  const [path, setPath] = useState<Record<string, string>>({});

  const searchQuery = (options.search || '').trim().toLowerCase();

  const countries = useMemo(() => (data.country || []).filter(x => x.active), [data.country]);
  const country = useMemo(() => {
    const id = countries.find(x => x.value === 'ID');
    return countries.find(x => x.value === countryValue) || id || countries[0];
  }, [countries, countryValue]);

  /** Precomputed child counts per parent value so each row can show "N cities", "N districts", etc. */
  const childCounts = useMemo(() => {
    const countByParent = (rows: MasterItem[] | undefined) => {
      const map = new Map<string, number>();
      for (const r of rows || []) {
        if (!r.active) continue;
        const p = r.parentValue || '';
        if (!p) continue;
        map.set(p, (map.get(p) || 0) + 1);
      }
      return map;
    };
    return {
      province: countByParent(data.city),
      city: countByParent(data.district),
      district: countByParent(data.village),
    };
  }, [data.city, data.district, data.village]);

  /** Ancestor-aware search index across all 5 region levels including ZIP codes. */
  const matchedIds = useMemo(() => {
    if (!searchQuery) return null;

    const provinces = new Set<string>();
    const cities = new Set<string>();
    const districts = new Set<string>();
    const villages = new Set<string>();
    const postalCodes = new Set<string>();

    const provById = new Map((data.province || []).map(p => [p.value, p]));
    const cityById = new Map((data.city || []).map(c => [c.value, c]));
    const distById = new Map((data.district || []).map(d => [d.value, d]));

    const addCityAncestors = (cityId?: string) => {
      if (!cityId) return;
      cities.add(cityId);
      const city = cityById.get(cityId);
      if (city?.parentValue) provinces.add(city.parentValue);
    };

    const addDistrictAncestors = (districtId?: string) => {
      if (!districtId) return;
      districts.add(districtId);
      const dist = distById.get(districtId);
      if (dist?.parentValue) addCityAncestors(dist.parentValue);
    };

    for (const p of data.province || []) {
      if (p.name.toLowerCase().includes(searchQuery)) provinces.add(p.value);
    }
    for (const c of data.city || []) {
      if (c.name.toLowerCase().includes(searchQuery)) addCityAncestors(c.value);
    }
    for (const d of data.district || []) {
      if (d.name.toLowerCase().includes(searchQuery)) addDistrictAncestors(d.value);
    }
    for (const v of data.village || []) {
      if (
        v.name.toLowerCase().includes(searchQuery) ||
        (v.zipCode && v.zipCode.toLowerCase().includes(searchQuery))
      ) {
        villages.add(v.value);
        addDistrictAncestors(v.parentValue);
      }
    }
    for (const z of data.postalCode || []) {
      if (z.value.toLowerCase().includes(searchQuery) || z.name.toLowerCase().includes(searchQuery)) {
        postalCodes.add(`${z.parentValue || ''}|${z.value}`);
        addCityAncestors(z.parentValue);
      }
    }

    // If a parent itself matched, keep its direct/sub children browsable too when navigating into it.
    return {provinces, cities, districts, villages, postalCodes, provById, cityById, distById};
  }, [data.city, data.district, data.postalCode, data.province, data.village, searchQuery]);

  const levels: LocationLevel[] = [];
  for (const key of LOCATION_LEVELS) {
    const parent = levels.length ? levels.at(-1)?.selected : country;
    const rawItems = parent
      ? (data[key] || []).filter(x => x.parentValue === parent.value || !x.parentValue)
      : [];

    const visibleItems = rawItems.filter(x => {
      if (!x.active) return false;
      if (!matchedIds) return true;
      if (key === 'province') return matchedIds.provinces.has(x.value);
      if (key === 'city') {
        const parentMatchedDirectly = parent && parent.name.toLowerCase().includes(searchQuery);
        return matchedIds.cities.has(x.value) || parentMatchedDirectly;
      }
      if (key === 'district') {
        const cityMatchedDirectly = parent && parent.name.toLowerCase().includes(searchQuery);
        return matchedIds.districts.has(x.value) || cityMatchedDirectly;
      }
      const distMatchedDirectly = parent && parent.name.toLowerCase().includes(searchQuery);
      return matchedIds.villages.has(x.value) || distMatchedDirectly;
    });

    const selected = path[key]
      ? visibleItems.find(x => x.value === path[key] && x.active)
      : undefined;

    levels.push({key, parent, items: visibleItems, selected});
  }

  const selectedCity = levels.find(l => l.key === 'city')?.selected;
  const selectedVillage = levels.find(l => l.key === 'village')?.selected;

  const postalCodes = useMemo(() => {
    if (!selectedCity) return [];
    return (data.postalCode || []).filter(z => {
      if (z.parentValue !== selectedCity.value) return false;
      if (!z.active) return false;
      if (selectedVillage) {
        if (!selectedVillage.zipCode || z.value !== selectedVillage.zipCode) return false;
      }
      if (!matchedIds) return true;
      const cityMatched = selectedCity.name.toLowerCase().includes(searchQuery);
      const villageMatchesZip = selectedVillage?.zipCode === z.value;
      return (
        matchedIds.postalCodes.has(`${z.parentValue || ''}|${z.value}`) ||
        cityMatched ||
        villageMatchesZip
      );
    });
  }, [data.postalCode, matchedIds, searchQuery, selectedCity, selectedVillage]);

  /** Picks an item in one column (optionally toggling off if already selected) and clears deeper columns. */
  const select = (key: string, value: string, {toggle = false}: {toggle?: boolean} = {}) =>
    setPath(old => {
      const idx = LOCATION_LEVELS.indexOf(key as (typeof LOCATION_LEVELS)[number]);
      if (toggle && old[key] === value) {
        const next = {...old};
        if (idx >= 0) {
          for (const k of LOCATION_LEVELS.slice(idx)) delete next[k];
        }
        return next;
      }
      const next = {...old, [key]: value};
      if (idx >= 0) {
        for (const child of LOCATION_LEVELS.slice(idx + 1)) delete next[child];
      }
      return next;
    });

  const clearSelection = () => setPath({});

  const selectCountry = (value: string) => {
    setCountryValue(value);
    setPath({});
  };

  /** Navigates directly to a saved item's full Province -> City -> District -> Village path. */
  const selectResolvedPath = (
    catalog: Record<string, MasterItem[]>,
    key: string,
    item: MasterItem,
  ) => {
    const next: Record<string, string> = {};
    if (key === 'postalCode') {
      const city = (catalog.city || []).find(c => c.value === item.parentValue);
      if (city) {
        next.city = city.value;
        const prov = (catalog.province || []).find(p => p.value === city.parentValue);
        if (prov) {
          next.province = prov.value;
          if (prov.parentValue) setCountryValue(prov.parentValue);
        }
      }
      setPath(next);
      return;
    }

    const idx = LOCATION_LEVELS.indexOf(key as (typeof LOCATION_LEVELS)[number]);
    if (idx < 0) return;

    next[key] = item.value;
    let curParent = item.parentValue;
    for (let i = idx - 1; i >= 0; i--) {
      if (!curParent) break;
      const ancestorKey = LOCATION_LEVELS[i];
      next[ancestorKey] = curParent;
      const ancestorRow = (catalog[ancestorKey] || []).find(x => x.value === curParent);
      curParent = ancestorRow?.parentValue;
    }
    if (curParent) setCountryValue(curParent);
    setPath(next);
  };

  return {
    countries,
    country,
    levels,
    postalCodes,
    selectedCity,
    selectedVillage,
    childCounts,
    select,
    clearSelection,
    selectCountry,
    selectResolvedPath,
  };
}
