/** One project (name, location, scope) under a head project. */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import type {PreAnalysisProjectItem} from '@/modules/crm/preanalysis/lib/types';
import {DeleteEntryButton, EntryInput} from '@/shared/ui/EntryControls';
import {MonthYearPicker} from '@/shared/ui/MonthYearPicker';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {paRowValueOf} from '@liugong/shared';

export function ProjectRow({
  item,
  pIdx,
  dataField,
  projects,
  handleRemoveProject,
  handleUpdateProject,
  onFocus,
  gIdx,
}: {
  item: PreAnalysisProjectItem;
  pIdx: number;
  /** data-field: the field code (form.section.field), or a screen name for a part with no code. */
  dataField?: string;
  projects: PreAnalysisProjectItem[];
  handleRemoveProject: (gIdx: number, pIdx: number) => void;
  handleUpdateProject: (gIdx: number, pIdx: number, patch: Partial<PreAnalysisProjectItem>) => void;
  onFocus: (() => void) | undefined;
  gIdx: number;
}) {
  const {reqMark} = usePreAnalysisContext();
  // the columns of the list are fields of their own: CURRENT-PROJECTS-PROJECT-NAME and so on (Master Data form fields)
  const col = (part: string) => (dataField ? `${dataField}-${part}` : undefined);
  const mark = (part: string) => (col(part) ? reqMark(col(part)!) : null);
  const note = (part: string, value: unknown) => (col(part) ? <FieldRuleNote code={col(part)!} value={value} valueOf={paRowValueOf(item)} /> : null);
  const startLabel = {
    fontSize: '0.68rem',
    fontWeight: 700,
    color: '#64748b',
    display: 'block',
    marginBottom: '2px',
  } as const;
  return (
    <div
      style={{
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: '6px',
        padding: '8px 10px',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
      }}
    >
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
        <span style={{fontSize: '0.7rem', fontWeight: 700, color: '#475569'}}>#{pIdx + 1}</span>
        {projects.length > 1 && (
          <DeleteEntryButton
            onClick={() => handleRemoveProject(gIdx, pIdx)}
            title="Delete this project item"
          />
        )}
      </div>

      <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '8px'}}>
        <div>
          <label
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              color: '#64748b',
              display: 'block',
              marginBottom: '2px',
            }}
          >
            Project Name{mark('PROJECT-NAME')}
          </label>
          <EntryInput
            size="row"
            ariaLabel="Project name"
            dataField={col('PROJECT-NAME')}
            value={item.projectName || ''}
            onChange={v => handleUpdateProject(gIdx, pIdx, {projectName: v})}
            onFocus={onFocus}
            onClick={onFocus}
          />
          {note('PROJECT-NAME', item.projectName)}
        </div>
        <div>
          <label
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              color: '#64748b',
              display: 'block',
              marginBottom: '2px',
            }}
          >
            Location{mark('LOCATION')}
          </label>
          <EntryInput
            size="row"
            ariaLabel="Project location"
            dataField={col('LOCATION')}
            value={item.location || ''}
            onChange={v => handleUpdateProject(gIdx, pIdx, {location: v})}
            onFocus={onFocus}
            onClick={onFocus}
          />
          {note('LOCATION', item.location)}
        </div>
      </div>

      <div>
        <label
          style={{
            fontSize: '0.68rem',
            fontWeight: 700,
            color: '#64748b',
            display: 'block',
            marginBottom: '2px',
          }}
        >
          Scope{mark('SCOPE')}
        </label>
        <EntryInput
          size="row"
          ariaLabel="Project scope"
          dataField={col('SCOPE')}
          value={item.scope || ''}
          onChange={v => handleUpdateProject(gIdx, pIdx, {scope: v})}
          onFocus={onFocus}
          onClick={onFocus}
        />
        {note('SCOPE', item.scope)}
      </div>

      <div data-field={col('START-YEAR')} data-rule-fields={col('START-MONTH')}>
        <span style={startLabel}>Start Date{mark('START-MONTH') ?? mark('START-YEAR')}</span>
        <MonthYearPicker
          label="Start Date"
          month={item.startMonth || ''}
          year={item.startYear || ''}
          onChange={(startMonth, startYear) => handleUpdateProject(gIdx, pIdx, {startMonth, startYear})}
          onFocus={onFocus}
        />
        {note('START-YEAR', item.startYear)}
      </div>
    </div>
  );
}
