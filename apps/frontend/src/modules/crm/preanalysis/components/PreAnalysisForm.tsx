import {Building2} from 'lucide-react';
import {PreAnalysisContext, usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {FormColumn} from '@/modules/crm/preanalysis/components/form/FormColumn';
import {SaveDraftButton} from '@/modules/crm/preanalysis/components/form/SaveDraftButton';
import {PreviewColumn} from '@/modules/crm/preanalysis/components/preview/PreviewColumn';
import {usePreAnalysisState} from '@/modules/crm/preanalysis/hooks/usePreAnalysisState';
import type {PreAnalysisFormProps} from '@/modules/crm/preanalysis/lib/types';

/** The company line under the title, as the FAP form shows it: name, NIB and NPWP. */
function CompanyStrip() {
  const {data, props} = usePreAnalysisContext();
  const customer = props.application?.customer || props.customer || {};
  return (
    <div className="customer-reference" style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px'}}>
      <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
        <Building2 size={18} />
        <span>
          <b>{customer.companyName || props.application?.companyName || data.customerProjectName || 'New Applicant'}</b>, NIB {customer.nib || props.application?.nib || '—'}, NPWP{' '}
          {data.taxId || customer.npwp || '—'}
        </span>
      </div>
      {props.headerActions && <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>{props.headerActions}</div>}
    </div>
  );
}

/**
 * Pre-Analysis screen: the editable form on the left and the live document preview on the right (`previewOnly`: the document alone). In the workspace it is
 * wrapped like the FAP tab: a panel with its title, the company line, the two columns and the save button in the footer.
 */
export function PreAnalysisForm(props: PreAnalysisFormProps) {
  const state = usePreAnalysisState(props);
  if (props.previewOnly)
    return (
      <PreAnalysisContext.Provider value={state}>
        <div className="pre-analysis-container" style={{display: 'flex', flex: '1 1 auto', height: '640px', overflow: 'hidden'}}>
          <PreviewColumn alone />
        </div>
      </PreAnalysisContext.Provider>
    );
  return (
    <PreAnalysisContext.Provider value={state}>
      <section className="panel form-panel">
        <div className="panel-head">
          <div>
            <h2>Pre-Analysis</h2>
            <p>Quick screening, interview base and expert judgement</p>
          </div>
        </div>
        <div className="form-body">
          <CompanyStrip />
          <div
            className="fap-detail-split-container pre-analysis-container"
            style={{height: 'calc(100vh - 340px)', minHeight: '560px', overflow: 'hidden', marginTop: 14}}
          >
            {/* LEFT COLUMN: 50% EDITABLE FORM */}
            <FormColumn />

            {/* RIGHT COLUMN: 50% LIVE DOCUMENT PREVIEW (DIGITAL TWIN 1:1 WITH PDF) */}
            <PreviewColumn />
          </div>
        </div>
        {/* Save: the footer of the panel, where the FAP form has it */}
        <div className="form-bottom-actions">
          <div className="form-bottom-left" />
          <div className="form-bottom-right">
            <SaveDraftButton />
          </div>
        </div>
      </section>
    </PreAnalysisContext.Provider>
  );
}
