/** Good project / good customer: a Yes or No choice each (always one of the two), with their notes. */
import {PreAnalysisRichEditor} from '@/modules/crm/preanalysis/components/PreAnalysisRichEditor';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import type {PreAnalysisData} from '@/modules/crm/preanalysis/lib/types';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {FORM_SECTION, fieldCodeOf} from '@liugong/shared';

/** The two choices side by side; the chosen one is filled (green for Yes, red for No). */
function YesNo({value, onChange}: {value: boolean; onChange: (next: boolean) => void}) {
  const choice = (label: string, selected: boolean, color: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={() => onChange(label === 'Yes')}
      style={{
        fontSize: '0.72rem',
        fontWeight: 700,
        padding: '3px 14px',
        border: 'none',
        cursor: 'pointer',
        background: selected ? color : '#ffffff',
        color: selected ? '#ffffff' : '#64748b',
      }}
    >
      {label}
    </button>
  );
  return (
    <div
      role="radiogroup"
      style={{display: 'inline-flex', borderRadius: '5px', overflow: 'hidden', border: '1px solid #cbd5e1'}}
    >
      {choice('Yes', value, '#16a34a')}
      {choice('No', !value, '#dc2626')}
    </div>
  );
}

export function GoodProjectCustomerToggles() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  const card = (
    label: string,
    key: 'goodProject' | 'goodCustomer',
    noteKey: 'goodProjectNote' | 'goodCustomerNote',
  ) => {
    const yes = Boolean(data[key]);
    return (
      <div
        data-field={fieldCodeOf(FORM_SECTION.PA_EXPERT, key)}
        style={{
          padding: '10px',
          borderRadius: '6px',
          border: `1px solid ${yes ? '#86efac' : '#fca5a5'}`,
          background: yes ? '#f0fdf4' : '#fef2f2',
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '6px',
            marginBottom: '4px',
          }}
        >
          <span style={{fontSize: '0.8rem', fontWeight: 700, color: yes ? '#15803d' : '#b91c1c'}}>
            {label}
            {reqMark(fieldCodeOf(FORM_SECTION.PA_EXPERT, key))}?
          </span>
          <YesNo
            value={yes}
            onChange={next => {
              updateField(key, next);
              scrollToPreviewElement(`preana-preview-cell-${key}`);
            }}
          />
        </div>
        <span style={{fontSize: '0.7rem', color: '#475569'}}>Note{reqMark(fieldCodeOf(FORM_SECTION.PA_EXPERT, noteKey))}</span>
        <input aria-label="Note"
          type="text"
          name={noteKey}
          data-field={fieldCodeOf(FORM_SECTION.PA_EXPERT, noteKey)}
          value={data[noteKey as keyof PreAnalysisData] as string}
          onChange={e => updateField(noteKey, e.target.value)}
          onFocus={() => scrollToPreviewElement(`preana-preview-cell-${key}`)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            minWidth: 0,
            padding: '4px 8px',
            fontSize: '0.75rem',
            borderRadius: '4px',
            border: '1px solid #cbd5e1',
          }}
        />
        <FieldRuleNote
          code={fieldCodeOf(FORM_SECTION.PA_EXPERT, noteKey)}
          value={(data[noteKey as keyof PreAnalysisData] as string) || ''}
        />
      </div>
    );
  };
  return (
    <>
      <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '12px'}}>
        {card('Good Project', 'goodProject', 'goodProjectNote')}
        {card('Good Customer', 'goodCustomer', 'goodCustomerNote')}
      </div>

      <div>
        <label style={{fontSize: '0.75rem', fontWeight: 700, color: '#475569'}}>
          Brief Note{reqMark('PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.BRIEF-NOTE')}
        </label>
        <PreAnalysisRichEditor
          value={data.briefNote || ''}
          onChange={val => updateField('briefNote', val)}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-briefNote')}
          height={160}
          dataField="PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.BRIEF-NOTE"
        />
      </div>
    </>
  );
}
