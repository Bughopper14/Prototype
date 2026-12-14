/** Competition information: the fincos that also offered, with their rate and purpose (the shared EntryTable). */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {EntryTable, type EntryTableColumn} from '@/shared/ui/EntryTable';

const COLUMNS: EntryTableColumn[] = [
  {key: 'finco', label: 'Finco', code: 'PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.COMPETITION-TABLE-FINCO'},
  {key: 'rate', label: 'Rate (effective)', width: '28%', code: 'PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.COMPETITION-TABLE-RATE'},
  {key: 'purpose', label: 'Purpose', width: '25%', code: 'PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.COMPETITION-TABLE-PURPOSE'},
];

export function CompetitionTableEditor() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <div style={{marginTop: '8px'}}>
      <EntryTable
        id="preana-form-competitionTable"
        dataField="PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.COMPETITION-TABLE"
        title="Competition Information"
        titleExtra={reqMark('PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.COMPETITION-TABLE')}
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
