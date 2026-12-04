/** Table row: totals and percentages. */
import {assetSummary} from '@/modules/crm/applications/lib/asset-summary';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';

export function AssetsTotalRow() {
  const {draft, handleTriggerFieldSync} = useWorkspace();
  const {totHe, totTruck, totUnit, totPct} = assetSummary(draft);
  return (
    <tr style={{background: '#f1f5f9', fontWeight: 700, borderTop: '1.5pt solid #cbd5e1'}}>
      <td style={{padding: '8px 10px', textAlign: 'left', color: '#0f172a'}}>Total</td>
      <td
        id="fap-form-assetSummaryTotHe"
        data-field="assetSummaryTotHe"
        onClick={() => handleTriggerFieldSync('assetSummaryTotHe', 'purpose-assets')}
        style={{padding: '8px 10px', color: '#0f172a', cursor: 'pointer'}}
      >
        {totHe}
      </td>
      <td
        id="fap-form-assetSummaryTotTruck"
        data-field="assetSummaryTotTruck"
        onClick={() => handleTriggerFieldSync('assetSummaryTotTruck', 'purpose-assets')}
        style={{padding: '8px 10px', color: '#0f172a', cursor: 'pointer'}}
      >
        {totTruck}
      </td>
      <td
        id="fap-form-assetSummaryTotUnit"
        data-field="assetSummaryTotUnit"
        onClick={() => handleTriggerFieldSync('assetSummaryTotUnit', 'purpose-assets')}
        style={{padding: '8px 10px', color: '#0f172a', cursor: 'pointer'}}
      >
        {totUnit}
      </td>
      <td
        id="fap-form-assetSummaryTotPct"
        data-field="assetSummaryTotPct"
        onClick={() => handleTriggerFieldSync('assetSummaryTotPct', 'purpose-assets')}
        style={{padding: '8px 10px', color: '#0f172a', cursor: 'pointer'}}
      >
        {totPct}
      </td>
    </tr>
  );
}
