/** Prints the document through a hidden frame. */
import type {PreAnalysisDataState} from '@/modules/crm/preanalysis/hooks/usePreAnalysisData';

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

    const titleText = escapeHtml(String(data.preAnalysisNo || 'Document'));
    frameDoc.open();
    frameDoc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Pre-Analysis - ${titleText}</title>
          <style>
            @page {
              size: A4 portrait;
              margin: 12mm 12mm;
            }
            * {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            html, body {
              margin: 0 !important;
              padding: 0 !important;
              background: #ffffff !important;
              font-family: Arial, Helvetica, sans-serif !important;
              color: #000000 !important;
            }
            /* Keep the same layout, dividers, and colors as DigitalTwinDocument without forcing black grid borders. */
            .pre-analysis-print-wrapper,
            .pre-analysis-print-wrapper * {
              font-family: Arial, Helvetica, sans-serif !important;
            }
            .pre-analysis-print-wrapper {
              width: 100% !important;
              max-width: 100% !important;
              margin: 0 auto !important;
              padding: 0 !important;
              border: none !important;
              box-shadow: none !important;
              transform: none !important;
              zoom: 1 !important;
              background: #ffffff !important;
              color: #000000 !important;
            }
            .pre-analysis-print-wrapper h1 {
              letter-spacing: -0.2px !important;
            }
            .pre-analysis-print-wrapper [id^="preana-preview-sec-"] {
              break-after: avoid;
              page-break-after: avoid;
            }
            .pre-analysis-print-wrapper table {
              border-collapse: collapse;
              page-break-inside: auto;
            }
            .pre-analysis-print-wrapper tr {
              break-inside: avoid;
              page-break-inside: avoid;
              page-break-after: auto;
            }
            .pre-analysis-print-wrapper thead {
              display: table-header-group;
            }
            .pre-analysis-print-wrapper .preana-rich-rendered-html {
              line-height: 1.35;
            }
            .pre-analysis-print-wrapper .preana-rich-rendered-html p {
              margin: 0 0 2px 0 !important;
              padding: 0 !important;
              line-height: 1.35 !important;
            }
            .pre-analysis-print-wrapper .preana-rich-rendered-html p:last-child {
              margin-bottom: 0 !important;
            }
            .pre-analysis-print-wrapper .preana-rich-rendered-html ul,
            .pre-analysis-print-wrapper .preana-rich-rendered-html ol {
              margin: 4px 0 0 0 !important;
              padding-left: 20px !important;
            }
            .pre-analysis-print-wrapper .preana-rich-rendered-html li {
              margin-bottom: 2px !important;
              line-height: 1.35 !important;
            }
            .pre-analysis-print-wrapper .preana-brief-note-content,
            .pre-analysis-print-wrapper .preana-brief-note-content .preana-rich-rendered-html {
              font-size: 8.5pt !important;
              line-height: 1.35 !important;
            }
            .pre-analysis-print-wrapper .preana-brief-note-content p,
            .pre-analysis-print-wrapper .preana-brief-note-content .preana-rich-rendered-html p {
              margin: 0 0 2px 0 !important;
              padding: 0 !important;
              line-height: 1.35 !important;
            }
            .pre-analysis-print-wrapper .preana-brief-note-content p:last-child,
            .pre-analysis-print-wrapper .preana-brief-note-content .preana-rich-rendered-html p:last-child {
              margin-bottom: 0 !important;
            }
            .pre-analysis-print-wrapper .preana-brief-note-content ul,
            .pre-analysis-print-wrapper .preana-brief-note-content ol,
            .pre-analysis-print-wrapper .preana-brief-note-content .preana-rich-rendered-html ul,
            .pre-analysis-print-wrapper .preana-brief-note-content .preana-rich-rendered-html ol {
              margin: 4px 0 0 0 !important;
              padding-left: 20px !important;
            }
            .pre-analysis-print-wrapper .preana-brief-note-content li,
            .pre-analysis-print-wrapper .preana-brief-note-content .preana-rich-rendered-html li {
              margin-bottom: 2px !important;
              line-height: 1.35 !important;
            }
            .pre-analysis-print-wrapper .preana-rich-rendered-html img {
              max-width: 100% !important;
              height: auto !important;
              border-radius: 4px !important;
              display: block !important;
              margin: 6px auto !important;
            }
            .pre-analysis-print-wrapper img {
              max-width: 100% !important;
              height: auto !important;
              break-inside: avoid;
              page-break-inside: avoid !important;
            }
          </style>
        </head>
        <body>
          <div class="pre-analysis-print-wrapper pre-analysis-digital-twin-doc">
            ${docElement.innerHTML}
          </div>
        </body>
      </html>
    `);
    frameDoc.close();

    setTimeout(() => {
      try {
        printFrame.contentWindow?.focus();
        printFrame.contentWindow?.print();
      } catch (err) {
        console.error('Error triggering iframe print:', err);
        window.print();
      }
    }, 250);
  };

  return {handlePrint};
}

