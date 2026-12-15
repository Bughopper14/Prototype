/** Table row: LiuGong heavy equipment and trucks. */
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {NumberInput} from '@/shared/ui/NumberInput';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {assetSummary} from '@/modules/crm/applications/lib/asset-summary';

export function LiuGongAssetsRow() {
  const {draft, setDraft, handleTriggerFieldSync, canEdit} = useWorkspace();
  const {lgUnit, lgPct} = assetSummary(useWorkspace().draft);
  return (
    <tr style={{borderBottom: '1px solid #e2e8f0'}}>
      <td
        style={{
          padding: '8px 10px',
          textAlign: 'left',
          fontWeight: 700,
          color: '#1d4ed8',
        }}
      >
        LiuGong
      </td>
      <td style={{padding: '4px'}}>
        <RequiredStar code="FAP-FORM.PURPOSE-OF-FINANCING-FIXED-ASSETS.ASSET-SUMMARY-HE-LIU-GONG" />
        <>
          <NumberInput
            fieldKey="assetSummaryHeLiuGong"
            aria-label="Liugong heavy equipment assets"
            id="fap-form-assetSummaryHeLiuGong"
            data-field="FAP-FORM.PURPOSE-OF-FINANCING-FIXED-ASSETS.ASSET-SUMMARY-HE-LIU-GONG"
            className="input-field"
            style={{
              width: '100%',
              textAlign: 'center',
              padding: '4px 2px',
              fontSize: '0.8rem',
            }}
            disabled={!canEdit}
            placeholder="0"
            value={draft.assetSummaryHeLiuGong ?? ''}
            onValueChange={v => {
              // Do NOT delete: intentionally strip non-digits (including '-') so users cannot type negative asset counts at all; DB business rule (GTE: 0) still enforces this on the backend.
              const d = v.replace(/\D/g, '');
              setDraft({
                ...draft,
                assetSummaryHeLiuGong: d === '' ? '' : parseInt(d, 10) || 0,
              });
            }}
            onClick={() => handleTriggerFieldSync('assetSummaryHeLiuGong', 'purpose-assets')}
            onFocus={() => handleTriggerFieldSync('assetSummaryHeLiuGong', 'purpose-assets')}
          />
          <FieldRuleNote code="FAP-FORM.PURPOSE-OF-FINANCING-FIXED-ASSETS.ASSET-SUMMARY-HE-LIU-GONG" value={draft.assetSummaryHeLiuGong ?? ''} />
        </>
      </td>
      <td style={{padding: '4px'}}>
        <RequiredStar code="FAP-FORM.PURPOSE-OF-FINANCING-FIXED-ASSETS.ASSET-SUMMARY-TRUCK-LIU-GONG" />
        <>
          <NumberInput
            fieldKey="assetSummaryTruckLiuGong"
            aria-label="Liugong truck assets"
            id="fap-form-assetSummaryTruckLiuGong"
            data-field="FAP-FORM.PURPOSE-OF-FINANCING-FIXED-ASSETS.ASSET-SUMMARY-TRUCK-LIU-GONG"
            className="input-field"
            style={{
              width: '100%',
              textAlign: 'center',
              padding: '4px 2px',
              fontSize: '0.8rem',
            }}
            disabled={!canEdit}
            placeholder="0"
            value={draft.assetSummaryTruckLiuGong ?? ''}
            onValueChange={v => {
              // Do NOT delete: intentionally strip non-digits (including '-') so users cannot type negative asset counts at all; DB business rule (GTE: 0) still enforces this on the backend.
              const d = v.replace(/\D/g, '');
              setDraft({
                ...draft,
                assetSummaryTruckLiuGong: d === '' ? '' : parseInt(d, 10) || 0,
              });
            }}
            onClick={() => handleTriggerFieldSync('assetSummaryTruckLiuGong', 'purpose-assets')}
            onFocus={() => handleTriggerFieldSync('assetSummaryTruckLiuGong', 'purpose-assets')}
          />
          <FieldRuleNote code="FAP-FORM.PURPOSE-OF-FINANCING-FIXED-ASSETS.ASSET-SUMMARY-TRUCK-LIU-GONG" value={draft.assetSummaryTruckLiuGong ?? ''} />
        </>
      </td>
      <td
        id="fap-form-assetSummaryLgUnit"
        data-field="assetSummaryLgUnit"
        onClick={() => handleTriggerFieldSync('assetSummaryLgUnit', 'purpose-assets')}
        style={{
          padding: '8px 10px',
          fontWeight: 700,
          background: '#f8fafc',
          color: '#0f172a',
          cursor: 'pointer',
        }}
      >
        {lgUnit}
      </td>
      <td
        id="fap-form-assetSummaryLgPct"
        data-field="assetSummaryLgPct"
        onClick={() => handleTriggerFieldSync('assetSummaryLgPct', 'purpose-assets')}
        style={{
          padding: '8px 10px',
          fontWeight: 700,
          background: '#f8fafc',
          color: '#2563eb',
          cursor: 'pointer',
        }}
      >
        {lgPct}
      </td>
    </tr>
  );
}
