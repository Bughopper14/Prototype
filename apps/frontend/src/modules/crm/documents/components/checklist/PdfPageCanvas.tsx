import {useEffect, useRef, useState} from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import './pdf-password-pane.css';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

export interface PdfPageCanvasProps {
  url: string;
  pageNum: number;
  jumpSeq: number;
  zoom: number;
  rotation: number;
  fitMode?: 'width' | 'page';
  onNumPages: (n: number) => void;
  onVisiblePageChange?: (page: number) => void;
  onError: () => void;
}

function SinglePdfPage({
  pdfDoc,
  pageNumber,
  fitWidth,
  fitHeight,
  fitMode,
  zoom,
  rotation,
  onRegisterRef,
}: {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  fitWidth: number;
  fitHeight: number;
  fitMode: 'width' | 'page';
  zoom: number;
  rotation: number;
  onRegisterRef: (page: number, el: HTMLDivElement | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || fitWidth <= 0) return;
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    pdfDoc
      .getPage(pageNumber)
      .then(page => {
        if (cancelled || !canvasRef.current) return;
        const baseViewport = page.getViewport({scale: 1, rotation});
        const widthScale = fitWidth / baseViewport.width;
        const baseScale =
          fitMode === 'page' && fitHeight > 0
            ? Math.min(widthScale, fitHeight / baseViewport.height)
            : widthScale;
        const scale = baseScale * (zoom / 100);
        const viewport = page.getViewport({scale, rotation});
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({canvasContext: ctx, viewport, canvas});
        return renderTask.promise;
      })
      .catch(() => {
        // ignore cancelled render errors
      });

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, fitWidth, fitHeight, fitMode, zoom, rotation]);

  return (
    <div ref={el => onRegisterRef(pageNumber, el)} data-page={pageNumber} className="doc-pdf-page-wrap">
      <canvas ref={canvasRef} className="doc-pdf-canvas" />
    </div>
  );
}

export function PdfPageCanvas({
  url,
  pageNum,
  jumpSeq,
  zoom,
  rotation,
  fitMode = 'width',
  onNumPages,
  onVisiblePageChange,
  onError,
}: PdfPageCanvasProps) {
  const stackRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [totalPages, setTotalPages] = useState(0);
  const [fitWidth, setFitWidth] = useState(560);
  const [fitHeight, setFitHeight] = useState(720);
  // a password-protected PDF (the signed FAP or Pre-analysis is stored with its password): pdf.js asks for it, the pane shows a password box;
  // the password is used for this view only and kept nowhere
  const [passwordAsk, setPasswordAsk] = useState<{wrong: boolean} | null>(null);
  const [password, setPassword] = useState('');
  const passwordAnswer = useRef<((password: string) => void) | null>(null);

  useEffect(() => {
    const parent = stackRef.current?.parentElement;
    if (!parent) return;
    const updateSize = () => {
      const w = Math.max(280, parent.clientWidth - 48);
      const h = Math.max(280, parent.clientHeight - 48);
      setFitWidth(w);
      setFitHeight(h);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let loaded: pdfjsLib.PDFDocumentProxy | null = null;
    setPdfDoc(null);
    setTotalPages(0);
    setPasswordAsk(null);
    passwordAnswer.current = null;

    const task = pdfjsLib.getDocument({url});
    task.onPassword = (answer: (password: string) => void, reason: number) => {
      if (cancelled) return;
      passwordAnswer.current = answer;
      setPassword('');
      setPasswordAsk({wrong: reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD});
    };
    task.promise
      .then(doc => {
        if (cancelled) {
          (doc as any).destroy?.();
          return;
        }
        setPasswordAsk(null);
        passwordAnswer.current = null;
        loaded = doc;
        setPdfDoc(doc);
        setTotalPages(doc.numPages);
        onNumPages(doc.numPages);
      })
      .catch(() => {
        if (!cancelled) onError();
      });

    return () => {
      cancelled = true;
      task.destroy().catch(() => {});
      (loaded as any)?.destroy?.().catch?.(() => {});
    };
  }, [url]);

  useEffect(() => {
    if (jumpSeq === 0) return;
    const el = pageRefs.current[pageNum];
    if (el) {
      el.scrollIntoView({behavior: 'smooth', block: 'start'});
    }
  }, [jumpSeq, pageNum]);

  useEffect(() => {
    if (!totalPages || !onVisiblePageChange) return;
    const root = stackRef.current?.parentElement;
    if (!root) return;
    const io = new IntersectionObserver(
      entries => {
        let bestPage: number | null = null;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= bestRatio) {
            bestRatio = entry.intersectionRatio;
            bestPage = Number((entry.target as HTMLElement).dataset.page || 0);
          }
        }
        if (bestPage && bestPage > 0) {
          onVisiblePageChange(bestPage);
        }
      },
      {root, threshold: [0.25, 0.5, 0.75]},
    );
    for (let i = 1; i <= totalPages; i++) {
      const el = pageRefs.current[i];
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [totalPages, onVisiblePageChange]);

  return (
    <div ref={stackRef} className="doc-pdf-pages-stack">
      {passwordAsk && (
        <form
          className="pdf-password-pane"
          onSubmit={e => {
            e.preventDefault();
            if (!password) return;
            const answer = passwordAnswer.current;
            passwordAnswer.current = null;
            setPasswordAsk(null);
            answer?.(password);
          }}
        >
          <strong>This PDF is protected with a password.</strong>
          <span>Enter the password to open it.</span>
          <input
            type="password"
            aria-label="PDF password"
            className={passwordAsk.wrong ? 'input-validation-error' : ''}
            value={password}
            autoFocus
            autoComplete="off"
            onChange={e => setPassword(e.target.value)}
          />
          {passwordAsk.wrong && <div className="pdf-password-pane-error">The password is wrong. Try again.</div>}
          <button type="submit" className="wf-btn primary" disabled={!password}>
            Open
          </button>
        </form>
      )}
      {pdfDoc &&
        Array.from({length: totalPages}, (_, idx) => idx + 1).map(n => (
          <SinglePdfPage
            key={n}
            pdfDoc={pdfDoc}
            pageNumber={n}
            fitWidth={fitWidth}
            fitHeight={fitHeight}
            fitMode={fitMode}
            zoom={zoom}
            rotation={rotation}
            onRegisterRef={(pg, el) => {
              pageRefs.current[pg] = el;
            }}
          />
        ))}
    </div>
  );
}
