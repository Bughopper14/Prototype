/** Left half of the screen: the action header and the seven collapsible sections of the form. */
import {FormActionHeader} from '@/modules/crm/preanalysis/components/form/FormActionHeader';
import {GeneralInfoSection} from '@/modules/crm/preanalysis/components/form/general-info/GeneralInfoSection';
import {ProjectInfoSection} from '@/modules/crm/preanalysis/components/form/project-info/ProjectInfoSection';
import {CustomerGroupSection} from '@/modules/crm/preanalysis/components/form/customer-group/CustomerGroupSection';
import {EquipmentSection} from '@/modules/crm/preanalysis/components/form/equipment/EquipmentSection';
import {DeliveryQaSection} from '@/modules/crm/preanalysis/components/form/delivery-qa/DeliveryQaSection';
import {DealerCrossCheckSection} from '@/modules/crm/preanalysis/components/form/dealer-cross-check/DealerCrossCheckSection';
import {ExpertJudgementSection} from '@/modules/crm/preanalysis/components/form/expert-judgement/ExpertJudgementSection';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import './locked-form.css';

export function FormColumn() {
  const {isInitialMountRef, highlightElement, locked} = usePreAnalysisContext();
  return (
    <div
      className="fap-detail-form-col"
      onFocusCapture={e => {
        if (isInitialMountRef.current) return;
        const target = e.target as HTMLElement;
        if (target && target.matches('input, textarea, select, button, [data-field]')) {
          const formEl = (target.closest('[data-field]') as HTMLElement) || target;
          highlightElement(formEl);
        }
      }}
      onClickCapture={e => {
        if (isInitialMountRef.current) return;
        const target = e.target as HTMLElement;
        if (target && target.matches('input, textarea, select, button, [data-field]')) {
          const formEl = (target.closest('[data-field]') as HTMLElement) || target;
          highlightElement(formEl);
        }
      }}
      style={{
        flex: '1 1 50%',
        width: '50%',
        minWidth: 0,
        height: '100%',
        overflowY: 'auto',
        overflowX: 'hidden',
        paddingRight: '8px',
        fontFamily: "'Outfit', sans-serif", // the app font
      }}
    >
      {/* Sticky Action Header */}
      <FormActionHeader />

      {/* ACCORDION SECTIONS 1 TO 7 */}
      {/* locked (submitted, approved): every field and button of the form is disabled, the buttons that only edit (add, delete, reset,
          upload, calendar) are hidden; the section headers are no buttons, so the sections still open to be read */}
      <fieldset
        disabled={locked}
        className={`fap-accordion-group${locked ? ' preana-form-locked' : ''}`}
        style={{display: 'flex', flexDirection: 'column', gap: '12px', border: 0, padding: 0, margin: 0, minWidth: 0}}
      >
        {/* SECTION 1: 1. GENERAL INFORMATION */}
        <GeneralInfoSection />

        {/* SECTION 2: 2. PROJECT INFORMATION */}
        <ProjectInfoSection />

        {/* SECTION 3: 3. CUSTOMER & GROUP BACKGROUND */}
        <CustomerGroupSection />

        {/* SECTION 4: 4. EQUIPMENT POSSIBILITY OF SUCCESS */}
        <EquipmentSection />

        {/* SECTION 5: 5. UNIT DELIVERY STATUS & QA CHECK */}
        <DeliveryQaSection />

        {/* SECTION 6: 6. CROSS-CHECK WITH DEALER / LMI (quick) */}
        <DealerCrossCheckSection />

        {/* SECTION 7: 7. EXPERT JUDGEMENT CONCLUSION */}
        <ExpertJudgementSection />
      </fieldset>
    </div>
  );
}
