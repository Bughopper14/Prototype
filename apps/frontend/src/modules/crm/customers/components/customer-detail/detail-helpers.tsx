import {label} from '@liugong/shared';
import {cleanStageName, formatShortDate} from '@/modules/crm/customers/lib/customer-format';
import {formatFullRp} from '@/shared/lib/format';

export function getAppAmount(app: any, detail?: any): number {
  const n = Number(detail?.proposal?.financingValue ?? app?.financing_value ?? 0);
  return isNaN(n) ? 0 : n;
}

export function formatKtpDisplay(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '—';
  const digits = s.replace(/\D/g, '');
  if (digits.length === 16 && /^\d+$/.test(s.replace(/\s+/g, ''))) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)} ${digits.slice(12, 16)}`;
  }
  return s;
}

export function initialsOf(name?: string | null): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function statusMeta(app: any): {
  label: string;
  tone: string;
  isApproved: boolean;
  isInProgress: boolean;
  isRejected: boolean;
} {
  const raw = String(app?.status || app?.approvalStatus || '').toUpperCase();
  if (raw === 'APPROVED') {
    return {label: 'Approved', tone: 'approved', isApproved: true, isInProgress: false, isRejected: false};
  }
  if (raw === 'REJECTED' || raw === 'NEEDS_CHANGES') {
    return {label: 'Rejected', tone: 'rejected', isApproved: false, isInProgress: false, isRejected: true};
  }
  if (raw === 'SUBMITTED' || raw === 'IN_APPROVAL' || raw === 'WAITING_APPROVAL' || raw === 'IN_REVIEW') {
    return {label: 'In approval', tone: 'waiting', isApproved: false, isInProgress: true, isRejected: false};
  }
  if (raw === 'NOT_STARTED' || raw === 'NEW') {
    return {label: 'Not started', tone: 'muted', isApproved: false, isInProgress: true, isRejected: false};
  }
  return {label: 'In progress', tone: 'progress', isApproved: false, isInProgress: true, isRejected: false};
}

export type StageStepState = 'APPROVED' | 'WAITING_APPROVAL' | 'IN_PROGRESS' | 'NEEDS_CHANGES' | 'NOT_STARTED';

/** Exact SVG stage icons matching Flow 2 (green check, amber clock, blue half-circle, dashed grey circle). */
export function StageStepIcon({state, size = 11}: {state: StageStepState; size?: number}) {
  if (state === 'APPROVED') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="cdv-stage-svg">
        <circle cx="6" cy="6" r="5.5" fill="#15803D" />
        <path d="M8.6 4.2L5.1 7.7L3.4 6" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (state === 'WAITING_APPROVAL') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="cdv-stage-svg">
        <circle cx="6" cy="6" r="4.9" stroke="#B45309" strokeWidth="1.4" />
        <path d="M6 3.2V6L7.9 7.3" stroke="#B45309" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (state === 'IN_PROGRESS') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="cdv-stage-svg">
        <circle cx="6" cy="6" r="4.9" stroke="#1D4ED8" strokeWidth="1.4" />
        <path d="M6 1.8A4.2 4.2 0 0 1 6 10.2V1.8Z" fill="#1D4ED8" />
      </svg>
    );
  }
  if (state === 'NEEDS_CHANGES') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="cdv-stage-svg">
        <circle cx="6" cy="6" r="5.5" fill="#DC2626" />
        <path d="M4.2 4.2L7.8 7.8M7.8 4.2L4.2 7.8" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="cdv-stage-svg">
      <circle cx="6" cy="6" r="4.9" stroke="#94A3B8" strokeWidth="1.4" strokeDasharray="2 1.6" />
    </svg>
  );
}

export function appDisplayNo(a: any, d?: any): string {
  return (
    a?.application_number ||
    a?.applicationNumber ||
    d?.applicationNumber ||
    d?.fapNumber ||
    a?.fap_number ||
    a?.fapNumber ||
    a?.id ||
    '—'
  );
}

export function buildStageItems(a: any, d?: any): {code: string; name: string; state: StageStepState}[] {
  const wfStages: any[] = d?.workflow?.stages || [];
  if (wfStages.length > 0) {
    const progress: any[] = d?.stageProgress || [];
    const currentRounds: any[] = d?.approval?.current || [];
    const listStages: any[] = a?.stages || [];
    const docChecks: any[] = d?.documentChecks || [];
    const appNotStarted = String(d?.status || a?.status || '').toUpperCase() === 'NOT_STARTED';

    return wfStages.map(ws => {
      const sp = progress.find(p => p.stage === ws.code);
      const round = currentRounds.find(c => c.scope === 'STAGE' && c.stageCode === ws.code);
      const groupRound = ws.groupCode ? currentRounds.find(c => c.scope === 'GROUP' && c.groupCode === ws.groupCode) : undefined;
      const listStage = listStages.find(ls => ls.code === ws.code);
      const hasDocs = docChecks.some(
        chk => chk.stageCode === ws.code && ((chk.files || []).length > 0 || (chk.approvalStatus && chk.approvalStatus !== 'NOT_STARTED')),
      );

      let state: StageStepState = 'NOT_STARTED';
      if (sp?.completed || (round?.steps?.length > 0 && round.steps.every((s: any) => s.status === 'APPROVED'))) {
        const groupWaiting =
          groupRound?.steps?.some((s: any) => s.status === 'PENDING' || s.status === 'WAITING') &&
          !groupRound?.steps?.some((s: any) => s.status === 'REJECTED' && !s.reopened);
        state = groupWaiting ? 'WAITING_APPROVAL' : 'APPROVED';
      } else if (round?.steps?.some((s: any) => s.status === 'REJECTED' && !s.reopened)) {
        state = 'NEEDS_CHANGES';
      } else if (sp?.submitted || round?.steps?.some((s: any) => s.status === 'PENDING' || s.status === 'WAITING')) {
        state = 'WAITING_APPROVAL';
      } else if (
        !appNotStarted &&
        (listStage?.status === 'IN_PROGRESS' || hasDocs || d?.stage === ws.code)
      ) {
        state = 'IN_PROGRESS';
      }

      return {
        code: ws.code,
        name: cleanStageName(ws.name || ws.code) || ws.code,
        state,
      };
    });
  }

  const fallbackStages: any[] = a?.stages || [];
  return fallbackStages.map(ls => ({
    code: ls.code,
    name: cleanStageName(ls.name || ls.code) || ls.code,
    state: (ls.status as StageStepState) || 'NOT_STARTED',
  }));
}

export function buildStageSummaryLine(a: any, d?: any): string {
  const st = statusMeta(a);
  const rawStage = d?.stageName || a?.stage_name || a?.stageName || a?.stage || '';
  const stageClean = cleanStageName(rawStage);
  const stageWithWord =
    stageClean.toUpperCase() === 'FAP' ? 'FAP stage' : stageClean || 'FAP stage';

  if (st.isApproved) {
    const logs: any[] = d?.approvalLogs || [];
    const lastApproved = [...logs].reverse().find(l => String(l.action || '').toUpperCase() === 'APPROVED');
    const dt = formatShortDate(lastApproved?.actionTimestamp || a?.updated_at || a?.updatedAt || a?.created_at);
    const currentRounds: any[] = d?.approval?.current || [];
    const allSteps = currentRounds.flatMap(r => r.steps || []);
    const finalStep = allSteps[allSteps.length - 1];
    const lastDecision = finalStep?.decisions?.[finalStep.decisions.length - 1];
    const listApprovedBy = [...(a?.stages || [])]
      .reverse()
      .find((s: any) => s.approvedBy && s.approvedBy !== '-')?.approvedBy;
    const byWho = lastApproved?.actionBy || lastDecision?.by || listApprovedBy || '';
    return byWho ? `Approved ${dt} by ${byWho}` : `Approved ${dt}`;
  }

  if (st.tone === 'waiting') {
    const listWaiting = (a?.stages || []).find((s: any) => s.waiting)?.waiting;
    if (listWaiting) {
      const cleaned = String(listWaiting).replace(/,\s*level\s+\d+\s+of\s+\d+/i, '').replace(/^Waiting on\s+/i, 'waiting on ');
      return `${stageClean || 'Stage'}, ${cleaned}`;
    }
    const currentRounds: any[] = d?.approval?.current || [];
    const pendingStep = currentRounds
      .flatMap(r => r.steps || [])
      .find((s: any) => s.status === 'PENDING');
    if (pendingStep?.authorityName) {
      return `${stageClean || 'Stage'}, waiting on ${pendingStep.authorityName}`;
    }
    return `${stageClean || 'Stage'}, in approval`;
  }

  if (st.isRejected) {
    return `${stageClean || 'Stage'}, rejected`;
  }

  if (st.tone === 'muted') {
    return 'Not submitted';
  }

  const checks: any[] = d?.documentChecks || [];
  if (checks.length > 0) {
    const activeStageCode = d?.stage || a?.stage || '';
    const stageDocs = activeStageCode ? checks.filter(c => c.stageCode === activeStageCode) : [];
    const targetDocs = stageDocs.length > 0 ? stageDocs : checks;
    const uploaded = targetDocs.filter(c => (c.files || []).length > 0).length;
    return `${stageWithWord}, ${uploaded} of ${targetDocs.length} documents`;
  }

  if (Number(a?.total_docs || 0) > 0) {
    return `${stageWithWord}, ${Number(a?.approved_docs || 0)} of ${Number(a.total_docs)} documents`;
  }

  return stageWithWord;
}

export function buildFinancingSummaryLine(a: any, d?: any): string {
  const parts: string[] = [];
  const methodCode = d?.proposal?.financingMethod || a?.financing_method;
  if (methodCode) {
    parts.push(label(methodCode));
  }

  const units: any[] = d?.proposal?.units || [];
  if (units.length > 0) {
    const totalQty = units.reduce((sum, u) => sum + (Number(u.quantity) || 1), 0);
    const names = [
      ...new Set(
        units
          .map(u => {
            const raw = u.unitType || u.assetName || u.unitCategory || '';
            return raw ? label(raw).toLowerCase() : '';
          })
          .filter(Boolean),
      ),
    ];
    const unitDesc = names.length === 1 ? ` ${names[0]}` : '';
    parts.push(`${totalQty} ${totalQty === 1 ? 'unit' : 'units'}${unitDesc}`);
  }

  const amt = getAppAmount(a, d);
  if (amt > 0) {
    parts.push(formatFullRp(amt));
  }

  if (parts.length > 0) return parts.join(', ');
  const created = a?.application_date || a?.created_at || a?.createdAt;
  return created ? `Created ${formatShortDate(created)}` : 'Financing application';
}

export function docRowStatusMeta(chk: any): {label: string; tone: 'approved' | 'waiting' | 'ready' | 'rejected' | 'missing'} {
  const files: any[] = chk?.files || [];
  if (files.length === 0) return {label: 'Not uploaded', tone: 'missing'};
  const apStatus = String(chk?.approvalStatus || '').toUpperCase();
  const apState = String(chk?.approval?.state || '').toUpperCase();
  if (apStatus === 'APPROVED' || apState === 'APPROVED') {
    return {label: 'Approved', tone: 'approved'};
  }
  if (apStatus === 'REJECTED' || apState === 'REJECTED') {
    return {label: 'Rejected', tone: 'rejected'};
  }
  if (
    apStatus === 'IN_APPROVAL' ||
    apStatus === 'WAITING_COMPARISON' ||
    apState === 'IN_APPROVAL' ||
    apState === 'WAITING'
  ) {
    return {label: 'In approval', tone: 'waiting'};
  }
  return {label: 'Ready to submit', tone: 'ready'};
}
