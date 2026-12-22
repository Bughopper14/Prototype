/** Sub-section 1 of the financing proposal: the facility proposed (method, value, currency choice). */
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {ClearableSelect} from '@/shared/ui/ClearableSelect';
import {NumberInput} from '@/shared/ui/NumberInput';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {useMasterData} from '@/shared/master-data';
import {resolveFinancingMethodGroup} from '@liugong/shared';
import {FileText} from 'lucide-react';

export function FacilityProposedCard() {
  const {draft, setDraft, handleTriggerFieldSync, canProposal} = useWorkspace();
  const master = useMasterData();
  return (
    <div
      style={{
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: '8px',
        padding: '16px',
      }}
    >
      <h5
        style={{
          fontSize: '13px',
          fontWeight: 700,
          color: '#0f172a',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: '14px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <FileText size={15} style={{color: '#0284c7'}} />
        Facility Proposed
      </h5>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
          gap: '14px',
        }}
      >
        <div
          className="field-group"
          data-field="FAP-FORM.FACILITY-PROPOSED.FINANCING-METHOD"
          style={{display: 'flex', flexDirection: 'column'}}
        >
          <label className="field-label">
            Cara Pembiayaan / Financing Method
            <RequiredStar code="FAP-FORM.FACILITY-PROPOSED.FINANCING-METHOD" />
          </label>
          <ClearableSelect
            id="fap-form-financingMethod"
            dataField="FAP-FORM.FACILITY-PROPOSED.FINANCING-METHOD"
            className="field-input"
            style={{width: '100%', maxWidth: '280px', boxSizing: 'border-box'}}
            value={draft.financingProposal?.facilityProposed?.financingMethod || ''}
            disabled={!canProposal}
            options={(master.financingMethod || [])
              .filter(x => x.active || x.value === draft.financingProposal?.facilityProposed?.financingMethod)
              .map(x => ({
                value: x.value,
                label: `${x.name || x.value}${!x.active ? ' (Inactive)' : ''}`,
              }))}
            onFocus={() => handleTriggerFieldSync('financingMethod', 'proposal')}
            onChange={val => {
              const group = resolveFinancingMethodGroup(val);
              setDraft((prev: any) => {
                const unassigned = prev.financingProposal?.termsUnassigned;
                const nextProposal: any = {
                  ...(prev.financingProposal || {}),
                  facilityProposed: {
                    ...(prev.financingProposal?.facilityProposed || {}),
                    financingMethod: val,
                  },
                };
                if (!val) {
                  delete nextProposal.termsFinancialLease;
                  delete nextProposal.termsSaleAndLeaseBack;
                  delete nextProposal.termsInstallmentFinancing;
                  delete nextProposal.termsUnassigned;
                  return {
                    ...prev,
                    proposal: {
                      ...(prev.proposal || {}),
                      financingMethod: val,
                      facilityPurpose: '',
                      purposeDetail: '',
                      downPaymentValue: '',
                      securityDeposit: '',
                      interestRate: '',
                      tenorMonths: '',
                      paymentMethod: '',
                    },
                    financingProposal: nextProposal,
                  };
                }
                if (group && unassigned && Object.keys(unassigned).length > 0) {
                  const currentGroup = prev.financingProposal?.[group] || {};
                  nextProposal[group] = {
                    ...unassigned,
                    ...currentGroup,
                  };
                }
                return {
                  ...prev,
                  proposal: {
                    ...(prev.proposal || {}),
                    financingMethod: val,
                  },
                  financingProposal: nextProposal,
                };
              });
            }}
          />
          <FieldRuleNote code="FAP-FORM.FACILITY-PROPOSED.FINANCING-METHOD" value={draft.financingProposal?.facilityProposed?.financingMethod || ''}
          />
        </div>

        <div className="field-group">
          <label className="field-label">
            Nilai Pembiayaan / Financing Value
            <RequiredStar code="FAP-FORM.FACILITY-PROPOSED.FINANCING-VALUE" />
          </label>
          <div style={{display: 'flex', gap: '8px', alignItems: 'center'}}>
            <div
              style={{
                display: 'inline-flex',
                flexShrink: 0,
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                overflow: 'hidden',
                background: '#fff',
              }}
            >
              {(() => {
                const currentChoice = draft.financingProposal?.facilityProposed?.currencyChoice;
                return (master.currency || [])
                  .filter(x => x.active || x.value === currentChoice)
                  .map(x => {
                    const c = x.value;
                    const isSel = currentChoice === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        data-field="FAP-FORM.FACILITY-PROPOSED.CURRENCY-CHOICE"
                        title={!x.active ? `${c} (Inactive)` : undefined}
                        disabled={!canProposal}
                        onClick={() => {
                          const nextVal = isSel ? '' : c;
                          setDraft((prev: any) => {
                            const fp = prev.financingProposal || {};
                            return {
                              ...prev,
                              proposal: {
                                ...(prev.proposal || {}),
                                currency: nextVal,
                              },
                              financingProposal: {
                                ...fp,
                                facilityProposed: {
                                  ...(fp.facilityProposed || {}),
                                  currencyChoice: nextVal,
                                },
                                termsFinancialLease: {
                                  ...(fp.termsFinancialLease || {}),
                                  currency: nextVal,
                                },
                                termsSaleAndLeaseBack: {
                                  ...(fp.termsSaleAndLeaseBack || {}),
                                  currency: nextVal,
                                },
                                termsInstallmentFinancing: {
                                  ...(fp.termsInstallmentFinancing || {}),
                                  currency: nextVal,
                                },
                                termsUnassigned: {
                                  ...(fp.termsUnassigned || {}),
                                  currency: nextVal,
                                },
                              },
                            };
                          });
                          handleTriggerFieldSync('currencyChoice', 'proposal');
                        }}
                        style={{
                          padding: '6px 12px',
                          fontSize: '12px',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                          border: 'none',
                          background: isSel ? '#002c5f' : '#ffffff',
                          color: isSel ? '#ffffff' : '#64748b',
                          transition: 'all 0.15s',
                        }}
                      >
                        {c}
                        {!x.active && isSel ? ' (Inactive)' : ''}
                      </button>
                    );
                  });
              })()}
            </div>
            <RequiredStar code="FAP-FORM.FACILITY-PROPOSED.CURRENCY-CHOICE" />
            <div
              data-field="FAP-FORM.FACILITY-PROPOSED.FINANCING-VALUE"
              style={{flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column'}}
            >
              <NumberInput
                fieldKey="financingValue"
                aria-label="Financing value"
                id="fap-form-financingValueProp"
                className="field-input"
                style={{flex: 1}}
                value={draft.financingProposal?.facilityProposed?.financingValue || ''}
                disabled={!canProposal}
                onFocus={() => handleTriggerFieldSync('financingValueProp', 'proposal')}
                onValueChange={val =>
                  setDraft((prev: any) => ({
                    ...prev,
                    financingProposal: {
                      ...(prev.financingProposal || {}),
                      facilityProposed: {
                        ...(prev.financingProposal?.facilityProposed || {}),
                        financingValue: val,
                      },
                    },
                  }))
                }
              />
              <FieldRuleNote code="FAP-FORM.FACILITY-PROPOSED.FINANCING-VALUE" value={draft.financingProposal?.facilityProposed?.financingValue || ''}
              />
            </div>
          </div>
          <FieldRuleNote code="FAP-FORM.FACILITY-PROPOSED.CURRENCY-CHOICE" value={draft.financingProposal?.facilityProposed?.currencyChoice || ''}
          />
        </div>

        <div
          className="field-group"
          data-field="FAP-FORM.FACILITY-PROPOSED.APPLICATION-SOURCE"
          style={{display: 'flex', flexDirection: 'column'}}
        >
          <label className="field-label">
            Application Source
            <RequiredStar code="FAP-FORM.FACILITY-PROPOSED.APPLICATION-SOURCE" />
          </label>
          <ClearableSelect
            id="fap-form-applicationSource"
            dataField="FAP-FORM.FACILITY-PROPOSED.APPLICATION-SOURCE"
            className="field-input"
            style={{width: '100%', maxWidth: '280px', boxSizing: 'border-box'}}
            value={
              draft.financingProposal?.facilityProposed?.applicationSource ||
              draft.proposal?.applicationSource ||
              ''
            }
            disabled={!canProposal}
            options={(master.applicationSource && master.applicationSource.length > 0
              ? master.applicationSource.filter(
                  x =>
                    x.active ||
                    x.value ===
                      (draft.financingProposal?.facilityProposed?.applicationSource ||
                        draft.proposal?.applicationSource),
                )
              : [
                  {value: 'DIRECT', name: 'Direct', active: true},
                  {value: 'DEALER', name: 'Dealer', active: true},
                  {value: 'REFERRAL', name: 'Referral', active: true},
                  {value: 'INTERNAL', name: 'Internal', active: true},
                ]
            ).map(x => ({
              value: x.value,
              label: `${x.name || x.value}${x.active === false ? ' (Inactive)' : ''}`,
            }))}
            onFocus={() => handleTriggerFieldSync('applicationSource', 'proposal')}
            onChange={val => {
              setDraft((prev: any) => ({
                ...prev,
                proposal: {
                  ...(prev.proposal || {}),
                  applicationSource: val,
                },
                financingProposal: {
                  ...(prev.financingProposal || {}),
                  facilityProposed: {
                    ...(prev.financingProposal?.facilityProposed || {}),
                    applicationSource: val,
                  },
                },
              }));
            }}
          />
          <FieldRuleNote code="FAP-FORM.FACILITY-PROPOSED.APPLICATION-SOURCE" value={
              draft.financingProposal?.facilityProposed?.applicationSource ||
              draft.proposal?.applicationSource ||
              ''
            }
          />
        </div>
      </div>
    </div>
  );
}
