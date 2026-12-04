import {usePreAnalysisContext} from '@/features/pre-analysis/components/PreAnalysisContext';
import {ChevronDown} from 'lucide-react';
import type {CSSProperties, ReactNode} from 'react';

/** "1. GENERAL INFORMATION" is shown as "General Information", the way the FAP form titles its sections. */
const sectionTitle = (title: string) =>
  title
    .replace(/^\d+\.\s*/, '')
    .toLowerCase()
    .replace(/(^|[\s/(])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());

/**
 * One numbered, collapsible card of the Pre-Analysis form, built from the classes of the FAP form accordion (fap-accordion-card, fap-accordion-header, ...), so it
 * looks the same. Its content is only rendered while the card is open.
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
  /** kept for the callers: the last section used to be drawn darker, the FAP form has no such variant */
  highlight?: boolean;
  contentStyle: CSSProperties;
  children: ReactNode;
}) {
  const {openSections, toggleSection} = usePreAnalysisContext();
  const open = !!openSections[id];
  return (
    <div id={`acc-${id}`} className={`fap-accordion-card ${open ? 'is-open' : 'is-closed'}`}>
      <div className="fap-accordion-header" onClick={() => toggleSection(id)}>
        <div className="fap-acc-header-left">
          <span className="fap-acc-step-badge">{step}</span>
          <div className="fap-acc-titles">
            <div className="fap-acc-title-row">
              <h4 className="fap-acc-title">{sectionTitle(title)}</h4>
            </div>
          </div>
        </div>
        <div className="fap-acc-header-right">
          <span className={`fap-acc-chevron ${open ? 'rotate' : ''}`}>
            <ChevronDown size={17} />
          </span>
        </div>
      </div>
      {open && (
        <div className="fap-accordion-content" style={contentStyle}>
          {children}
        </div>
      )}
    </div>
  );
}
