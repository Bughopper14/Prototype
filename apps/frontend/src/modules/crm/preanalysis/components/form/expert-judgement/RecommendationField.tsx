/** Recommendation. */
import {ClearableSelect} from '@/shared/ui/ClearableSelect';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';

export function RecommendationField() {
  const {
    reqMark,
    isNotRecommended,
    isRecommended,
    recommendationName,
    recommendationOptions,
    data,
    updateField,
    scrollToPreviewElement,
  } = usePreAnalysisContext();
  return (
    <div>
      <label
        style={{
          fontSize: '0.75rem',
          fontWeight: 700,
          color: '#475569',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '6px',
        }}
      >
        <span>RECOMMENDATION{reqMark('PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.RECOMMENDATION')}</span>
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            color: isNotRecommended ? '#b91c1c' : isRecommended ? '#15803d' : '#64748b',
          }}
        >
          {isNotRecommended ? `✕ ${recommendationName}` : isRecommended ? `✓ ${recommendationName}` : '—'}
        </span>
      </label>
      <div id="preana-input-recommendation" data-field="PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.RECOMMENDATION" style={{position: 'relative'}}>
        <ClearableSelect
          id="select-preana-recommendation"
          dataField="PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.RECOMMENDATION"
          value={data.recommendation || ''}
          options={recommendationOptions.map(item => ({value: item.value, label: item.name}))}
          onChange={val => {
            updateField('recommendation', val);
            scrollToPreviewElement('preana-preview-cell-recommendation');
          }}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-recommendation')}
          style={{
            width: '100%',
            height: '42px',
            padding: '0 14px',
            fontSize: '0.85rem',
            fontWeight: 700,
            borderRadius: '6px',
            boxSizing: 'border-box',
            transition: 'all 0.15s ease',
            border: isNotRecommended
              ? '2px solid #ef4444'
              : isRecommended
                ? '2px solid #16a34a'
                : '1px solid #cbd5e1',
            background: isNotRecommended ? '#fef2f2' : isRecommended ? '#f0fdf4' : '#ffffff',
            color: isNotRecommended ? '#991b1b' : isRecommended ? '#166534' : '#1e293b',
          }}
        />
        <FieldRuleNote code="PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.RECOMMENDATION" value={data.recommendation || ''} />
      </div>
    </div>
  );
}
