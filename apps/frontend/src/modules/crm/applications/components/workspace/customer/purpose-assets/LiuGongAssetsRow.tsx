/** Table row: LiuGong heavy equipment and trucks. */
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {onlyKeys} from '@/shared/ui/fields/field-rules';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {assetSummary} from '@/modules/crm/applications/lib/asset-summary';
import {FORM_SECTION} from '@liugong/shared';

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
        <RequiredStar field="assetSummaryHeLiuGong" section={FORM_SECTION.PURPOSE} />
        <input
          type="number"
          min="0"
          id="fap-form-assetSummaryHeLiuGong"
          data-field="assetSummaryHeLiuGong"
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
          onKeyDown={onlyKeys('digits')}
          onChange={e => {
            const d = e.target.value.replace(/\D/g, '');
            setDraft({
              ...draft,
              assetSummaryHeLiuGong: d === '' ? '' : parseInt(d, 10) || 0,
            });
          }}
          onClick={() => handleTriggerFieldSync('assetSummaryHeLiuGong', 'purpose-assets')}
          onFocus={() => handleTriggerFieldSync('assetSummaryHeLiuGong', 'purpose-assets')}
        />
      </td>
      <td style={{padding: '4px'}}>
        <RequiredStar field="assetSummaryTruckLiuGong" section={FORM_SECTION.PURPOSE} />
        <input
          type="number"
          min="0"
          id="fap-form-assetSummaryTruckLiuGong"
          data-field="assetSummaryTruckLiuGong"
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
          onKeyDown={onlyKeys('digits')}
          onChange={e => {
            const d = e.target.value.replace(/\D/g, '');
            setDraft({
              ...draft,
              assetSummaryTruckLiuGong: d === '' ? '' : parseInt(d, 10) || 0,
            });
          }}
          onClick={() => handleTriggerFieldSync('assetSummaryTruckLiuGong', 'purpose-assets')}
          onFocus={() => handleTriggerFieldSync('assetSummaryTruckLiuGong', 'purpose-assets')}
        />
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
