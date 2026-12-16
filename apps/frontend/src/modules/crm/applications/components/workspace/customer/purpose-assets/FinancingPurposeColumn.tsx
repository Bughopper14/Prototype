/** Financing purpose choices of FAP section 05, grouped per facility purpose; all from Master Data. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {usePurposeSelection} from '@/modules/crm/applications/hooks/usePurposeSelection';
import {useMasterData} from '@/shared/master-data';
import {RequiredStar} from '@/shared/ui/RequiredStar';

export function FinancingPurposeColumn() {
  const {canEdit, handleTriggerFieldSync} = useWorkspace();
  const {purposeList, togglePurpose} = usePurposeSelection();
  const master = useMasterData();
  // crm_master_financing_purpose_options, grouped under their facility purpose (crm_master_facility_purposes)
  const visibleOptions = (master.financingPurposeOption || []).filter(o => o.visible !== false);
  const groups = (master.facilityPurpose || [])
    .map(purpose => ({
      purpose,
      options: visibleOptions.filter(
        o => o.parentValue === purpose.value && ((purpose.active && o.active) || purposeList.includes(o.value)),
      ),
    }))
    .filter(g => g.options.length > 0 && (g.purpose.active || g.options.some(o => purposeList.includes(o.value))));
  return (
    <div
      style={{
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: '8px',
        padding: '14px 16px',
      }}
    >
      <div
        style={{
          fontSize: '0.85rem',
          fontWeight: 700,
          color: '#0f172a',
          marginBottom: 10,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <span style={{color: '#2563eb'}}>●</span> Tujuan Pembiayaan / Financing Purpose
        <RequiredStar code="FAP-FORM.PURPOSE-OF-FINANCING-FIXED-ASSETS.FINANCING-PURPOSE-DETAIL" />
      </div>

      {groups.map(({purpose, options: groupOptions}) => (
        <div key={purpose.value} style={{marginBottom: 12}}>
          <div
            style={{
              fontSize: '0.78rem',
              fontWeight: 700,
              color: '#1e40af',
              marginBottom: 6,
              borderBottom: '1px solid #e2e8f0',
              paddingBottom: 4,
            }}
          >
            {groupOptions[0].groupLabel || purpose.name} (✓) :
          </div>
          <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
            {groupOptions.map(item => {
              const checked = purposeList.includes(item.value);
              return (
                <label
                  key={item.value}
                  data-field="FAP-FORM.PURPOSE-OF-FINANCING-FIXED-ASSETS.FINANCING-PURPOSE-DETAIL"
                  style={{
                    display: 'flex',
                    flexDirection: 'row',
                    flexWrap: 'nowrap',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: '0.78rem',
                    color: checked ? '#0f172a' : '#475569',
                    fontWeight: checked ? 600 : 400,
                    background: checked ? '#eff6ff' : '#ffffff',
                    border: `1px solid ${checked ? '#93c5fd' : '#e2e8f0'}`,
                    padding: '6px 10px',
                    borderRadius: 6,
                    cursor: canEdit ? 'pointer' : 'default',
                    transition: 'all 0.15s ease',
                  }}
                  onClick={() => item.paramKey && handleTriggerFieldSync(item.paramKey, 'purpose')}
                >
                  <input name={`financingPurpose-${item.value}`}
                    type="checkbox"
                    checked={checked}
                    disabled={!canEdit}
                    onChange={() => togglePurpose(item.value)}
                    style={{cursor: canEdit ? 'pointer' : 'default', accentColor: '#2563eb', flexShrink: 0, margin: 0}}
                  />
                  <span style={{lineHeight: 1.35, flex: 1, minWidth: 0}}>
                    {item.name}
                    {(!item.active || !purpose.active) && ' (Inactive)'}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
