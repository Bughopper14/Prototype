/** Sub-section 4 of the financing proposal: free-text notes (rich text). */
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {highlightFormElement} from '@/modules/crm/applications/hooks/useFapPreviewSync';
import {FapRichTextEditor} from '@/modules/crm/fap/components/FapRichTextEditor';
import {FileText} from 'lucide-react';
import {FORM_SECTION} from '@liugong/shared';

export function ProposalNotesCard() {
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
        cursor: 'pointer',
      }}
      data-field="proposalNotes"
      onClick={() => {
        handleTriggerFieldSync('proposalNotes', 'proposal');
        highlightFormElement(
          document.getElementById('fap-form-proposalNotes') ||
            document.querySelector('[data-field="proposalNotes"]'),
        );
      }}
    >
      <h5
        style={{
          fontSize: '13px',
          fontWeight: 700,
          color: '#0f172a',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: '4px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <FileText size={15} style={{color: '#0284c7'}} />
        Notes
        <RequiredStar field="proposalNotes" section={FORM_SECTION.PROPOSAL} />
      </h5>
      <p style={{fontSize: '12px', color: '#64748b', marginBottom: '12px'}}>
        Additional notes or specific terms for this financing application proposal
      </p>
      <div>
        <FapRichTextEditor
          id="fap-form-proposalNotes"
          dataField="proposalNotes"
          value={draft.financingProposal?.notes || ''}
          disabled={!canProposal}
          height={220}
          lineLimit={{
            maxLines: 9,
            previewCellId: 'fap-cell-prop-notes',
            previewWidthPx: 1076,
            previewFontSizePt: 24,
            previewLineHeight: 1.3,
            previewFontFamily: 'Calibri, sans-serif',
            previewFontWeight: 400,
            previewParagraphMarginBottomPx: 2,
          }}
          onFocus={() => handleTriggerFieldSync('proposalNotes', 'proposal')}
          onClick={() => handleTriggerFieldSync('proposalNotes', 'proposal')}
          onChange={content => {
            setDraft((prev: any) => ({
              ...prev,
              financingProposal: {
                ...(prev.financingProposal || {}),
                notes: content,
              },
            }));
          }}
        />
        <FieldRuleNote
          sectionCode={FORM_SECTION.PROPOSAL}
          fieldKey="proposalNotes"
          value={draft.financingProposal?.notes || ''}
        />
      </div>
    </div>
  );
}
