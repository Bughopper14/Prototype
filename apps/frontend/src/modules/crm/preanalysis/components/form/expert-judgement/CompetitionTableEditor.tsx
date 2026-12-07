/** Competition information: the fincos that also offered, with their rate and purpose (the shared EntryTable). */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {EntryTable, type EntryTableColumn} from '@/shared/ui/EntryTable';

const COLUMNS: EntryTableColumn[] = [
  {key: 'finco', label: 'Finco'},
  {key: 'rate', label: 'Rate (effective)', width: '28%'},
  {key: 'purpose', label: 'Purpose', width: '25%'},
];

export function CompetitionTableEditor() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <div style={{marginTop: '8px'}}>
      <EntryTable
        id="preana-form-competitionTable"
        dataField="competitionTable"
        title="Competition Information"
        titleExtra={reqMark('competitionTable')}
        columns={COLUMNS}
        rows={data.competitionTable || []}
        onChange={next => updateField('competitionTable', next)}
        newRow={() => ({finco: '', rate: '', purpose: ''})}
        addLabel="+ Add Finco"
        onFocus={() => scrollToPreviewElement('preana-preview-cell-competitionTable')}
      />
    </div>
  );
}
