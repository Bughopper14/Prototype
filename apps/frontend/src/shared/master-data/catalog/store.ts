/** Master-data catalog shared by every form: in-memory store, React hook and save. */
import {api} from '@/shared/lib/api';
import {
  emptyMasterCatalog,
  validateMasterCatalog,
  validateMasterGroupItems,
  type MasterCatalog,
} from '@liugong/shared';
import {useEffect, useState} from 'react';

export const equipmentChildren = new Set(['brand', 'unitType', 'modelName', 'assetName']);
export const locationGroups = new Set(['province', 'city', 'district', 'village']);

let catalog = emptyMasterCatalog(),
  revision = 0;
/** The current catalog outside React (helpers and plain functions). */
export const currentMasterData = () => catalog;

/** The name of a branch from its code (the screens show the name, the code is only what is stored); the code itself when the branch is not in the list. */
export const branchNameOf = (code?: string | null) => (code ? catalog.branchCode?.find(b => b.value === code)?.name || code : '');

export function setMasterData(data: {catalog: MasterCatalog; revision: number}) {
  catalog = {...emptyMasterCatalog(), ...data.catalog};
  revision = data.revision;
  window.dispatchEvent(new Event('master-data-updated'));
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
