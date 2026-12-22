/** Prints the document through a hidden frame. The print saves the form first; the server then fixes the signature dates that were not chosen and logs the print. */
import {useEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {ACTIVITY_EVENT} from '@/modules/crm/activity/lib/activity-store';
import {api} from '@/shared/lib/api';
import {hasAnyAuthority} from '@/shared/lib/auth';
import {getPrintDateIso, getPrintFooterDate, isCustomPrintDate} from '@/shared/lib/print-date';
import {getSessionUserName, useSession} from '@/shared/lib/session';
import {withStoredDates} from '@/modules/crm/preanalysis/lib/defaults';
import type {PreAnalysisFormProps} from '@/modules/crm/preanalysis/lib/types';
import type {PreAnalysisDataState} from '@/modules/crm/preanalysis/hooks/usePreAnalysisData';
import type {usePreAnalysisPersistence} from '@/modules/crm/preanalysis/hooks/usePreAnalysisPersistence';

/** The width of the document on screen (DigitalTwinDocument) and of an A4 page, in CSS pixels. */
const DOCUMENT_WIDTH_PX = 840;
const A4_WIDTH_PX = 794;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[ch] || ch);
}

function escapeCssContent(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

/** Who may save the form (the PUT of pre-analysis.controller.ts asks for one of these). */
const EDIT_AUTHORITIES = ['CRM_FINANCING-UNIT_EDIT', 'CRM_FINANCIAL_EDIT', 'CRM_WORKFLOW_START-REVIEW'];

export function usePreAnalysisPrint(
  props: PreAnalysisFormProps,
  {data, setData}: PreAnalysisDataState,
  {saveData, isLoaded, saving, locked}: ReturnType<typeof usePreAnalysisPersistence>,
) {
  const user = useSession();
  const [printing, setPrinting] = useState(false);

  /**
   * A signatory box without a chosen date gets the day of the first print and keeps it, so the system says what the signed paper says; until then
   * the box follows today (user, 2026-12-17). The form is saved before it is printed, as the FAP is; someone who cannot edit the form prints it
   * as it is stored, and the dates are fixed all the same. A submitted form has its dates already.
   */
  const handlePrint = async () => {
    if (props.isNew) {
      props.notify?.('Please save the new application before printing the Pre-Analysis.');
      return;
    }
    if (saving || printing) return;
    if (!isLoaded()) {
      props.notify?.('The Pre-Analysis is not loaded yet. Try again in a moment.');
      return;
    }
    setPrinting(true);
    try {
      if (!locked && hasAnyAuthority(user, ...EDIT_AUTHORITIES) && !(await saveData())) {
        props.notify?.('The Pre-Analysis was not printed because it could not be saved.');
        return;
      }
      const res = await api(`/applications/${props.applicationId}/pre-analysis-print`, 'POST', isCustomPrintDate() ? {footerDate: getPrintDateIso()} : {});
      // on the document before it is copied into the print frame
      flushSync(() => setData(prev => (prev.signatories?.length ? {...prev, signatories: withStoredDates(prev.signatories, res?.signatories)} : prev)));
      window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
    } catch (e: any) {
      props.notify?.(`The Pre-Analysis was not printed: ${e?.message || 'the print could not be recorded.'}`);
      return;
    } finally {
      setPrinting(false);
    }
    printDocument();
  };

  // Keep latest handlePrint in a ref so Ctrl+P / Cmd+P prints the official Pre-Analysis sheet (not the raw web page)
  const handlePrintRef = useRef(handlePrint);
  handlePrintRef.current = handlePrint;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        void handlePrintRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const printDocument = () => {
    const docElement = document.getElementById('preana-digital-twin-doc');
    if (!docElement) {
      window.print();
      return;
    }

    let printFrame = document.getElementById('preana-print-hidden-frame') as HTMLIFrameElement;
    if (!printFrame) {
      printFrame = document.createElement('iframe');
      printFrame.id = 'preana-print-hidden-frame';
      printFrame.style.position = 'fixed';
      printFrame.style.right = '0';
      printFrame.style.bottom = '0';
      printFrame.style.width = '0';
      printFrame.style.height = '0';
      printFrame.style.border = '0';
      printFrame.style.visibility = 'hidden';
      document.body.appendChild(printFrame);
    }

    const frameDoc = printFrame.contentWindow?.document;
    if (!frameDoc) {
      window.print();
      return;
    }

    // The print is the document of the website: the same element with the same stylesheets, only scaled from its 840px to the width of A4
    // (so every line wraps where it wraps on screen) and without the screen frame (shadow, border, zoom).
    const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map(node => node.outerHTML)
      .join('\n');

    // the app's print stylesheet sets its own page font size: the document keeps the text size it inherits on screen
    const screen = window.getComputedStyle(docElement);
    const footerText = `Printed by system, by ${getSessionUserName()}, on ${getPrintFooterDate()}`;
    const cssFooterText = escapeCssContent(footerText);

    frameDoc.open();
    frameDoc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Pre-Analysis - ${escapeHtml(String(data.preAnalysisNo || 'Document'))}</title>
          ${styles}
          <style>
            @page {
              size: A4 portrait;
              margin: 9mm 0 11mm 0;
              @top-left { content: ""; }
              @top-center { content: ""; }
              @top-right { content: ""; }
              @bottom-center { content: ""; }
              @bottom-left {
                content: "Liugong Finance Indonesia";
                font-family: Calibri, Arial, sans-serif;
                font-size: 9px;
                color: #475569;
                vertical-align: bottom;
                padding-bottom: 4.5mm;
                padding-left: 38px;
              }
              @bottom-right {
                content: "${cssFooterText}";
                font-family: Calibri, Arial, sans-serif;
                font-size: 9px;
                color: #475569;
                vertical-align: bottom;
                padding-bottom: 4.5mm;
                padding-right: 38px;
              }
            }
            * {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            html, body {
              margin: 0 !important;
              padding: 0 !important;
              background: #ffffff !important;
              height: auto !important;
              overflow: visible !important;
            }
            #preana-digital-twin-doc {
              font-size: ${screen.fontSize} !important;
              zoom: ${A4_WIDTH_PX / DOCUMENT_WIDTH_PX} !important;
              margin: 0 !important;
              padding-top: 0 !important;
              padding-bottom: 0 !important;
              border: 0 !important;
              box-shadow: none !important;
            }
            tr, img {
              page-break-inside: avoid !important;
            }
            /* a field that does not fit continues on the next page instead of jumping there and leaving the page half empty */
            #preana-digital-twin-doc > table > tbody > tr {
              page-break-inside: auto !important;
            }
            /* a total row is printed once, after the last row (a table footer would repeat on every page of a split table) */
            #preana-digital-twin-doc tfoot {
              display: table-row-group !important;
            }
            /* a section title bar does not stay alone at the bottom of a page */
            #preana-digital-twin-doc > div[id^='preana-preview-sec-'] {
              break-after: avoid;
            }
          </style>
        </head>
        <body>${docElement.outerHTML}</body>
      </html>
    `);
    frameDoc.close();

    // linked stylesheets (the built app) load after the write: print when they are there
    const links = Array.from(frameDoc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'));
    const loaded = Promise.all(
      links.map(link => (link.sheet ? Promise.resolve() : new Promise(done => ((link.onload = done), (link.onerror = done))))),
    );
    void loaded.then(() =>
      setTimeout(() => {
        try {
          printFrame.contentWindow?.focus();
          printFrame.contentWindow?.print();
        } catch (err) {
          console.error('Error triggering iframe print:', err);
          window.print();
        }
      }, 250),
    );
  };

  return {handlePrint, printing};
}

