/** Form ↔ FAP preview sync: highlight a field, scroll to a section, toggle accordion sections, follow rows. */
import {TERMS_GROUPS, type TermsGroupKey} from '@/modules/crm/applications/components/workspace/customer/proposal/terms-config';
import {resolveFieldToCellId} from '@/modules/crm/fap/lib/field-cells';
import {SECTION_TO_CELL_IDS_MAP, SECTION_TO_SCROLL_TARGET_MAP} from '@/modules/crm/fap/lib/section-cells';
import {findDataField, findFormElement, isFieldCode, keyOfDataField} from '@/shared/lib/data-field';
import {bankFields, blank, financialFields, FORM_SECTION, fieldPartOfCode, projectFields, resolveFinancingMethodGroup} from '@liugong/shared';
import {useRef, useState} from 'react';

/** Every iframe that shows the FAP sheet (form tab, document desk, comparison). */
const PREVIEW_IFRAMES =
  '.fap-detail-preview-col iframe, #excel-fap-iframe, #excel-fap-iframe-system, .excel-fap-iframe, .fap-pane-body-system iframe, .fap-sheet-pane iframe, iframe.fap-excel-preview-iframe';

/** FAP field codes whose input the sheet map (fap/lib/field-cells.ts) knows under another name than the code's saved-data key. */
const SHEET_NAME_OF_CODE: Record<string, string> = {
  'FAP-FORM.FACILITY-PROPOSED.FINANCING-VALUE': 'financingValueProp',
  'FAP-FORM.UNIT-REALIZATION-PLAN.LG-HE': 'propAssetLgHe',
  'FAP-FORM.UNIT-REALIZATION-PLAN.LG-TRUCK': 'propAssetLgTruck',
  'FAP-FORM.UNIT-REALIZATION-PLAN.NLG-HE': 'propAssetNlgHe',
  'FAP-FORM.UNIT-REALIZATION-PLAN.NLG-TRUCK': 'propAssetNlgTruck',
  'FAP-FORM.PROPOSAL-NOTES.NOTES': 'proposalNotes',
};

/**
 * The sheet-map name of a FAP data-field: a field code becomes its saved-data key, except the codes above, the Terms & Conditions fields
 * (the input of the financing method's column: flRate, slbRate, ifRate…) and the document requirements (the document code, COMPANY-PROFILE);
 * a screen name stays as it is.
 */
export function fapSheetName(dataField: string, financingMethod?: string, fallbackTermsGroup?: TermsGroupKey): string {
  if (!isFieldCode(dataField)) return dataField;
  if (SHEET_NAME_OF_CODE[dataField]) return SHEET_NAME_OF_CODE[dataField];
  const section = dataField.split('.')[1];
  if (section === FORM_SECTION.FAP_DOCUMENTS) return fieldPartOfCode(dataField);
  if (section === FORM_SECTION.FAP_TERMS) {
    const group = resolveFinancingMethodGroup(financingMethod) || fallbackTermsGroup || 'termsFinancialLease';
    const input = TERMS_GROUPS.find(g => g.group === group)?.fields.find(f => f.code === dataField);
    if (input) return input.dataField;
  }
  return keyOfDataField(dataField);
}

const termsGroupOfSheetKey = (key: string): TermsGroupKey | null =>
  key.startsWith('fl')
    ? 'termsFinancialLease'
    : key.startsWith('slb')
      ? 'termsSaleAndLeaseBack'
      : key.startsWith('if')
        ? 'termsInstallmentFinancing'
        : null;

/** Accordion section of the FAP form for a field's section context ("banks-2", "proposal"…). */
const sectionForContext = (sectionContext?: string) =>
  sectionContext?.startsWith('projects')
    ? 'fap-preview-sec-projects'
    : sectionContext?.startsWith('banks')
      ? 'fap-preview-sec-banks'
      : sectionContext?.startsWith('financial')
        ? 'fap-preview-sec-financial'
        : sectionContext &&
            ['proposal', 'company', 'pic', 'business', 'purpose-assets', 'header'].includes(sectionContext)
          ? `fap-preview-sec-${sectionContext}`
          : undefined;

export function highlightFormElement(el: HTMLElement | null) {
  if (!el) return;
  el.classList.remove('fap-preview-sync-highlight');
  void el.offsetWidth;
  el.classList.add('fap-preview-sync-highlight');
  setTimeout(() => el.classList.remove('fap-preview-sync-highlight'), 2500);
}

export function useFapPreviewSync({
  customerCategory,
  customerDraft,
  draft,
  setDraft,
  tab,
  setTab,
  sideBySide,
  setSideBySide,
  setOpenSections,
  setActiveSyncSection,
  setActiveSyncField,
  setActiveFieldKey,
}: {
  customerCategory: string;
  customerDraft: any;
  draft: any;
  setDraft: React.Dispatch<any>;
  tab: number;
  setTab: React.Dispatch<React.SetStateAction<number>>;
  sideBySide: boolean;
  setSideBySide: React.Dispatch<React.SetStateAction<boolean>>;
  setOpenSections: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setActiveSyncSection: React.Dispatch<React.SetStateAction<string>>;
  setActiveSyncField: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveFieldKey: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  const [syncTick, setSyncTick] = useState<number>(() => Date.now());
  // Row of each repeating FAP block the form carousel and the sheet point at
  const [targetProjectRow, setTargetProjectRow] = useState<number>(0);
  const [targetBankRow, setTargetBankRow] = useState<number>(0);
  const [financialActiveIndex, setFinancialActiveIndex] = useState<number>(0);
  const previewTermsGroupRef = useRef<TermsGroupKey | null>(null);
  const financingMethod: string =
    draft?.financingProposal?.facilityProposed?.financingMethod || draft?.proposal?.financingMethod || '';
  if (resolveFinancingMethodGroup(financingMethod)) {
    previewTermsGroupRef.current = null;
  }
  const sheetName = (dataField: string) =>
    fapSheetName(dataField, financingMethod, previewTermsGroupRef.current || undefined);

  const forEachPreview = (fn: (doc: Document, win: Window) => void) => {
    document.querySelectorAll<HTMLIFrameElement>(PREVIEW_IFRAMES).forEach(iframe => {
      try {
        const doc = iframe.contentDocument || iframe.contentWindow?.document;
        const win = iframe.contentWindow;
        if (doc && win) fn(doc, win);
      } catch (_) {
        /* iframe not ready */
      }
    });
  };
  const scrollPreviewTo = (doc: Document, win: Window, el: HTMLElement, offset: number) => {
    const rect = el.getBoundingClientRect();
    const currentScrollY = win.scrollY || doc.documentElement.scrollTop || doc.body.scrollTop || 0;
    const targetY = Math.max(0, currentScrollY + rect.top - offset);
    win.scrollTo({top: targetY, behavior: 'smooth'});
    doc.documentElement.scrollTo({top: targetY, behavior: 'smooth'});
    doc.body.scrollTo({top: targetY, behavior: 'smooth'});
  };
  const clearHighlights = (doc: Document) =>
    doc.querySelectorAll('.fap-cell-highlight, .fap-section-highlight').forEach(el => {
      el.classList.remove('fap-cell-highlight', 'fap-section-highlight');
    });

  /** Sheet cell of a field (its code or its sheet-map name) in the current row, financing method and choices. */
  const cellOf = (fieldKey: string, sectionContext?: string, extraData?: any) =>
    resolveFieldToCellId(sheetName(fieldKey), sectionContext, {
      companyType: customerDraft?.companyType || draft?.customer?.companyType || draft?.companyType,
      customerCategory,
      industrySegment: draft?.industrySegment,
      businessRole: draft?.businessRole,
      financingMethod,
      targetProjectRow,
      targetBankRow,
      financialActiveIndex,
      ...extraData,
    });

  const handleTriggerFieldSync = (fieldCodeOrKey: string, sectionContext?: string, extraData?: any) => {
    if (!sideBySide) setSideBySide(true);
    const fieldKey = sheetName(fieldCodeOrKey);
    const cellId = cellOf(fieldKey, sectionContext, extraData);

    setActiveFieldKey(fieldKey);
    setActiveSyncField(cellId || fieldKey);
    setActiveSyncSection('');
    setSyncTick(Date.now());

    // Instant direct highlight & scroll on the live preview iframes
    forEachPreview((doc, win) => {
      clearHighlights(doc);
      const cel = cellId ? doc.getElementById(cellId) : null;
      if (cel) {
        cel.classList.add('fap-cell-highlight');
        scrollPreviewTo(doc, win, cel, 80);
        setTimeout(() => cel.classList.remove('fap-cell-highlight'), 3200);
      }
    });
  };

  const handleTriggerSync = (secId: string) => {
    if (!sideBySide) setSideBySide(true);
    setActiveSyncSection(secId);
    setActiveSyncField(null);
    setActiveFieldKey(null);
    setSyncTick(Date.now());

    forEachPreview((doc, win) => {
      clearHighlights(doc);
      const sectionCells = SECTION_TO_CELL_IDS_MAP[secId] || [];
      sectionCells.forEach(cid => doc.getElementById(cid)?.classList.add('fap-cell-highlight'));
      const targetCellId = SECTION_TO_SCROLL_TARGET_MAP[secId] || sectionCells[0];
      const targetEl = targetCellId ? doc.getElementById(targetCellId) : null;
      if (targetEl) scrollPreviewTo(doc, win, targetEl, 60);
      setTimeout(
        () => sectionCells.forEach(cid => doc.getElementById(cid)?.classList.remove('fap-cell-highlight')),
        3200,
      );
    });
  };

  const toggleSection = (secId: string) => {
    setOpenSections(prev => {
      const willOpen = !prev[secId];
      if (willOpen) handleTriggerSync(secId);
      return {...prev, [secId]: willOpen};
    });
  };

  /** Opens the form section of a field, scrolls to it and focuses the input. */
  const scrollToFormElement = (fieldKey: string, sectionContext?: string, secId?: string) => {
    if (!fieldKey && !secId) return;
    const targetSecId = secId || sectionForContext(sectionContext);
    if (targetSecId) setOpenSections(prev => ({...prev, [targetSecId]: true}));

    setTimeout(() => {
      let el: HTMLElement | null = null;
      const cleanSec = sectionContext?.replace('fap-preview-sec-', '');
      if (cleanSec && fieldKey)
        el =
          findDataField(document.querySelector(`[data-section="${cleanSec}"]`), fieldKey, sheetName) ||
          document.querySelector(`[data-section="${cleanSec}"] [name="${fieldKey}"]`) ||
          findDataField(document.querySelector(`[data-section="${sectionContext}"]`), fieldKey, sheetName);
      if (!el && fieldKey) el = findFormElement(fieldKey, 'fap-form-', sheetName);

      if (el) {
        el.scrollIntoView({behavior: 'smooth', block: 'center'});
        highlightFormElement(el);
        const input = ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(el.tagName)
          ? el
          : (el.querySelector('input, select, textarea, [role="combobox"]') as HTMLElement | null);
        input?.focus();
        if (fieldKey === 'proposalNotes' || fieldKey === 'referenceComments') {
          try {
            const ta = el.querySelector('textarea') as HTMLTextAreaElement | null;
            const tinymce = (window as any).tinymce;
            const editor = (ta?.id && tinymce?.get?.(ta.id)) || tinymce?.activeEditor;
            if (editor) {
              editor.focus();
            } else if (ta?.id) {
              setTimeout(() => {
                try {
                  (window as any).tinymce?.get?.(ta.id)?.focus();
                } catch (_) {
                  /* editor not ready */
                }
              }, 250);
            }
          } catch (_) {
            /* editor not ready */
          }
        }
      } else if (targetSecId) {
        const acc = document.getElementById(`acc-${targetSecId}`);
        if (acc) {
          acc.scrollIntoView({behavior: 'smooth', block: 'start'});
          highlightFormElement(acc);
        }
      }
    }, 120);
  };

  /** A cell clicked in the FAP sheet: open its section, turn repeaters to its row, focus the field. */
  const handlePreviewCellClick = (fKey: string, sId?: string, meta?: any) => {
    const clickedTermsGroup = termsGroupOfSheetKey(fKey);
    if (clickedTermsGroup) previewTermsGroupRef.current = clickedTermsGroup;
    if (tab !== 0) setTab(0);
    if (sId) setOpenSections(prev => ({...prev, [sId]: true}));
    const rowIndex = meta?.rowIndex;
    const ensureRows = (key: string, newRow: (missing: number) => any) => {
      const rows = draft[key] || [];
      if (rowIndex + 1 <= rows.length) return;
      const next = [...rows];
      while (next.length < rowIndex + 1) next.push(newRow(rowIndex + 1 - next.length));
      setDraft((prev: any) => ({...prev, [key]: next}));
    };
    if (rowIndex !== undefined) {
      if (meta?.repeater === 'projects') {
        ensureRows('projects', () => blank(projectFields));
        setTargetProjectRow(rowIndex);
      } else if (meta?.repeater === 'financial') {
        const year = new Date().getFullYear();
        ensureRows('financialStatements', missing => ({
          ...blank(financialFields),
          fiscalYear: year - missing,
        }));
        setFinancialActiveIndex(rowIndex);
      } else if (meta?.repeater === 'banks') {
        ensureRows('bankReferences', () => blank(bankFields));
        setTargetBankRow(rowIndex);
      }
    }
    handleTriggerFieldSync(
      fKey,
      meta?.sectionContext || sId,
      meta || rowIndex !== undefined ? {...(meta || {}), ...(rowIndex !== undefined ? {rowIndex} : {})} : undefined,
    );
    scrollToFormElement(fKey, meta?.sectionContext || sId, sId);
  };

  /** Focus or click inside the form column highlights the matching cell in the sheet. */
  const syncFromFormEvent = (target: HTMLElement | null, selector: string, clickCount = 1) => {
    if (
      !target ||
      target.closest('.tox, .tox-tinymce, iframe, .preana-rich-editor-wrapper, .crm-rich-editor-wrapper')
    )
      return;
    if (!target.matches(selector)) return;
    const formEl = (target.closest('[data-field]') as HTMLElement) || target;
    highlightFormElement(formEl);
    const fieldKey = sheetName(
      formEl.getAttribute('data-field') || (formEl as HTMLInputElement).name || (target as HTMLInputElement).name || '',
    );
    const secContext =
      (target.closest('[data-section]') as HTMLElement)?.getAttribute('data-section') || undefined;
    const radio = (
      target.matches('input[type="radio"]')
        ? target
        : target.closest('label')?.querySelector('input[type="radio"]')
    ) as HTMLInputElement | null;
    const extraData =
      radio && radio.name && radio.value
        ? {[radio.name]: clickCount >= 2 ? '' : radio.value}
        : undefined;
    // A field with no sheet cell leaves the sheet as it is: an input that syncs itself (a master checklist option) keeps its highlight.
    if (!fieldKey || !cellOf(fieldKey, secContext, extraData)) return;
    // Deferred until the click/focus is over: these handlers run in the capture phase, and updating state there
    // re-renders before the event reaches the input, which undoes a checkbox tick or a select change.
    setTimeout(() => handleTriggerFieldSync(fieldKey, secContext, extraData), 0);
  };
  const formColumnHandlers = {
    onFocusCapture: (e: React.FocusEvent<HTMLDivElement>) => {
      if (e.isTrusted)
        syncFromFormEvent(e.target as HTMLElement, 'input, textarea, select, button, [data-field], [name]');
    },
    onClickCapture: (e: React.MouseEvent<HTMLDivElement>) =>
      syncFromFormEvent(
        e.target as HTMLElement,
        'input, textarea, select, button, [data-field], [name], label, td',
        e.detail,
      ),
  };

  return {
    syncTick,
    setSyncTick,
    handleTriggerFieldSync,
    handleTriggerSync,
    toggleSection,
    scrollToFormElement,
    handlePreviewCellClick,
    formColumnHandlers,
    targetProjectRow,
    setTargetProjectRow,
    targetBankRow,
    setTargetBankRow,
    financialActiveIndex,
    setFinancialActiveIndex,
  };
}
