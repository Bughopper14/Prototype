/** Company milestones (the shared EntryTable). */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {EntryTable, type EntryTableColumn} from '@/shared/ui/EntryTable';

const COLUMNS: EntryTableColumn[] = [
  {key: 'year', label: 'Year', width: '18%'},
  {key: 'milestone', label: 'Milestone'},
];

export function MilestonesField() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <EntryTable
      id="preana-form-milestones"
      dataField="PRE-ANALYSIS-FORM.CUSTOMER-GROUP-BACKGROUND.MILESTONES"
      title="Company Milestones"
      titleExtra={reqMark('PRE-ANALYSIS-FORM.CUSTOMER-GROUP-BACKGROUND.MILESTONES')}
      columns={COLUMNS}
      rows={data.milestones || []}
      onChange={next => updateField('milestones', next)}
      newRow={() => ({year: '', milestone: ''})}
      addLabel="+ Add Milestone"
      onFocus={() => scrollToPreviewElement('preana-preview-cell-milestones')}
    />
  );
}
