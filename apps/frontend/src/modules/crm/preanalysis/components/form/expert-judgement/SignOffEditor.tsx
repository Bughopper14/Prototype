/** Signatures and committee authorization area. */
import {SignOffHeader} from '@/modules/crm/preanalysis/components/form/expert-judgement/SignOffHeader';
import {SignatoryCards} from '@/modules/crm/preanalysis/components/form/expert-judgement/SignatoryCards';

export function SignOffEditor() {
  return (
    <>
      {/* Sign-offs (Signatures & Committee Authorization Area) */}
      <div style={{marginTop: '20px', borderTop: '1px solid #cbd5e1', paddingTop: '16px'}}>
        <SignOffHeader />

        {/* Dynamic Signatory Cards List */}
        <SignatoryCards />
      </div>
    </>
  );
}
