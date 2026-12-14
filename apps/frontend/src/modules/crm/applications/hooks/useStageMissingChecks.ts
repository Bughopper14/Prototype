/** Fetches and caches pre-submit missing item checks for all unlocked workflow stages. */
import type {Gap} from '@/modules/crm/applications/components/workspace/dialogs/ApprovalDialogs';
import {api} from '@/shared/lib/api';
import {FORM_SECTION} from '@liugong/shared';
import {useCallback, useEffect, useMemo, useState} from 'react';

function fallbackProgress(gaps: Gap[]): number {
  if (!gaps.length) return 100;
  const formMissing = gaps.filter(g => g.target === 'FAP_FORM' || g.target === 'PRE_ANALYSIS').length;
  const formPenalty = Math.min(20, formMissing * 2);
  const legalGaps = gaps.filter(g => g.target === 'LEGAL');
  const legalPenalty = !legalGaps.length
    ? 0
    : legalGaps.every(g => /is still in approval/i.test(g.label))
      ? 12
      : legalGaps.some(g => (g.operatorCode === 'ROWS_GTE' && g.sectionCode === FORM_SECTION.FAP_DEEDS) || /No deed is approved yet/i.test(g.label))
        ? 40
        : 25;
  const docMissing = gaps.filter(g => g.target === 'DOCUMENTS').length;
  const docPenalty = docMissing > 0 ? Math.min(40, Math.max(12, docMissing * 15)) : 0;
  return Math.max(0, Math.min(99, 100 - formPenalty - legalPenalty - docPenalty));
}

export function useStageMissingChecks(a: any, isNew?: boolean, isSubmitTab?: boolean) {
  const [missingByStage, setMissingByStage] = useState<Record<string, Gap[]>>({});
  const [progressByStage, setProgressByStage] = useState<Record<string, number>>({});
  const [checkErrorByStage, setCheckErrorByStage] = useState<Record<string, string>>({});
  const [checkingMissing, setCheckingMissing] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const retryStageChecks = useCallback(() => setReloadTick(t => t + 1), []);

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
        .map((d: any) => {
          const ownApprovedSteps = (d.approval?.steps || []).filter((s: any) => s.status === 'APPROVED').length;
          const waitApprovedSteps = (d.approval?.waitingSteps || []).filter((s: any) => s.status === 'APPROVED').length;
          return `${d.id}:${(d.files || []).length}:${d.isMandatory ? 1 : 0}:${d.status || ''}:${d.approvalStatus || ''}:${d.approval?.state || ''}:${ownApprovedSteps}:${waitApprovedSteps}`;
        })
        .join(','),
    [a?.documentChecks],
  );

  const legalKey = useMemo(() => {
    const deeds = (a?.legal?.deeds || [])
      .map((d: any) => {
        const shareSum = (d.stakeholders || []).reduce((sum: number, s: any) => sum + Number(s.sharePercentage || 0), 0);
        return `${d.id}:${d.type}:${(d.stakeholders || []).length}:${shareSum.toFixed(2)}:${d.approval?.status || ''}`;
      })
      .join(',');
    const approvalRounds = (a?.approval?.current || [])
      .filter((c: any) => c.scope === 'SECTION')
      .map((c: any) => `${c.sectionCode}:${c.subjectId || ''}:${(c.steps || []).map((s: any) => s.status).join('/')}`)
      .join(',');
    return `${deeds}|${approvalRounds}`;
  }, [a?.legal?.deeds, a?.approval?.current]);

  useEffect(() => {
    if (isNew || !a?.id) {
      setMissingByStage({});
      setProgressByStage({});
      setCheckErrorByStage({});
      setCheckingMissing(false);
      return;
    }
    const toCheck = openStagesKey ? openStagesKey.split(',').filter(Boolean) : [];
    if (!toCheck.length) {
      setMissingByStage({});
      setProgressByStage({});
      setCheckErrorByStage({});
      setCheckingMissing(false);
      return;
    }
    let alive = true;
    setCheckingMissing(true);
    Promise.all(
      toCheck.map(code =>
        api(`/applications/${a.id}/stages/${encodeURIComponent(code)}/check`)
          .then((r: any) => {
            const gaps = Array.isArray(r?.missing) ? (r.missing as Gap[]) : [];
            const progress = typeof r?.progress === 'number' ? r.progress : fallbackProgress(gaps);
            return {ok: true as const, code, gaps, progress};
          })
          .catch((e: any) => ({
            ok: false as const,
            code,
            error: e?.message || 'Could not check stage readiness.',
          })),
      ),
    )
      .then(entries => {
        if (!alive) return;
        const nextMissing: Record<string, Gap[]> = {};
        const nextProgress: Record<string, number> = {};
        const nextErrors: Record<string, string> = {};
        for (const entry of entries) {
          if (entry.ok) {
            nextMissing[entry.code] = entry.gaps;
            nextProgress[entry.code] = entry.progress;
          } else {
            nextErrors[entry.code] = entry.error;
          }
        }
        setMissingByStage(nextMissing);
        setProgressByStage(nextProgress);
        setCheckErrorByStage(nextErrors);
      })
      .finally(() => {
        if (alive) setCheckingMissing(false);
      });
    return () => {
      alive = false;
    };
  }, [a?.id, a?.updatedAt, isNew, openStagesKey, docsKey, legalKey, isSubmitTab, reloadTick]);

  return {missingByStage, progressByStage, checkingMissing, checkErrorByStage, retryStageChecks};
}
