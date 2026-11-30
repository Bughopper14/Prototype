/** Fetches and caches pre-submit missing item checks for all unlocked workflow stages. */
import type {Gap} from '@/features/applications/components/workspace/dialogs/ApprovalDialogs';
import {api} from '@/shared/lib/api';
import {useEffect, useMemo, useState} from 'react';

export function useStageMissingChecks(a: any, isNew?: boolean) {
  const [missingByStage, setMissingByStage] = useState<Record<string, Gap[]>>({});
  const [checkingMissing, setCheckingMissing] = useState(false);

  const stages: any[] = a?.stageProgress || [];
  const openStagesKey = useMemo(
    () =>
      stages
        .filter(st => st.canSubmit && !st.submitted && !st.completed)
        .map(st => st.stage)
        .join(','),
    [stages],
  );

  const docsKey = useMemo(
    () =>
      (a?.documentChecks || [])
        .map((d: any) => `${d.id}:${(d.files || []).length}:${d.isMandatory ? 1 : 0}:${d.approvalStatus || ''}`)
        .join(','),
    [a?.documentChecks],
  );

  useEffect(() => {
    if (isNew || !a?.id) {
      setMissingByStage({});
      setCheckingMissing(false);
      return;
    }
    const toCheck = openStagesKey ? openStagesKey.split(',').filter(Boolean) : [];
    if (!toCheck.length) {
      setMissingByStage({});
      setCheckingMissing(false);
      return;
    }
    let alive = true;
    setCheckingMissing(true);
    Promise.all(
      toCheck.map(code =>
        api(`/applications/${a.id}/stages/${encodeURIComponent(code)}/check`)
          .then((r: any) => [code, Array.isArray(r?.missing) ? (r.missing as Gap[]) : []] as const)
          .catch(() => [code, [] as Gap[]] as const),
      ),
    )
      .then(entries => {
        if (!alive) return;
        const next: Record<string, Gap[]> = {};
        for (const [code, gaps] of entries) next[code] = gaps;
        setMissingByStage(next);
      })
      .finally(() => {
        if (alive) setCheckingMissing(false);
      });
    return () => {
      alive = false;
    };
  }, [a?.id, a?.updatedAt, isNew, openStagesKey, docsKey]);

  return {missingByStage, checkingMissing};
}
