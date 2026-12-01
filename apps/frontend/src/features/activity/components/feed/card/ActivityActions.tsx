/** Open-section button of an activity. */
import {ArrowUpRight} from 'lucide-react';
import {type SystemActivity} from '@/features/activity/lib/types';

export function ActivityActions({
  item,
  onOpen,
}: {
  item: SystemActivity;
  onOpen: (applicationId: string, tabIndex?: number) => void;
}) {
  if (!item.applicationId && item.tabIndex === undefined) return null;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        flexShrink: 0,
        alignItems: 'flex-end',
      }}
    >
      <button
        type="button"
        onClick={() => onOpen(item.applicationId || '', item.tabIndex !== undefined ? item.tabIndex : 0)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          background: '#002c5f',
          color: '#ffffff',
          border: 'none',
          borderRadius: 6,
          padding: '7px 14px',
          fontSize: 12,
          fontWeight: 700,
          cursor: 'pointer',
          boxShadow: '0 1px 3px rgba(0, 44, 95, 0.2)',
          transition: 'background 0.15s ease',
        }}
        title={`Open ${item.companyName} at tab: ${item.section}`}
      >
        <span>Open Section</span>
        <ArrowUpRight size={14} />
      </button>
    </div>
  );
}
