import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {AccordionSection as SharedAccordionSection} from '@/shared/ui/AccordionSection';
import type {CSSProperties, ReactNode} from 'react';

/**
 * One numbered, collapsible card of the Pre-Analysis form, wired to PreAnalysisContext and reusing shared/ui/AccordionSection.
 */
export function AccordionSection({
  id,
  step,
  title,
  contentStyle,
  children,
}: {
  id: string;
  step: string;
  title: string;
  contentStyle: CSSProperties;
  children: ReactNode;
}) {
  const {openSections, toggleSection} = usePreAnalysisContext();
  return (
    <SharedAccordionSection
      id={`acc-${id}`}
      open={!!openSections[id]}
      onToggle={() => toggleSection(id)}
      step={step}
      title={title}
      contentStyle={contentStyle}
    >
      {children}
    </SharedAccordionSection>
  );
}
