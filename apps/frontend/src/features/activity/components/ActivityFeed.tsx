/** Activity log: per-stage filtering, timeline and per-change details. */
import {ActivityCard} from '@/features/activity/components/feed/ActivityCard';
import {ActivityEmptyState} from '@/features/activity/components/feed/ActivityEmptyState';
import {ActivityFilters} from '@/features/activity/components/feed/ActivityFilters';
import {ActivityHeader} from '@/features/activity/components/feed/ActivityHeader';
import {type ActivityStageOption, resolveActivityStageCode} from '@/features/activity/lib/activity-format';
import {type SystemActivity} from '@/features/activity/lib/types';
import {useMasterData, workflowStages} from '@/shared/master-data';
import {useMemo, useState} from 'react';

interface ActivityPageProps {
  activities: SystemActivity[];
  stages?: ActivityStageOption[];
  onOpen: (applicationId: string, tabIndex?: number) => void;
  title?: string;
  subtitle?: string;
  emptyMessage?: string;
}

export function ActivityPage({
  activities,
  stages,
  onOpen,
  title = 'Recent System Activity',
  subtitle = 'Live record of application changes, form submissions, and section updates.',
  emptyMessage,
}: ActivityPageProps) {
  const master = useMasterData();
  const [stageFilter, setStageFilter] = useState<string>('ALL');

  const stageOptions = useMemo<ActivityStageOption[]>(() => {
    const base: ActivityStageOption[] =
      stages && stages.length > 0
        ? stages
        : workflowStages(master).map(s => ({code: s.value, name: s.name}));
    const seen = new Set(base.map(s => s.code.toLowerCase()));
    const extra: ActivityStageOption[] = [];
    for (const a of activities) {
      if (a.stage && !seen.has(a.stage.toLowerCase())) {
        seen.add(a.stage.toLowerCase());
        extra.push({code: a.stage, name: a.stage});
      }
    }
    return [...base, ...extra];
  }, [stages, master, activities]);

  const {stageCounts, displayList} = useMemo(() => {
    const counts: Record<string, number> = {};
    const filtered: SystemActivity[] = [];
    for (const item of activities) {
      const stageCode = resolveActivityStageCode(item, stageOptions);
      if (stageCode) counts[stageCode] = (counts[stageCode] || 0) + 1;
      if (stageFilter === 'ALL' || stageCode === stageFilter) {
        filtered.push(item);
      }
    }
    return {stageCounts: counts, displayList: filtered};
  }, [activities, stageOptions, stageFilter]);

  const activeStageLabel =
    stageFilter === 'ALL' ? undefined : stageOptions.find(s => s.code === stageFilter)?.name || stageFilter;

  return (
    <section className="panel" style={{padding: '24px 28px', borderRadius: 12}}>
      <ActivityHeader title={title} subtitle={subtitle} />
      <ActivityFilters
        stageFilter={stageFilter}
        setStageFilter={setStageFilter}
        stages={stageOptions}
        totalCount={activities.length}
        stageCounts={stageCounts}
      />

      <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
        {displayList.map(item => (
          <ActivityCard key={item.id} item={item} onOpen={onOpen} />
        ))}

        <ActivityEmptyState
          stageFilter={stageFilter}
          stageLabel={activeStageLabel}
          onResetFilter={() => setStageFilter('ALL')}
          displayList={displayList}
          activities={activities}
          emptyMessage={emptyMessage}
        />
      </div>
    </section>
  );
}
