/** Header of the active fiscal year: year, previous / next and delete. */
import {NumberInput} from '@/shared/ui/NumberInput';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {Trash2} from 'lucide-react';
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {FORM_SECTION} from '@liugong/shared';

export function FiscalYearHeader({
  canFinance,
  currentIndex,
  r,
  removeFiscalYear,
  updateField,
  handleTriggerFieldSync,
}: {
  canFinance: boolean;
  currentIndex: number;
  r: any;
  removeFiscalYear: (index: number) => void;
  updateField: (index: number, key: string, value: any) => void;
  handleTriggerFieldSync: (field: string, section?: string, extra?: any) => void;
}) {
  return (
    <div
      className="repeat-top"
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottom: '1px solid #e2e8f0',
        paddingBottom: 12,
        marginBottom: 16,
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap'}}>
        <span style={{fontWeight: 700, color: '#1e3a8a', fontSize: '0.9rem'}}>
          Financial Statement / {String(currentIndex + 1).padStart(2, '0')}
        </span>
        <div style={{display: 'flex', alignItems: 'center', gap: 6}}>
          <span style={{fontSize: '0.8rem', fontWeight: 700, color: '#475569'}}>
            Fiscal Year:
            <RequiredStar field="fiscalYear" section={FORM_SECTION.FINANCIAL} />
          </span>
          <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
            <NumberInput
              fieldKey="fiscalYear"
              data-field="fiscalYear"
              className="input-field"
              style={{
                width: 85,
                padding: '4px 8px',
                fontSize: '0.85rem',
                fontWeight: 700,
                textAlign: 'center',
              }}
              disabled={!canFinance}
              value={r.fiscalYear ?? ''}
              onValueChange={v => {
                updateField(currentIndex, 'fiscalYear', v);
                handleTriggerFieldSync('fiscalYear', 'fap-preview-sec-financial', {
                  targetFinYear: currentIndex,
                });
              }}
              onFocus={() =>
                handleTriggerFieldSync('fiscalYear', 'fap-preview-sec-financial', {
                  targetFinYear: currentIndex,
                })
              }
            />
            <FieldRuleNote
              key={`rule-${currentIndex}`}
              sectionCode={FORM_SECTION.FINANCIAL}
              fieldKey="fiscalYear"
              value={r.fiscalYear ?? ''}
            />
          </div>
        </div>
      </div>

      {canFinance && (
        <button
          type="button"
          className="icon-button danger"
          aria-label="Remove row"
          title="Delete this fiscal year"
          onClick={() => removeFiscalYear(currentIndex)}
        >
          <Trash2 size={15} />
        </button>
      )}
    </div>
  );
}
