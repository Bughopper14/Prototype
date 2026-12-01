/** View All + per-stage filter pills for activities. */
import {type ActivityStageOption} from '@/features/activity/lib/activity-format';

function StageFilterPill({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: '6px 14px',
        fontSize: 13,
        fontWeight: 700,
        borderRadius: 20,
        border: '1px solid',
        borderColor: active ? '#002c5f' : '#cbd5e1',
        background: active ? '#002c5f' : '#ffffff',
        color: active ? '#ffffff' : '#475569',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        transition: 'all 0.15s ease',
      }}
    >
      <span>{label}</span>
      <span
        style={{
          background: active ? 'rgba(255,255,255,0.2)' : '#e2e8f0',
          color: active ? '#ffffff' : '#334155',
          padding: '1px 7px',
          borderRadius: 999,
          fontSize: 11,
          fontWeight: 700,
        }}
      >
        {count}
      </span>
    </button>
  );
}

export function ActivityFilters({
  stageFilter,
  setStageFilter,
  stages,
  totalCount,
  stageCounts,
}: {
  stageFilter: string;
  setStageFilter: (v: string) => void;
  stages: ActivityStageOption[];
  totalCount: number;
  stageCounts: Record<string, number>;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
        marginBottom: 20,
      }}
      role="tablist"
      aria-label="Filter activities by stage"
    >
      <StageFilterPill
        label="View All"
        count={totalCount}
        active={stageFilter === 'ALL'}
        onClick={() => setStageFilter('ALL')}
      />
      {stages.map(st => (
        <StageFilterPill
          key={st.code}
          label={st.name}
          count={stageCounts[st.code] || 0}
          active={stageFilter === st.code}
          onClick={() => setStageFilter(st.code)}
        />
      ))}
    </div>
  );
}
