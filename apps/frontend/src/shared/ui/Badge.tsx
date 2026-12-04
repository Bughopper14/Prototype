/** Status pill (not started, in progress, in approval, rejected, approved) aligned with Applications table colors and icons. */
import {statusName, useMasterData} from '@/shared/master-data';
import {label} from '@liugong/shared';
import {Circle, CircleAlert, CircleCheck, Clock} from 'lucide-react';

const FALLBACK_LABELS: Record<string, string> = {
  NOT_STARTED: 'Not started',
  IN_PROGRESS: 'In progress',
  IN_APPROVAL: 'In approval',
  WAITING_APPROVAL: 'In approval',
  REJECTED: 'Rejected',
  NEEDS_CHANGES: 'Rejected',
  APPROVED: 'Approved',
};

function StatusIcon({code}: {code: string}) {
  if (code === 'APPROVED') {
    return <CircleCheck size={12} fill="#16a34a" color="#ffffff" strokeWidth={2.5} style={{flexShrink: 0}} />;
  }
  if (code === 'IN_APPROVAL' || code === 'WAITING_APPROVAL') {
    return <Clock size={12} strokeWidth={2.5} style={{color: '#d97706', flexShrink: 0}} />;
  }
  if (code === 'REJECTED' || code === 'NEEDS_CHANGES') {
    return <CircleAlert size={12} fill="#dc2626" color="#ffffff" strokeWidth={2.5} style={{flexShrink: 0}} />;
  }
  if (code === 'IN_PROGRESS') {
    return (
      <svg width={12} height={12} viewBox="0 0 24 24" fill="none" style={{color: '#2563eb', flexShrink: 0}}>
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth={2} />
        <path d="M12 2 A 10 10 0 0 0 12 22 Z" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (code === 'NOT_STARTED') {
    return <Circle size={12} strokeWidth={1.8} strokeDasharray="2 2" style={{color: '#94a3b8', flexShrink: 0}} />;
  }
  return <i />;
}

export function Badge({status}: {status: string}) {
  const master = useMasterData();
  const code = String(status || '').trim().toUpperCase();
  const resolved = statusName(status, master);
  const text = resolved && resolved !== status ? resolved : FALLBACK_LABELS[code] || label(status);

  return (
    <span className={'badge ' + code.toLowerCase()}>
      <StatusIcon code={code} />
      {text}
    </span>
  );
}
