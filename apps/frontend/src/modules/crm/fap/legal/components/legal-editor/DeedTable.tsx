/** One Legal deed section card (Drafts, Waiting for Legal review, Active deeds, or History). */
import type {ReactNode} from 'react';
import {DeedRow} from '@/modules/crm/fap/legal/components/legal-editor/DeedRow';

export type LegalSectionKind = 'drafts' | 'waiting' | 'active' | 'history';

export function DeedTable({
  section,
  title,
  subtitle,
  emptyLabel,
  list,
  headerAction,
}: {
  section: LegalSectionKind;
  title: string;
  subtitle: string;
  emptyLabel: string;
  list: any[];
  headerAction?: ReactNode;
}) {
  const isEmpty = list.length === 0;
  return (
    <section className={`legal-section-card legal-section-${section}`}>
      <div className={`legal-section-head${isEmpty ? ' is-empty' : ''}`}>
        <div className="legal-section-head-main">
          <div className="legal-list-heading">
            <h3>{title}</h3>
            {list.length > 0 && <span className={`legal-count ${section}-count`}>{list.length}</span>}
          </div>
          <p className="legal-section-subtitle">{subtitle}</p>
        </div>
        {(isEmpty || headerAction) && (
          <div className="legal-section-head-side">
            {isEmpty && <span className="legal-empty-hint">{emptyLabel}</span>}
            {headerAction}
          </div>
        )}
      </div>
      {!isEmpty && (
        <div className="table-scroll legal-section-table-wrap">
          <table className="data-table legal-deed-table">
            <thead>
              <tr>
                <th>DEED</th>
                <th>DATE</th>
                {section === 'drafts' && <th>MINISTERIAL DECREE</th>}
                <th>WHAT CHANGED</th>
                <th>STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {list.map((x: any) => (
                <DeedRow key={x.id} deed={x} section={section} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
