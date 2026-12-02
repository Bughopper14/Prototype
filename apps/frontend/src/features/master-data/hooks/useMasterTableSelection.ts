import {useCallback, useEffect, useMemo, useState} from 'react';

/** Shared multi-row selection state for Master Data and Master Approval tables. */
export function useMasterTableSelection(allKeys: string[], visibleKeys: string[]) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());

  const validKeySignature = useMemo(() => allKeys.join('\u0000'), [allKeys]);
  useEffect(() => {
    const valid = new Set(allKeys);
    setSelectedKeys(prev => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const key of prev) {
        if (valid.has(key)) next.add(key);
        else changed = true;
      }
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validKeySignature]);

  const allVisibleSelected = useMemo(
    () => visibleKeys.length > 0 && visibleKeys.every(k => selectedKeys.has(k)),
    [visibleKeys, selectedKeys],
  );

  const someVisibleSelected = useMemo(
    () => visibleKeys.some(k => selectedKeys.has(k)) && !allVisibleSelected,
    [visibleKeys, selectedKeys, allVisibleSelected],
  );

  const toggleRow = useCallback((key: string) => {
    setSelectedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleAllVisible = useCallback(() => {
    setSelectedKeys(prev => {
      const next = new Set(prev);
      const everyVisible = visibleKeys.length > 0 && visibleKeys.every(k => next.has(k));
      if (everyVisible) {
        for (const k of visibleKeys) next.delete(k);
      } else {
        for (const k of visibleKeys) next.add(k);
      }
      return next;
    });
  }, [visibleKeys]);

  const clearSelection = useCallback(() => {
    setSelectedKeys(new Set());
  }, []);

  return {
    selectedKeys,
    selectedCount: selectedKeys.size,
    allVisibleSelected,
    someVisibleSelected,
    toggleRow,
    toggleAllVisible,
    clearSelection,
  };
}
