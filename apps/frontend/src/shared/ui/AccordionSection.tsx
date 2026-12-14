/**
 * AccordionSection: a collapsible card section with the markup and classes of the customer sections (fap-accordion-card, fap-accordion-header ...),
 * so the existing CSS applies. The header is role="button" (not a <button>, because it may hold its own action buttons) with aria-expanded,
 * aria-controls, keyboard (Enter / Space) and focus.
 *
 * Props:
 *  - id: DOM id of the card (e.g. "acc-fap-preview-sec-projects"); dataSection: value of data-section
 *  - open, onToggle
 *  - step: badge text ("06"), title, subtitle
 *  - badge: {text, success?} chip next to the title
 *  - actions: node shown on the right before the chevron; clicks and keys inside it never toggle the section
 *  - children: the body, rendered only while open (inside .fap-accordion-content)
 */
import {ChevronDown} from 'lucide-react';
import type {CSSProperties, KeyboardEvent, ReactNode} from 'react';

export function AccordionSection({
  id,
  dataSection,
  open,
  onToggle,
  step,
  title,
  subtitle,
  badge,
  actions,
  contentStyle,
  children,
}: {
  id?: string;
  dataSection?: string;
  open: boolean;
  onToggle: () => void;
  step?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: {text: ReactNode; success?: boolean};
  actions?: ReactNode;
  contentStyle?: CSSProperties;
  children?: ReactNode;
}) {
  const bodyId = id ? `${id}-body` : undefined;
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggle();
    }
  };
  return (
    <div className={`fap-accordion-card ${open ? 'is-open' : 'is-closed'}`} id={id} data-section={dataSection}>
      <div className="fap-accordion-header" role="button" tabIndex={0} aria-expanded={open} aria-controls={bodyId} onClick={onToggle} onKeyDown={onKey}>
        <div className="fap-acc-header-left">
          {step !== undefined && <span className="fap-acc-step-badge">{step}</span>}
          <div className="fap-acc-titles">
            <div className="fap-acc-title-row">
              <h4 className="fap-acc-title">{title}</h4>
              {badge && <span className={`fap-acc-badge ${badge.success ? 'success' : ''}`}>{badge.text}</span>}
            </div>
            {subtitle && <p className="fap-acc-subtitle">{subtitle}</p>}
          </div>
        </div>
        <div className="fap-acc-header-right">
          {actions && (
            <span style={{display: 'contents'}} onClick={e => e.stopPropagation()}>
              {actions}
            </span>
          )}
          <span className={`fap-acc-chevron ${open ? 'rotate' : ''}`}>
            <ChevronDown size={17} />
          </span>
        </div>
      </div>
      {open && (
        <div className="fap-accordion-content" id={bodyId} style={contentStyle}>
          {children}
        </div>
      )}
    </div>
  );
}
