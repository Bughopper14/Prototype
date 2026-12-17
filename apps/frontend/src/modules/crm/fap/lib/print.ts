/** Prints the FAP sheet from its preview iframe (system or OCR side), falling back to the page. */
import {getPrintFooterDate} from '@/shared/lib/print-date';
import {getSessionUserName} from '@/shared/lib/session';

const PRINT_FOOTER_STYLE_ID = 'fap-print-footer-style';

function buildPrintFooterCss(footerText: string): string {
  const escaped = footerText.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
  return `
    @page {
      size: A4 portrait;
      margin: 4mm 3mm 9mm 3mm;
      @top-left { content: ""; }
      @top-center { content: ""; }
      @top-right { content: ""; }
      @bottom-center { content: ""; }
      @bottom-left {
        content: "Liugong Finance Indonesia";
        font-family: Calibri, Arial, sans-serif;
        font-size: 7.5pt;
        color: #475569;
        vertical-align: bottom;
        padding-bottom: 3.5mm;
        padding-left: 8mm;
      }
      @bottom-right {
        content: "${escaped}";
        font-family: Calibri, Arial, sans-serif;
        font-size: 7.5pt;
        color: #475569;
        vertical-align: bottom;
        padding-bottom: 3.5mm;
        padding-right: 8mm;
      }
    }
    @media print {
      body {
        zoom: 0.172 !important;
      }
    }
  `;
}

export function printFapDocument(_fapNumber?: string, side: 'system' | 'ocr' = 'system', printedBy?: string) {
  const who = (printedBy || getSessionUserName()).trim() || 'System User';
  const onDate = getPrintFooterDate();
  const footerText = `Printed by system, by ${who}, on ${onDate}`;

  // 1. Look for targeted system or OCR FAP iframe
  let targetIframe: HTMLIFrameElement | null = null;

  if (side === 'ocr') {
    targetIframe = document.querySelector<HTMLIFrameElement>(
      'iframe[data-fap-side="ocr"], .fap-pane-body-ocr iframe',
    );
  } else {
    targetIframe = document.querySelector<HTMLIFrameElement>(
      'iframe[data-fap-side="system"], .fap-pane-body-system iframe',
    );
  }

  // Fallback to FAP Form tab preview iframe or any FAP iframe
  if (!targetIframe) {
    targetIframe = document.querySelector<HTMLIFrameElement>(
      '.fap-detail-preview-col iframe, iframe[title="Application Form APPROVED"], iframe.excel-fap-iframe',
    );
  }

  if (targetIframe && targetIframe.contentWindow && targetIframe.contentDocument) {
    const iframeWin = targetIframe.contentWindow;
    const iframeDoc = targetIframe.contentDocument;
    const prevZoom = iframeDoc.body ? iframeDoc.body.style.zoom : '';

    const restoreZoom = () => {
      try {
        if (iframeDoc && iframeDoc.body) {
          iframeDoc.body.style.zoom = prevZoom || '';
        }
        iframeDoc.getElementById(PRINT_FOOTER_STYLE_ID)?.remove();
      } catch (e) {
        console.warn('Could not restore zoom:', e);
      }
      try {
        iframeWin.removeEventListener('afterprint', restoreZoom);
      } catch (e) {
        // ignore
      }
    };

    try {
      iframeDoc.getElementById(PRINT_FOOTER_STYLE_ID)?.remove();
      const styleEl = iframeDoc.createElement('style');
      styleEl.id = PRINT_FOOTER_STYLE_ID;
      styleEl.textContent = buildPrintFooterCss(footerText);
      iframeDoc.head?.appendChild(styleEl);

      iframeWin.addEventListener('afterprint', restoreZoom);
      if (iframeDoc.body) {
        iframeDoc.body.style.zoom = '0.172';
      }
      iframeWin.focus();
      iframeWin.print();

      setTimeout(restoreZoom, 30000);
      return;
    } catch (err) {
      console.error('Failed to trigger iframe print:', err);
      restoreZoom();
    }
  }

  // Fallback if no iframe found
  window.print();
}
