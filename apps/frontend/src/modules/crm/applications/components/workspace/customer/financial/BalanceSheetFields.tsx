/** Balance sheet (Neraca) inputs of the active year. */
import {NumberInput} from '@/shared/ui/NumberInput';
import {FieldRuleNote, rowValueOf} from '@/shared/ui/FieldRuleNote';
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {FORM_SECTION, fieldCodeOf} from '@liugong/shared';

export function BalanceSheetFields({
  canFinance,
  currentIndex,
  r,
  updateField,
  handleTriggerFieldSync,
}: {
  canFinance: boolean;
  currentIndex: number;
  r: any;
  updateField: (index: number, key: string, value: any) => void;
  handleTriggerFieldSync: (field: string, section?: string, extra?: any) => void;
}) {
  return (
    <div style={{background: '#f8fafc', padding: '14px', borderRadius: 8, border: '1px solid #e2e8f0'}}>
      <h4
        style={{
          margin: '0 0 12px',
          fontSize: '0.82rem',
          fontWeight: 700,
          color: '#1e40af',
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
        }}
      >
        Balance Sheet (Neraca)
      </h4>
      <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
        {[
          {key: 'currentAssets', label: 'Current Assets'},
          {key: 'nonCurrentAssets', label: 'Non-Current Assets'},
          {key: 'totalAssets', label: 'Total Assets', isTotal: true},
          {key: 'currentLiabilities', label: 'Current Liabilities'},
          {key: 'nonCurrentLiabilities', label: 'Non-Current Liabilities'},
          {key: 'totalLiabilities', label: 'Total Liabilities', isTotal: true},
          {key: 'equity', label: 'Equity'},
          {key: 'totalLiabAndEquity', label: 'Total Liabilities & Equity', isTotal: true},
        ].map(item => (
          <div
            key={item.key}
            className="fap-fin-row"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <label
              className="fap-fin-row-label"
              style={{
                fontSize: '0.78rem',
                fontWeight: item.isTotal ? 700 : 500,
                color: item.isTotal ? '#0f172a' : '#334155',
                flex: 1,
                minWidth: 0,
              }}
            >
              {item.label}
              <RequiredStar code={fieldCodeOf(FORM_SECTION.FAP_FINANCIAL, item.key)} />
            </label>
            <div className="fap-fin-row-input-wrap" style={{display: 'flex', flexDirection: 'column', alignItems: 'flex-end'}}>
              <NumberInput
                fieldKey={item.key}
                aria-label={item.label}
                data-field={fieldCodeOf(FORM_SECTION.FAP_FINANCIAL, item.key)}
                className={item.isTotal ? 'input-field fap-fin-total-input' : 'input-field'}
                style={{
                  width: 150,
                  textAlign: 'right',
                  padding: '5px 8px',
                  fontSize: '0.82rem',
                  fontWeight: item.isTotal ? 700 : 400,
                  background: item.isTotal ? undefined : '#ffffff',
                  color: item.isTotal ? '#475569' : undefined,
                  borderColor: item.isTotal ? '#cbd5e1' : '#cbd5e1',
                  cursor: item.isTotal ? 'not-allowed' : undefined,
                }}
                disabled={!canFinance || Boolean(item.isTotal)}
                readOnly={Boolean(item.isTotal)}
                value={r[item.key] ?? ''}
                onValueChange={v => {
                  updateField(currentIndex, item.key, v);
                  handleTriggerFieldSync(item.key, 'fap-preview-sec-financial', {
                    targetFinYear: currentIndex,
                  });
                }}
                onFocus={() =>
                  handleTriggerFieldSync(item.key, 'fap-preview-sec-financial', {
                    targetFinYear: currentIndex,
                  })
                }
              />
              <FieldRuleNote
                key={`rule-${currentIndex}`}
                code={fieldCodeOf(FORM_SECTION.FAP_FINANCIAL, item.key)}
                valueOf={rowValueOf(r)}
                value={r[item.key] ?? ''}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
