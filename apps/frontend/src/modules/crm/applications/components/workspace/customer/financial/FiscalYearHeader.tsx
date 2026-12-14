/** Header of the active fiscal year: year, previous / next and delete. */
import {NumberInput} from '@/shared/ui/NumberInput';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {Trash2} from 'lucide-react';
import {rowValueOf} from '@/shared/ui/FieldRuleNote';
import {RequiredStar} from '@/shared/ui/RequiredStar';

export function FiscalYearHeader({
  canFinance,
  currentIndex,
  r,
  removeFiscalYear,
  updateField,
  handleTriggerFieldSync,
  duplicateYear = false,
}: {
  canFinance: boolean;
  currentIndex: number;
  r: any;
  removeFiscalYear: (index: number) => void;
  updateField: (index: number, key: string, value: any) => void;
  handleTriggerFieldSync: (field: string, section?: string, extra?: any) => void;
  /** The fiscal year is already used by another year and a rule says it may not repeat. */
  duplicateYear?: boolean;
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
            <RequiredStar code="FAP-FORM.FINANCIAL-STATEMENTS.FISCAL-YEAR" />
          </span>
          {/* the rule message sits beside the year, so the header keeps its height and the year stays level with its label */}
          <div className="fiscal-year-value">
            <NumberInput
              fieldKey="fiscalYear"
              aria-label="Fiscal year"
              data-field="FAP-FORM.FINANCIAL-STATEMENTS.FISCAL-YEAR"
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
            <FieldRuleNote code="FAP-FORM.FINANCIAL-STATEMENTS.FISCAL-YEAR" value={r.fiscalYear ?? ''} valueOf={rowValueOf(r)} />
            {duplicateYear && (
              <small className="input-validation-error" role="alert">
                The same value cannot be used twice
              </small>
            )}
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
