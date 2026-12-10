/** Sub-section 3 of the financing proposal: units to be realized by brand and equipment type. */
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {NumberInput} from '@/shared/ui/NumberInput';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {FileSpreadsheet} from 'lucide-react';
import {FORM_SECTION} from '@liugong/shared';

export function UnitRealizationPlanCard() {
  const {draft, setDraft, handleTriggerFieldSync, canProposal} = useWorkspace();
  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '8px',
        padding: '16px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '12px',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <div>
          <h5
            style={{
              fontSize: '13px',
              fontWeight: 700,
              color: '#0f172a',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              marginBottom: '2px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <FileSpreadsheet size={15} style={{color: '#0284c7'}} />
            Rencana Realisasi Unit / Unit Realization Plan
          </h5>
          <p style={{fontSize: '12px', color: '#64748b'}}>
            Summary of units to be realized by brand and equipment type
          </p>
        </div>
      </div>

      {(() => {
        const rPlan = draft.financingProposal?.realizationPlan || {};
        const lgHe = Number(rPlan.lgHe) || 0;
        const lgTruck = Number(rPlan.lgTruck) || 0;
        const lgUnit = lgHe + lgTruck;
        const nlgHe = Number(rPlan.nlgHe) || 0;
        const nlgTruck = Number(rPlan.nlgTruck) || 0;
        const nlgUnit = nlgHe + nlgTruck;
        const totHe = lgHe + nlgHe;
        const totTruck = lgTruck + nlgTruck;
        const totUnit = lgUnit + nlgUnit;

        const updatePlan = (patch: Record<string, number | string>) => {
          setDraft((prev: any) => ({
            ...prev,
            financingProposal: {
              ...(prev.financingProposal || {}),
              realizationPlan: {
                ...(prev.financingProposal?.realizationPlan || {}),
                ...patch,
              },
            },
          }));
        };

        const parseQty = (raw: string) => {
          const d = raw.replace(/\D/g, '');
          return d === '' ? '' : parseInt(d, 10) || 0;
        };

        return (
          <div style={{overflowX: 'auto'}}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                textAlign: 'center',
                fontSize: '0.82rem',
              }}
            >
              <thead>
                <tr style={{background: '#f1f5f9', borderBottom: '1.5pt solid #cbd5e1'}}>
                  <th
                    style={{
                      padding: '8px 10px',
                      textAlign: 'left',
                      fontWeight: 700,
                      color: '#334155',
                    }}
                  >
                    Brand
                  </th>
                  <th style={{padding: '8px 10px', fontWeight: 700, color: '#334155', width: 110}}>HE</th>
                  <th style={{padding: '8px 10px', fontWeight: 700, color: '#334155', width: 110}}>Truck</th>
                  <th
                    style={{
                      padding: '8px 10px',
                      fontWeight: 700,
                      color: '#334155',
                      width: 110,
                      background: '#e2e8f0',
                    }}
                  >
                    Unit
                  </th>
                </tr>
              </thead>
              <tbody>
                {/* Liugong */}
                <tr style={{borderBottom: '1px solid #e2e8f0'}}>
                  <td
                    style={{
                      padding: '8px 10px',
                      textAlign: 'left',
                      fontWeight: 700,
                      color: '#1d4ed8',
                    }}
                  >
                    Liugong
                  </td>
                  <td style={{padding: '4px'}} data-field="propAssetLgHe">
                    <RequiredStar field="propAssetLgHe" section={FORM_SECTION.PROPOSAL} />
                    <>
                      <NumberInput
                        fieldKey="lgHe"
                        id="fap-form-propAssetLgHe"
                        data-field="propAssetLgHe"
                        className="input-field"
                        style={{
                          width: '100%',
                          textAlign: 'center',
                          padding: '5px 2px',
                          fontSize: '0.85rem',
                        }}
                        disabled={!canProposal}
                        placeholder="0"
                        value={rPlan.lgHe ?? ''}
                        onFocus={() => handleTriggerFieldSync('propAssetLgHe', 'proposal')}
                        onValueChange={v => updatePlan({lgHe: parseQty(v)})}
                      />
                      <FieldRuleNote
                        sectionCode={FORM_SECTION.PROPOSAL}
                        fieldKey="propAssetLgHe"
                        value={rPlan.lgHe ?? ''}
                      />
                    </>
                  </td>
                  <td style={{padding: '4px'}} data-field="propAssetLgTruck">
                    <RequiredStar field="propAssetLgTruck" section={FORM_SECTION.PROPOSAL} />
                    <>
                      <NumberInput
                        fieldKey="lgTruck"
                        id="fap-form-propAssetLgTruck"
                        data-field="propAssetLgTruck"
                        className="input-field"
                        style={{
                          width: '100%',
                          textAlign: 'center',
                          padding: '5px 2px',
                          fontSize: '0.85rem',
                        }}
                        disabled={!canProposal}
                        placeholder="0"
                        value={rPlan.lgTruck ?? ''}
                        onFocus={() => handleTriggerFieldSync('propAssetLgTruck', 'proposal')}
                        onValueChange={v => updatePlan({lgTruck: parseQty(v)})}
                      />
                      <FieldRuleNote
                        sectionCode={FORM_SECTION.PROPOSAL}
                        fieldKey="propAssetLgTruck"
                        value={rPlan.lgTruck ?? ''}
                      />
                    </>
                  </td>
                  <td
                    id="fap-form-propAssetLgUnit"
                    data-field="propAssetLgUnit"
                    onClick={() => handleTriggerFieldSync('propAssetLgUnit', 'proposal')}
                    style={{
                      padding: '8px 10px',
                      fontWeight: 700,
                      background: '#f8fafc',
                      color: '#0f172a',
                      cursor: 'pointer',
                    }}
                    title="Click to highlight in FAP preview"
                  >
                    {lgUnit}
                  </td>
                </tr>

                {/* Non Liugong */}
                <tr style={{borderBottom: '1px solid #e2e8f0'}}>
                  <td
                    style={{
                      padding: '8px 10px',
                      textAlign: 'left',
                      fontWeight: 700,
                      color: '#475569',
                    }}
                  >
                    Non Liugong
                  </td>
                  <td style={{padding: '4px'}} data-field="propAssetNlgHe">
                    <RequiredStar field="propAssetNlgHe" section={FORM_SECTION.PROPOSAL} />
                    <>
                      <NumberInput
                        fieldKey="nlgHe"
                        id="fap-form-propAssetNlgHe"
                        data-field="propAssetNlgHe"
                        className="input-field"
                        style={{
                          width: '100%',
                          textAlign: 'center',
                          padding: '5px 2px',
                          fontSize: '0.85rem',
                        }}
                        disabled={!canProposal}
                        placeholder="0"
                        value={rPlan.nlgHe ?? ''}
                        onFocus={() => handleTriggerFieldSync('propAssetNlgHe', 'proposal')}
                        onValueChange={v => updatePlan({nlgHe: parseQty(v)})}
                      />
                      <FieldRuleNote
                        sectionCode={FORM_SECTION.PROPOSAL}
                        fieldKey="propAssetNlgHe"
                        value={rPlan.nlgHe ?? ''}
                      />
                    </>
                  </td>
                  <td style={{padding: '4px'}} data-field="propAssetNlgTruck">
                    <RequiredStar field="propAssetNlgTruck" section={FORM_SECTION.PROPOSAL} />
                    <>
                      <NumberInput
                        fieldKey="nlgTruck"
                        id="fap-form-propAssetNlgTruck"
                        data-field="propAssetNlgTruck"
                        className="input-field"
                        style={{
                          width: '100%',
                          textAlign: 'center',
                          padding: '5px 2px',
                          fontSize: '0.85rem',
                        }}
                        disabled={!canProposal}
                        placeholder="0"
                        value={rPlan.nlgTruck ?? ''}
                        onFocus={() => handleTriggerFieldSync('propAssetNlgTruck', 'proposal')}
                        onValueChange={v => updatePlan({nlgTruck: parseQty(v)})}
                      />
                      <FieldRuleNote
                        sectionCode={FORM_SECTION.PROPOSAL}
                        fieldKey="propAssetNlgTruck"
                        value={rPlan.nlgTruck ?? ''}
                      />
                    </>
                  </td>
                  <td
                    id="fap-form-propAssetNlgUnit"
                    data-field="propAssetNlgUnit"
                    onClick={() => handleTriggerFieldSync('propAssetNlgUnit', 'proposal')}
                    style={{
                      padding: '8px 10px',
                      fontWeight: 700,
                      background: '#f8fafc',
                      color: '#0f172a',
                      cursor: 'pointer',
                    }}
                    title="Click to highlight in FAP preview"
                  >
                    {nlgUnit}
                  </td>
                </tr>

                {/* Total Row */}
                <tr style={{background: '#f1f5f9', fontWeight: 700, borderTop: '1.5pt solid #cbd5e1'}}>
                  <td style={{padding: '8px 10px', textAlign: 'left', color: '#0f172a'}}>Total</td>
                  <td style={{padding: '8px 10px', color: '#0f172a'}}>{totHe}</td>
                  <td style={{padding: '8px 10px', color: '#0f172a'}}>{totTruck}</td>
                  <td
                    id="fap-form-propAssetTotUnit"
                    data-field="propAssetTotUnit"
                    onClick={() => handleTriggerFieldSync('propAssetTotUnit', 'proposal')}
                    style={{
                      padding: '8px 10px',
                      color: '#0f172a',
                      background: '#e2e8f0',
                      cursor: 'pointer',
                    }}
                    title="Click to highlight in FAP preview"
                  >
                    {totUnit}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        );
      })()}
    </div>
  );
}
