/** Prints the document through a hidden frame. */
import {getPrintFooterDate} from '@/shared/lib/print-date';
import {getSessionUserName} from '@/shared/lib/session';
import type {PreAnalysisDataState} from '@/modules/crm/preanalysis/hooks/usePreAnalysisData';

/** The width of the document on screen (DigitalTwinDocument) and of an A4 page, in CSS pixels. */
const DOCUMENT_WIDTH_PX = 840;
const A4_WIDTH_PX = 794;
/** The white edge above and below every printed page: a table header and footer repeat on each page. */
const PAGE_EDGE = '9mm';
const BARE = 'padding:0;border:0;';

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[ch] || ch);
}

export function usePreAnalysisPrint({data}: PreAnalysisDataState) {
  const handlePrint = () => {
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
              margin: 0; /* no page margin: the browser writes its own date, title and address into it */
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
        <body><table style="${BARE}width:100%;border-collapse:collapse">
          <thead><tr><td style="${BARE}"><div style="height:${PAGE_EDGE}"></div></td></tr></thead>
          <tbody><tr style="page-break-inside:auto !important"><td style="${BARE}">${docElement.outerHTML}</td></tr></tbody>
          <tfoot><tr><td style="${BARE}"><div style="height:${PAGE_EDGE};display:flex;align-items:center;justify-content:space-between;padding:0 28px;font-family:Calibri,Arial,sans-serif;font-size:9px;color:#475569"><span>Liugong Finance Indonesia</span><span>${escapeHtml(footerText)}</span></div></td></tr></tfoot>
        </table></body>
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

  return {handlePrint};
}

