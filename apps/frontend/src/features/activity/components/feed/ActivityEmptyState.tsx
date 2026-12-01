/** Shown when no activity matches the selected stage filter. */
import {Activity} from 'lucide-react';
import {type SystemActivity} from '@/features/activity/lib/types';

export function ActivityEmptyState({
  stageFilter,
  stageLabel,
  onResetFilter,
  displayList,
  activities,
  emptyMessage,
}: {
  stageFilter: string;
  stageLabel?: string;
  onResetFilter: () => void;
  displayList: SystemActivity[];
  activities: SystemActivity[];
  emptyMessage: string | undefined;
}) {
  if (displayList.length > 0) return null;

  const isFiltered = stageFilter !== 'ALL' && activities.length > 0;

  return (
    <div
      style={{
        padding: '48px 24px',
        textAlign: 'center',
        background: '#f8fafc',
        border: '1px dashed #cbd5e1',
        borderRadius: 12,
        color: '#64748b',
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: '50%',
          background: '#e0f2fe',
          color: '#0284c7',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 12,
        }}
      >
        <Activity size={24} />
      </div>
      <h3 style={{margin: '0 0 6px', fontSize: 16, fontWeight: 700, color: '#1e293b'}}>
        {isFiltered ? `No activities in ${stageLabel || stageFilter}` : emptyMessage || 'No activity history yet'}
      </h3>
      <p style={{margin: 0, fontSize: 13, color: '#64748b'}}>
        {isFiltered
          ? 'No activity records found for this stage yet.'
          : 'Real-time application changes and updates will be logged here automatically.'}
      </p>
      {isFiltered && (
        <div style={{marginTop: 14}}>
          <button
            type="button"
            onClick={onResetFilter}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 16px',
              fontSize: 13,
              fontWeight: 700,
              color: '#002c5f',
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              cursor: 'pointer',
              boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
            }}
          >
            View All ({activities.length})
          </button>
        </div>
      )}
    </div>
  );
}
