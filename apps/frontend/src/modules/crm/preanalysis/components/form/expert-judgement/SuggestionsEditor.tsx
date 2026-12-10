/** Suggestions / mitigation limitations. */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {AddEntryButton, DeleteEntryButton, EntryInput} from '@/shared/ui/EntryControls';

export function SuggestionsEditor() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <>
      {/* Suggestions List */}
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '6px',
          }}
        >
          <label style={{fontSize: '0.75rem', fontWeight: 700, color: '#475569'}}>
            Suggestions / Mitigation Limitations{reqMark('PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.SUGGESTIONS')}
          </label>
          <AddEntryButton
            variant="compact"
            label="+ Add Item"
            onClick={() => {
              const next = [...(data.suggestions || []), ''];
              updateField('suggestions', next);
            }}
          />
        </div>
        <div style={{display: 'flex', flexDirection: 'column', gap: '6px'}}>
          {(data.suggestions || []).map((s, idx) => (
            <div key={idx} style={{display: 'flex', gap: '6px', alignItems: 'center'}}>
              <EntryInput
                dataField="PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.SUGGESTIONS"
                value={s}
                onChange={v => {
                  const copy = [...data.suggestions];
                  copy[idx] = v;
                  updateField('suggestions', copy);
                }}
                onFocus={() => scrollToPreviewElement('preana-preview-cell-suggestions')}
                style={{flex: 1, width: 'auto', padding: '4px 8px', borderRadius: '4px'}}
              />
              <DeleteEntryButton
                variant="icon"
                onClick={() => {
                  const copy = data.suggestions.filter((_, i) => i !== idx);
                  updateField('suggestions', copy);
                }}
              />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
