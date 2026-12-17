/**
 * Application number and date, Pre-Analysis number and FAP number: the system fields box of the FAP form (same classes, so the same look). A cell is label, value and,
 * when the number is missing, its Generate button underneath (the `intake-fap-number` cell of the FAP form). The numbers are never typed.
 */
import {Hash} from 'lucide-react';
import {GenerateFapNumberButton} from '@/modules/crm/applications/components/GenerateFapNumberButton';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';

const LABEL = {fontSize: '0.75rem', color: '#64748b', display: 'block'} as const;
const VALUE = {fontSize: '0.875rem', color: '#0f172a', wordBreak: 'break-word'} as const;

export function ApplicationIdentityBox() {
  const {data, props, generateNumber, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  const application = props.application || {};
  const applicationNumber = application.applicationNumber || application.application_number;
  const applicationDate = application.applicationDate || application.application_date;
  const fapNumber = data.fapNumber || application.fapNumber;
  return (
    <div className="intake-system-fields" style={{gridColumn: '1 / -1', margin: 0}}>
      <div className="intake-fap-number">
        <span style={LABEL}>Application number</span>
        <b style={{...VALUE, fontFamily: 'ui-monospace, Menlo, Consolas, monospace'}}>
          {applicationNumber || (props.isNew ? 'Generated on save' : '-')}
        </b>
      </div>
      <div className="intake-fap-number">
        <span style={LABEL}>Application date</span>
        <b style={VALUE}>
          {applicationDate
            ? new Date(applicationDate).toLocaleDateString('en-GB')
            : props.isNew
              ? new Date().toLocaleDateString('en-GB')
              : '-'}
        </b>
      </div>
      <div
        className="intake-fap-number"
        id="preana-input-preAnalysisNo"
        data-field="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.PRE-ANALYSIS-NO"
        style={{cursor: 'pointer'}}
        onClick={() => scrollToPreviewElement('preana-preview-cell-preAnalysisNo')}
        title="Click to show it in the document"
      >
        <span style={LABEL}>Pre-Analysis Number{reqMark('PRE-ANALYSIS-FORM.GENERAL-INFORMATION.PRE-ANALYSIS-NO')}</span>
        <b style={VALUE}>{data.preAnalysisNo || 'Not generated yet'}</b>
        {!data.preAnalysisNo && !props.isNew && (
          <span className="intake-fap-number-action" data-edit-only onClick={e => e.stopPropagation()}>
            <button
              type="button"
              className="button small"
              onClick={generateNumber}
              title="The Pre-Analysis number is made only when it is needed"
            >
              <Hash size={13} /> Generate Pre-Analysis number
            </button>
          </span>
        )}
      </div>
      <div
        className="intake-fap-number"
        id="preana-input-fapNumber"
        data-field="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.FAP-NUMBER"
        style={{cursor: 'pointer'}}
        onClick={() => scrollToPreviewElement('preana-preview-cell-fapNumber')}
        title="Click to show it in the document"
      >
        <span style={LABEL}>FAP Registration Number{reqMark('PRE-ANALYSIS-FORM.GENERAL-INFORMATION.FAP-NUMBER')}</span>
        <b style={VALUE}>{fapNumber || 'Not generated yet'}</b>
        {!fapNumber && !props.isNew && props.onApplicationChange && (
          <span className="intake-fap-number-action" data-edit-only onClick={e => e.stopPropagation()}>
            <GenerateFapNumberButton
              applicationId={props.applicationId}
              onGenerated={props.onApplicationChange}
              notify={props.notify ?? (() => undefined)}
            />
          </span>
        )}
      </div>
    </div>
  );
}
