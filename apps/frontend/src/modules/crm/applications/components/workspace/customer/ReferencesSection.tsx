/** Customer section 07: bank and leasing references, total monthly installment and comments. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {FapRichTextEditor} from '@/modules/crm/fap/components/FapRichTextEditor';
import {Repeater} from '@/shared/ui/Repeater';
import {money} from '@/shared/lib/format';
import {bankFields, bankYearStartedError, FORM_SECTION} from '@liugong/shared';
import {Eye} from 'lucide-react';
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {AccordionSection} from '@/shared/ui/AccordionSection';
import {fapSectionStep, fapSectionTitle} from '@/modules/crm/fap/lib/fap-section-names';

export function ReferencesSection() {
  const {
    a,
    draft,
    customerDraft,
    setDraft,
    openSections,
    setOpenSections,
    handleTriggerFieldSync,
    handleTriggerSync,
    toggleSection,
    canEdit,
    activeFieldKey,
    targetBankRow,
    setTargetBankRow,
  } = useWorkspace();
  return (
    <AccordionSection
      id="acc-fap-preview-sec-banks"
      dataSection="banks"
      open={!!openSections['fap-preview-sec-banks']}
      onToggle={() => toggleSection('fap-preview-sec-banks')}
      step={fapSectionStep('fap-preview-sec-banks')}
      title={fapSectionTitle('fap-preview-sec-banks')}
      subtitle="Existing company credit facilities, bank references, and loans"
      badge={{text: <>{draft.bankReferences?.length || 0} References</>, success: !!((draft.bankReferences?.length || 0) > 0)}}
      actions={
        <button
          type="button"
          className="fap-acc-sync-btn"
          title="Sync preview document to this section"
          onClick={e => {
            e.stopPropagation();
            handleTriggerSync('fap-preview-sec-banks');
            setOpenSections(s => ({...s, ['fap-preview-sec-banks']: true}));
          }}
        >
          <Eye size={12} /> Sync View
        </button>
      }
    >
      <Repeater
        title="References"
        description="Existing company credit facilities, bank references, and loan obligations."
        fields={bankFields.filter(f => f.key !== 'comments')}
        rows={draft.bankReferences || []}
        disabled={!canEdit}
        carousel
        section="banks"
        ruleSection={FORM_SECTION.FAP_BANKS}
        targetRowIndex={targetBankRow}
        onRowChange={setTargetBankRow}
        onFieldFocus={(k, s) => handleTriggerFieldSync(k, s || `banks-${targetBankRow || 0}`)}
        activeFieldKey={activeFieldKey}
        rowErrors={(r): Record<string, string> => {
          const nibDate =
            customerDraft?.nibDate || draft.customer?.nibDate || draft.nibDate || a?.customer?.nibDate;
          const err = bankYearStartedError(r?.yearStarted, nibDate);
          return err ? {yearStarted: err} : {};
        }}
        onChange={bankReferences => setDraft({...draft, bankReferences})}
      />

      {/* Total Monthly Installment */}
      {(() => {
        const totalMonthlyInstallment = (draft.bankReferences || []).reduce(
          (sum: number, r: any) => sum + (Number(r.monthlyInstallment) || 0),
          0,
        );
        return (
          <div
            style={{
              marginTop: 14,
              padding: '12px 16px',
              background: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              cursor: 'pointer',
            }}
            onClick={() => handleTriggerFieldSync('totalMonthlyInstallment', 'banks')}
            title="Click to highlight Total Monthly Installment on FAP form"
          >
            <span style={{fontWeight: 700, color: '#334155', fontSize: '13px'}}>
              TOTAL MONTHLY INSTALLMENT
            </span>
            <span style={{fontWeight: 700, color: '#1e293b', fontSize: '15px'}}>
              {money(totalMonthlyInstallment)}
            </span>
          </div>
        );
      })()}

      {/* Comments Field */}
      <div style={{marginTop: 14}} data-field="FAP-FORM.BANK-FACILITIES-REFERENCES.REFERENCE-COMMENTS">
        <label
          style={{
            display: 'block',
            fontSize: '12px',
            fontWeight: 700,
            color: '#475569',
            marginBottom: 6,
          }}
        >
          Comments
          <RequiredStar code="FAP-FORM.BANK-FACILITIES-REFERENCES.REFERENCE-COMMENTS" />
        </label>
        <FapRichTextEditor
          id="fap-form-referenceComments"
          dataField="FAP-FORM.BANK-FACILITIES-REFERENCES.REFERENCE-COMMENTS"
          value={draft.referenceComments || ''}
          disabled={!canEdit}
          height={200}
          lineLimit={{
            maxLines: 2,
            previewCellId: 'fap-cell-ref-comments',
            previewWidthPx: 1380,
            previewFontSizePt: 24,
            previewLineHeight: 1.25,
            previewFontFamily: 'Calibri, sans-serif',
            previewFontWeight: 400,
            previewParagraphMarginBottomPx: 1,
          }}
          onFocus={() => handleTriggerFieldSync('referenceComments', 'banks')}
          onClick={() => handleTriggerFieldSync('referenceComments', 'banks')}
          onChange={val => {
            setDraft((prev: any) => ({...prev, referenceComments: val}));
          }}
        />
        <FieldRuleNote code="FAP-FORM.BANK-FACILITIES-REFERENCES.REFERENCE-COMMENTS" value={draft.referenceComments || ''} />
      </div>
    </AccordionSection>
  );
}
