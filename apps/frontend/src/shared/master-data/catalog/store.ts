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
  allowedDocumentFileTypes: string[] = [...DEFAULT_DOCUMENT_FILE_TYPES];
/** The current catalog outside React (helpers and plain functions). */
export const currentMasterData = () => catalog;

/** Global allowed upload file types read from backend .env outside React. */
export const currentAllowedDocumentFileTypes = () => allowedDocumentFileTypes;

/** The name of a branch from its code (the screens show the name, the code is only what is stored); the code itself when the branch is not in the list. */
export const branchNameOf = (code?: string | null) => (code ? catalog.branchCode?.find(b => b.value === code)?.name || code : '');

function sameFileTypeList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function setMasterData(data: {catalog: MasterCatalog; revision: number; allowedDocumentFileTypes?: string[]}) {
  catalog = {...emptyMasterCatalog(), ...data.catalog};
  revision = data.revision;
  if (data.allowedDocumentFileTypes?.length) {
    allowedDocumentFileTypes = normalizeDocumentFileTypes(data.allowedDocumentFileTypes);
  }
  window.dispatchEvent(new Event('master-data-updated'));
}

let inFlightRefresh: Promise<{catalog: MasterCatalog; revision: number; allowedDocumentFileTypes?: string[]}> | null = null;
let lastRefreshAt = 0;

/** Refreshes the in-memory master catalog from `/master-data` (deduplicated and lightly throttled). */
export function refreshMasterData(
  force = false,
): Promise<{catalog: MasterCatalog; revision: number; allowedDocumentFileTypes?: string[]}> {
  const now = Date.now();
  if (inFlightRefresh) return inFlightRefresh;
  if (!force && revision > 0 && now - lastRefreshAt < 2_000) {
    return Promise.resolve({catalog, revision, allowedDocumentFileTypes});
  }
  inFlightRefresh = api('/master-data')
    .then(data => {
      lastRefreshAt = Date.now();
      const nextTypes = data.allowedDocumentFileTypes
        ? normalizeDocumentFileTypes(data.allowedDocumentFileTypes)
        : allowedDocumentFileTypes;
      if (data.revision !== revision || !sameFileTypeList(nextTypes, allowedDocumentFileTypes)) {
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

/** Saves the catalog; with `groupKey` only that list is sent and stored (much faster than the whole catalog). */
export async function saveCatalog(next: MasterCatalog, groupKey?: string) {
  if (groupKey && next[groupKey]) {
    validateMasterGroupItems(groupKey, next[groupKey]);
    const result = await api('/master-data', 'PUT', {group: groupKey, items: next[groupKey], revision});
    setMasterData(result);
    return result;
  }
  validateMasterCatalog(next);
  const result = await api('/master-data', 'PUT', {catalog: next, revision});
  setMasterData(result);
  return result;
}

/** Quick add: stores one new item of a list. The server only adds it, so a user who may add (not edit) master data can use it. */
export async function addMasterItem(groupKey: string, item: unknown) {
  const result = await api(`/master-data/groups/${encodeURIComponent(groupKey)}/items`, 'POST', {item, revision});
  setMasterData(result);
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
  setMasterData(result);
  return result;
}
