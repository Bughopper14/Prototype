/** The signatory cards. */
import {SignatoryCard} from '@/modules/crm/preanalysis/components/form/expert-judgement/SignatoryCard';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {AddEntryButton} from '@/shared/ui/EntryControls';

export function SignatoryCards() {
  const {currentSignatories, handleAddSignatory} = usePreAnalysisContext();
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: '14px'}}>
      {currentSignatories.map((sig, idx) => (
        <SignatoryCard key={sig.id || idx} sig={sig} idx={idx} />
      ))}

      <div style={{textAlign: 'center', marginTop: '4px'}}>
        <AddEntryButton variant="dashed" label="Add Another Signatory" onClick={handleAddSignatory} />
      </div>
    </div>
  );
}
