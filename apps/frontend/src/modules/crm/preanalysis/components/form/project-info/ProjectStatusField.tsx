/** Project status and its remarks. */
import {ClearableSelect} from '@/shared/ui/ClearableSelect';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';

export function ProjectStatusField() {
  const {
    data,
    updateField,
    scrollToPreviewElement,
    reqMark,
    projectStatusOptions,
    projectStatusNeedsRemarks,
  } = usePreAnalysisContext();
  return (
    <>
      {/* PROJECT STATUS: DROPDOWN + REMARKS */}
      <div
        style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '8px',
          padding: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        <label style={{fontSize: '0.75rem', fontWeight: 700, color: '#1e3a8a', margin: 0}}>
          Project Status{reqMark('PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-STATUS')}
        </label>
        <ClearableSelect
          dataField="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-STATUS"
          value={data.projectStatus === 'None' ? '' : data.projectStatus || ''}
          options={projectStatusOptions.map(item => ({value: item.value, label: item.name}))}
          onChange={val => updateField('projectStatus', val)}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-projectStatus')}
          style={{
            width: '100%',
            padding: '7px 10px',
            fontSize: '0.8rem',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            background: '#ffffff',
          }}
        />
        <FieldRuleNote code="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-STATUS" value={data.projectStatus === 'None' ? '' : data.projectStatus || ''} />

        <div>
          <label
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              color: '#64748b',
              display: 'block',
              marginBottom: '3px',
            }}
          >
            Project Status Remarks{reqMark('PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-STATUS-REMARKS')}
            {projectStatusNeedsRemarks && (
              <span style={{color: '#b91c1c'}}> * (required for this status)</span>
            )}
          </label>
          <input aria-label="Project status remarks"
            type="text"
            name="projectStatusRemarks"
            data-field="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-STATUS-REMARKS"
            value={data.projectStatusRemarks || ''}
            onChange={e => updateField('projectStatusRemarks', e.target.value)}
            onFocus={() => scrollToPreviewElement('preana-preview-cell-projectStatus')}
            style={{
              width: '100%',
              padding: '6px 10px',
              fontSize: '0.8rem',
              borderRadius: '4px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
            }}
          />
          <FieldRuleNote code="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-STATUS-REMARKS" value={data.projectStatusRemarks || ''} />
        </div>
      </div>
    </>
  );
}
