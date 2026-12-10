/** Master-data catalog shared by every form: in-memory store, React hook and save. */
import {api} from '@/shared/lib/api';
import {
  DEFAULT_DOCUMENT_FILE_TYPES,
  emptyMasterCatalog,
  normalizeDocumentFileTypes,
  validateMasterCatalog,
  validateMasterGroupItems,
  type MasterCatalog,
} from '@liugong/shared';
import {useEffect, useState} from 'react';

export const equipmentChildren = new Set(['brand', 'unitType', 'modelName', 'assetName']);
export const locationGroups = new Set(['province', 'city', 'district', 'village']);

let catalog = emptyMasterCatalog(),
  revision = 0,
  allowedDocumentFileTypes: string[] = [...DEFAULT_DOCUMENT_FILE_TYPES],
  maxDocumentFileSizeMb = 20;
/** The current catalog outside React (helpers and plain functions). */
export const currentMasterData = () => catalog;

/** Global allowed upload file types read from backend .env outside React. */
export const currentAllowedDocumentFileTypes = () => allowedDocumentFileTypes;

/** Global max upload file size in MB / bytes read from backend .env outside React. */
export const currentMaxDocumentFileSizeMb = () => maxDocumentFileSizeMb;
export const currentMaxDocumentFileSizeBytes = () => Math.round(maxDocumentFileSizeMb * 1024 * 1024);

/** The name of a branch from its code (the screens show the name, the code is only what is stored); the code itself when the branch is not in the list. */
export const branchNameOf = (code?: string | null) => (code ? catalog.branchCode?.find(b => b.value === code)?.name || code : '');

function sameFileTypeList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function setMasterData(data: {catalog: MasterCatalog; revision: number; allowedDocumentFileTypes?: string[]; maxDocumentFileSizeMb?: number}) {
  catalog = {...emptyMasterCatalog(), ...data.catalog};
  revision = data.revision;
  if (data.allowedDocumentFileTypes?.length) {
    allowedDocumentFileTypes = normalizeDocumentFileTypes(data.allowedDocumentFileTypes);
  }
  if (typeof data.maxDocumentFileSizeMb === 'number' && Number.isFinite(data.maxDocumentFileSizeMb) && data.maxDocumentFileSizeMb > 0) {
    maxDocumentFileSizeMb = data.maxDocumentFileSizeMb;
  }
  window.dispatchEvent(new Event('master-data-updated'));
}

/** The answer of a save: the list that was saved, the new revision; `refresh` when lists derived from it (ZIP codes) must be read again. */
type SavedMasterData = {catalog: Partial<MasterCatalog>; revision: number; allowedDocumentFileTypes?: string[]; maxDocumentFileSizeMb?: number; partial?: boolean; refresh?: boolean; /** the list holds only the item that was added or changed */ merge?: boolean};

/** Puts the answer of a save in the in-memory catalog: only the saved list is replaced, so a save does not move the whole catalog around. */
export function applySavedMasterData(result: SavedMasterData) {
  if (!result.partial) return setMasterData(result as {catalog: MasterCatalog; revision: number; allowedDocumentFileTypes?: string[]; maxDocumentFileSizeMb?: number});
  if (result.merge) {
    // one item added or changed: replaced in its list by its value, or put at the end of it
    const next = {...catalog};
    for (const [group, items] of Object.entries(result.catalog)) {
      const list = [...(next[group] || [])];
      for (const item of items || []) {
        const at = list.findIndex(x => x.value === item.value);
        if (at >= 0) list[at] = item;
        else list.push(item);
      }
      next[group] = list;
    }
    catalog = next;
  } else catalog = {...catalog, ...(result.catalog as MasterCatalog)};
  revision = result.revision;
  window.dispatchEvent(new Event('master-data-updated'));
  // after the screen showed the save: the lists derived from the saved one (ZIP codes of a location list) are read again, not waited for;
  // an answer that should hold the saved item but holds none is read again too, so the screen never waits for a reload of the page
  const empty = result.merge && Object.values(result.catalog).every(items => !items?.length);
  if (result.refresh || empty) void refreshMasterData(true, true).catch(() => {});
}

let inFlightRefresh: Promise<{catalog: MasterCatalog; revision: number; allowedDocumentFileTypes?: string[]; maxDocumentFileSizeMb?: number}> | null = null;
let lastRefreshAt = 0;

/** Refreshes the in-memory master catalog from `/master-data` (deduplicated and lightly throttled). */
export function refreshMasterData(
  force = false,
  replace = false,
): Promise<{catalog: MasterCatalog; revision: number; allowedDocumentFileTypes?: string[]; maxDocumentFileSizeMb?: number}> {
  const now = Date.now();
  if (inFlightRefresh) return inFlightRefresh;
  if (!force && revision > 0 && now - lastRefreshAt < 2_000) {
    return Promise.resolve({catalog, revision, allowedDocumentFileTypes, maxDocumentFileSizeMb});
  }
  inFlightRefresh = api('/master-data')
    .then(data => {
      lastRefreshAt = Date.now();
      const nextTypes = data.allowedDocumentFileTypes
        ? normalizeDocumentFileTypes(data.allowedDocumentFileTypes)
        : allowedDocumentFileTypes;
      const nextMaxMb =
        typeof data.maxDocumentFileSizeMb === 'number' && Number.isFinite(data.maxDocumentFileSizeMb) && data.maxDocumentFileSizeMb > 0
          ? data.maxDocumentFileSizeMb
          : maxDocumentFileSizeMb;
      if (replace || data.revision !== revision || !sameFileTypeList(nextTypes, allowedDocumentFileTypes) || nextMaxMb !== maxDocumentFileSizeMb) {
        setMasterData(data);
      }
      return data;
    })
    .finally(() => {
      inFlightRefresh = null;
    });
  return inFlightRefresh;
}
export function useMasterData() {
  const [data, setData] = useState(catalog);
  useEffect(() => {
    const update = () => setData(catalog);
    window.addEventListener('master-data-updated', update);
    return () => window.removeEventListener('master-data-updated', update);
  }, []);
  return data;
}

export function useAllowedDocumentFileTypes(): string[] {
  const [types, setTypes] = useState(allowedDocumentFileTypes);
  useEffect(() => {
    const update = () => setTypes(allowedDocumentFileTypes);
    window.addEventListener('master-data-updated', update);
    return () => window.removeEventListener('master-data-updated', update);
  }, []);
  return types;
}

export function useMaxDocumentFileSizeMb(): number {
  const [maxMb, setMaxMb] = useState(maxDocumentFileSizeMb);
  useEffect(() => {
    const update = () => setMaxMb(maxDocumentFileSizeMb);
    window.addEventListener('master-data-updated', update);
    return () => window.removeEventListener('master-data-updated', update);
  }, []);
  return maxMb;
}

/** Saves the catalog; with `groupKey` only that list is sent and stored (much faster than the whole catalog). */
export async function saveCatalog(next: MasterCatalog, groupKey?: string) {
  if (groupKey && next[groupKey]) {
    validateMasterGroupItems(groupKey, next[groupKey]);
    const result = await api('/master-data', 'PUT', {group: groupKey, items: next[groupKey], revision});
    applySavedMasterData(result);
    return result;
  }
  validateMasterCatalog(next);
  const result = await api('/master-data', 'PUT', {catalog: next, revision});
  setMasterData(result);
  return result;
}

/** Adds or replaces one item of a list (an edit, or switching an item off): only that item is sent, not the list (a village list is 84,000 items). */
export async function saveMasterItem(groupKey: string, item: unknown) {
  const result = await api('/master-data', 'PUT', {group: groupKey, item, revision});
  applySavedMasterData(result);
  return result;
}

/** Quick add: stores one new item of a list. The server only adds it, so a user who may add (not edit) master data can use it. */
export async function addMasterItem(groupKey: string, item: unknown) {
  const result = await api(`/master-data/groups/${encodeURIComponent(groupKey)}/items`, 'POST', {item, revision});
  applySavedMasterData(result);
  return result;
}

/** Creates or updates a ZIP code (including renaming the code and linking Sub-Districts / Villages). */
export async function savePostalCodeItem(payload: {
  originalPostalCode?: string;
  originalCityId?: string;
  cityId: string;
  postalCode: string;
  active: boolean;
  villageIds: string[];
}) {
  const result = await api('/master-data/postal-codes', 'PUT', {...payload, revision});
  applySavedMasterData(result);
  return result;
}
