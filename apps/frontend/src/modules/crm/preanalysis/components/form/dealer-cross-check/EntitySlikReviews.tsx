/** SLIK / bureau review of every group entity, one card per entity. */
import {EntitySlikCard} from '@/modules/crm/preanalysis/components/form/dealer-cross-check/EntitySlikCard';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';

export function EntitySlikReviews() {
  const {slikEntities, reqMark} = usePreAnalysisContext();
  return (
    <>
      {/* Per-PT from Subsection 3 Group Structure with Toggle YES/NO */}
      <div style={{marginTop: '8px', borderTop: '1px solid #e2e8f0', paddingTop: '10px'}}>
        <div style={{fontSize: '0.8rem', fontWeight: 700, color: '#0f294a', marginBottom: '8px'}}>
          GROUP ENTITY LIST FOR SLIK / BUREAU REVIEW:
          {reqMark('PRE-ANALYSIS-FORM.CROSS-CHECK-WITH-DEALER-LMI.APPLICANT-PEFINDO-CHECK')}
        </div>

        {slikEntities.length === 0 && (
          <div style={{fontSize: '0.8rem', color: '#64748b', fontStyle: 'italic'}}>
            Add a Head Project Name in section 2 (Project Information) to review its SLIK / bureau record.
          </div>
        )}

        {slikEntities.map((entity, idx) => (
          <EntitySlikCard key={idx} entity={entity} idx={idx} />
        ))}
      </div>{' '}
    </>
  );
}
