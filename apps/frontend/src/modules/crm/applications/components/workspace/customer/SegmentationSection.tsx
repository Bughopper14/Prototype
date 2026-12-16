/** Customer section 06: industry segmentation, main business and active project contracts. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {SegmentChecklist} from '@/modules/crm/applications/components/workspace/customer/SegmentChecklist';
import {Repeater} from '@/shared/ui/Repeater';
import {projectFields, FORM_SECTION} from '@liugong/shared';
import {AccordionSection} from '@/shared/ui/AccordionSection';
import {fapSectionStep, fapSectionTitle} from '@/modules/crm/fap/lib/fap-section-names';

export function SegmentationSection() {
  const {
    draft,
    setDraft,
    openSections,
    handleTriggerFieldSync,
    toggleSection,
    canEditCustomerPic,
    activeFieldKey,
    targetProjectRow,
    setTargetProjectRow,
  } = useWorkspace();
  return (
    <AccordionSection
      id="acc-fap-preview-sec-projects"
      dataSection="projects"
      open={!!openSections['fap-preview-sec-projects']}
      onToggle={() => toggleSection('fap-preview-sec-projects')}
      step={fapSectionStep('fap-preview-sec-projects')}
      title={fapSectionTitle('fap-preview-sec-projects')}
    >
      <SegmentChecklist />
      <div style={{marginTop: 14}} />
      <Repeater
        title="Project Contracts"
        description="Active project contracts and business activities (filled by Marketing)."
        fields={projectFields}
        rows={draft.projects || []}
        disabled={!canEditCustomerPic}
        carousel
        section="projects"
        ruleSection={FORM_SECTION.FAP_SEGMENTATION}
        targetRowIndex={targetProjectRow}
        onRowChange={setTargetProjectRow}
        onFieldFocus={(k, s) => handleTriggerFieldSync(k, s || `projects-${targetProjectRow || 0}`)}
        activeFieldKey={activeFieldKey}
        onChange={projects => setDraft({...draft, projects})}
      />
    </AccordionSection>
  );
}
