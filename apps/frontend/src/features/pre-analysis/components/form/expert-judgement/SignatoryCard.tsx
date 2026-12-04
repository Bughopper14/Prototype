/** One signatory: role, name, position and date. */
import {SignatoryCardHeader} from '@/features/pre-analysis/components/form/expert-judgement/SignatoryCardHeader';
import {SignatoryStampSpace} from '@/features/pre-analysis/components/form/expert-judgement/SignatoryStampSpace';
import {SignatoryNameFields} from '@/features/pre-analysis/components/form/expert-judgement/SignatoryNameFields';
import {usePreAnalysisContext} from '@/features/pre-analysis/components/PreAnalysisContext';
import type {SignatoryItem} from '@/features/pre-analysis/lib/types';

export function SignatoryCard({sig, idx}: {sig: SignatoryItem; idx: number}) {
  const {triggerSignatorySync} = usePreAnalysisContext();

  return (
    <div
      id={`preana-form-signatory-${idx}`}
      data-field={`signatory-${idx}`}
      onClick={() => triggerSignatorySync(idx)}
      className="preana-signatory-card"
      style={{
        border: '1.5px solid #cbd5e1',
        borderRadius: '8px',
        background: '#f8fafc',
        padding: '14px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
        cursor: 'pointer',
      }}
    >
      <SignatoryCardHeader sig={sig} idx={idx} />

      <SignatoryStampSpace idx={idx} />

      <SignatoryNameFields sig={sig} idx={idx} />
    </div>
  );
}
