/** Table row: non-LiuGong heavy equipment and trucks. */
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {NumberInput} from '@/shared/ui/NumberInput';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {assetSummary} from '@/modules/crm/applications/lib/asset-summary';
import {FORM_SECTION} from '@liugong/shared';

export function NonLiuGongAssetsRow() {
  const {draft, setDraft, handleTriggerFieldSync, canEdit} = useWorkspace();
  const {nlgUnit, nlgPct} = assetSummary(useWorkspace().draft);
  return (
    <tr style={{borderBottom: '1px solid #e2e8f0'}}>
      <td
        style={{
          padding: '8px 10px',
          textAlign: 'left',
          fontWeight: 700,
          color: '#475569',
        }}
      >
        Non LiuGong
      </td>
      <td style={{padding: '4px'}}>
        <RequiredStar field="assetSummaryHeNonLiuGong" section={FORM_SECTION.PURPOSE} />
        <>
          <NumberInput
            fieldKey="assetSummaryHeNonLiuGong"
            id="fap-form-assetSummaryHeNonLiuGong"
            data-field="assetSummaryHeNonLiuGong"
            className="input-field"
            style={{
              width: '100%',
              textAlign: 'center',
              padding: '4px 2px',
              fontSize: '0.8rem',
            }}
            disabled={!canEdit}
            placeholder="0"
            value={draft.assetSummaryHeNonLiuGong ?? ''}
            onValueChange={v => {
              const d = v.replace(/\D/g, '');
              setDraft({
                ...draft,
                assetSummaryHeNonLiuGong: d === '' ? '' : parseInt(d, 10) || 0,
              });
            }}
            onClick={() => handleTriggerFieldSync('assetSummaryHeNonLiuGong', 'purpose-assets')}
            onFocus={() => handleTriggerFieldSync('assetSummaryHeNonLiuGong', 'purpose-assets')}
          />
          <FieldRuleNote
            sectionCode={FORM_SECTION.PURPOSE}
            fieldKey="assetSummaryHeNonLiuGong"
            value={draft.assetSummaryHeNonLiuGong ?? ''}
          />
        </>
      </td>
      <td style={{padding: '4px'}}>
        <RequiredStar field="assetSummaryTruckNonLiuGong" section={FORM_SECTION.PURPOSE} />
        <>
          <NumberInput
            fieldKey="assetSummaryTruckNonLiuGong"
            id="fap-form-assetSummaryTruckNonLiuGong"
            data-field="assetSummaryTruckNonLiuGong"
            className="input-field"
            style={{
              width: '100%',
              textAlign: 'center',
              padding: '4px 2px',
              fontSize: '0.8rem',
            }}
            disabled={!canEdit}
            placeholder="0"
            value={draft.assetSummaryTruckNonLiuGong ?? ''}
            onValueChange={v => {
              const d = v.replace(/\D/g, '');
              setDraft({
                ...draft,
                assetSummaryTruckNonLiuGong: d === '' ? '' : parseInt(d, 10) || 0,
              });
            }}
            onClick={() => handleTriggerFieldSync('assetSummaryTruckNonLiuGong', 'purpose-assets')}
            onFocus={() => handleTriggerFieldSync('assetSummaryTruckNonLiuGong', 'purpose-assets')}
          />
          <FieldRuleNote
            sectionCode={FORM_SECTION.PURPOSE}
            fieldKey="assetSummaryTruckNonLiuGong"
            value={draft.assetSummaryTruckNonLiuGong ?? ''}
          />
        </>
      </td>
      <td
        id="fap-form-assetSummaryNlgUnit"
        data-field="assetSummaryNlgUnit"
        onClick={() => handleTriggerFieldSync('assetSummaryNlgUnit', 'purpose-assets')}
        style={{
          padding: '8px 10px',
          fontWeight: 700,
          background: '#f8fafc',
          color: '#0f172a',
          cursor: 'pointer',
        }}
      >
        {nlgUnit}
      </td>
      <td
        id="fap-form-assetSummaryNlgPct"
        data-field="assetSummaryNlgPct"
        onClick={() => handleTriggerFieldSync('assetSummaryNlgPct', 'purpose-assets')}
        style={{
          padding: '8px 10px',
          fontWeight: 700,
          background: '#f8fafc',
          color: '#64748b',
          cursor: 'pointer',
        }}
      >
        {nlgPct}
      </td>
    </tr>
  );
}
