/** Customer section 04: Primary Contact / PIC. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {Fields} from '@/shared/ui/Fields';
import {picFields, FORM_SECTION} from '@liugong/shared';
import {AccordionSection} from '@/shared/ui/AccordionSection';
import {fapSectionStep, fapSectionTitle} from '@/modules/crm/fap/lib/fap-section-names';

export function PrimaryContactSection() {
  const {
    draft,
    setDraft,
    openSections,
    activeFieldKey,
    handleTriggerFieldSync,
    toggleSection,
    canEditCustomerPic,
  } = useWorkspace();
  return (
    <AccordionSection
      id="acc-fap-preview-sec-pic"
      dataSection="pic"
      open={!!openSections['fap-preview-sec-pic']}
      onToggle={() => toggleSection('fap-preview-sec-pic')}
      step={fapSectionStep('fap-preview-sec-pic')}
      title={fapSectionTitle('fap-preview-sec-pic')}
    >
      <Fields
        fields={picFields}
        value={draft.pic || {}}
        disabled={!canEditCustomerPic}
        section="pic"
        ruleSection={FORM_SECTION.FAP_PIC}
        onFieldFocus={k => handleTriggerFieldSync(k, 'pic')}
        activeFieldKey={activeFieldKey}
        onChange={pic => setDraft({...draft, pic})}
      />
    </AccordionSection>
  );
}
