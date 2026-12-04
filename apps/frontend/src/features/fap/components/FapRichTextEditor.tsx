/** TinyMCE editor of the FAP form (reference comments, proposal notes, and the deed remarks of Legal): it can limit the text to the lines the FAP preview cell has room for. */
import {getStaticAssetUrl} from '@/shared/lib/static-asset';
import {safeHtml} from '@/shared/lib/sanitize-html';
import {
  CRM_EDITOR_TOOLBAR,
  CRM_EDITOR_TOOLBAR_GROUPS,
  richEditorCss,
} from '@/shared/ui/rich-editor/editor-css';
import {Editor} from '@tinymce/tinymce-react';
import {useEffect, useMemo, useRef, useState} from 'react';

export interface FapLineLimitSpec {
  maxLines: number;
  /** Live cell ID inside the FAP preview iframe for exact runtime layout/font measurement. */
  previewCellId?: string;
  /** Fallback preview cell content width in unzoomed CSS px when preview iframe is not mounted. */
  previewWidthPx: number;
  previewFontSizePt: number;
  previewLineHeight: number;
  previewFontFamily?: string;
  previewFontWeight?: string | number;
  previewParagraphMarginBottomPx?: number;
}

export interface FapRichTextEditorProps {
  value?: string;
  onChange: (val: string) => void;
  onFocus?: () => void;
  onClick?: () => void;
  placeholder?: string;
  height?: number;
  minHeight?: number;
  disabled?: boolean;
  dataField?: string;
  showMenubar?: boolean;
  id?: string;
  /** Optional maximum plain-text character limit (including spaces, matching TinyMCE wordcount). */
  maxLength?: number;
  /** Optional rendered line limit measured against the target FAP preview cell geometry. */
  lineLimit?: FapLineLimitSpec;
}

function countVisibleCharacters(text: string): number {
  if (!text) return 0;
  return text
    .replace(/\u200B/g, '')
    .replace(/\r?\n/g, '')
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '_').length;
}

function countHtmlCharacters(html: string): number {
  if (!html) return 0;
  if (typeof document === 'undefined') {
    return countVisibleCharacters(html.replace(/<[^>]*>/g, ''));
  }
  const div = document.createElement('div');
  div.innerHTML = html;
  return countVisibleCharacters(div.textContent || '');
}

function safeGetEditorContent(editor: any, fallbackHtml = ''): string {
  if (!editor?.initialized) return fallbackHtml;
  try {
    return editor.getContent?.() ?? fallbackHtml;
  } catch (_) {
    return fallbackHtml;
  }
}

function getEditorCharCount(editor: any): number {
  if (!editor?.initialized) return 0;
  try {
    const wc = editor?.plugins?.wordcount?.body?.getCharacterCount?.();
    if (typeof wc === 'number' && Number.isFinite(wc)) return wc;
  } catch (_) {
    /* fallback below */
  }
  try {
    const body = editor?.getBody?.();
    if (body) return countVisibleCharacters(body.textContent || '');
  } catch (_) {
    /* fallback below */
  }
  return 0;
}

function getEditorSelectionCharCount(editor: any): number {
  try {
    const wc = editor?.plugins?.wordcount?.selection?.getCharacterCount?.();
    if (typeof wc === 'number' && Number.isFinite(wc)) return wc;
  } catch (_) {
    /* fallback below */
  }
  return 0;
}

function truncateTextToHtmlLimit(rawText: string, maxChars: number): string {
  if (maxChars <= 0 || !rawText) return '';
  let used = 0;
  let result = '';
  for (const ch of Array.from(rawText.replace(/\u200B/g, ''))) {
    if (ch === '\r') continue;
    if (ch !== '\n') {
      if (used >= maxChars) break;
      used += 1;
    } else if (used >= maxChars) {
      break;
    }
    if (ch === '&') result += '&amp;';
    else if (ch === '<') result += '&lt;';
    else if (ch === '>') result += '&gt;';
    else if (ch === '\n') result += '<br />';
    else result += ch;
  }
  return result;
}

export function FapRichTextEditor({
  value = '',
  onChange,
  onFocus,
  onClick,
  placeholder,
  height = 220,
  minHeight = 180,
  disabled = false,
  dataField,
  showMenubar = true,
  id,
  maxLength,
  lineLimit,
}: FapRichTextEditorProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<any>(null);
  const maxLengthRef = useRef<number | undefined>(maxLength);
  maxLengthRef.current = maxLength;
  const lineLimitRef = useRef<FapLineLimitSpec | undefined>(lineLimit);
  lineLimitRef.current = lineLimit;
  const measurerRef = useRef<HTMLDivElement | null>(null);
  const isRestoringRef = useRef(false);
  const lastBookmarkRef = useRef<any>(null);
  const lastEmittedHtmlRef = useRef<string>(value || '');
  const lastValidHtmlRef = useRef<string>(value || '');
  const lastValidCountRef = useRef<number>(countHtmlCharacters(value || ''));
  const lastValidLinesRef = useRef<number>(0);
  const tinymceSrc = getStaticAssetUrl('tinymce/tinymce.min.js');

  const measureHtmlLines = (
    html: string,
    spec: FapLineLimitSpec | undefined = lineLimitRef.current,
  ): number => {
    if (!spec || typeof document === 'undefined') return 0;
    const trimmed = (html || '').trim();
    if (!trimmed || /^<p>(?:<br[^>]*>|&nbsp;|\u00A0|\s)*<\/p>$/i.test(trimmed)) {
      return 0;
    }

    const iframe = spec.previewCellId
      ? (document.querySelector('iframe.excel-fap-iframe') as HTMLIFrameElement | null)
      : null;
    const iframeDoc = iframe?.contentDocument || null;
    const liveCell =
      spec.previewCellId && iframeDoc ? (iframeDoc.getElementById(spec.previewCellId) as HTMLElement | null) : null;
    const useLiveIframe = Boolean(liveCell && iframeDoc?.body && iframeDoc?.defaultView && liveCell.clientWidth > 0);
    const targetDoc = useLiveIframe ? iframeDoc! : document;
    const targetWin = targetDoc.defaultView || window;
    const measurerHost = targetDoc.body;

    let measurer = measurerRef.current;
    if (measurer && measurer.ownerDocument !== targetDoc) {
      measurer.remove();
      measurer = null;
      measurerRef.current = null;
    }
    if (!measurer) {
      measurer = targetDoc.createElement('div');
      measurer.setAttribute('aria-hidden', 'true');
      measurer.style.position = 'fixed';
      measurer.style.left = '-99999px';
      measurer.style.top = '0';
      measurer.style.visibility = 'hidden';
      measurer.style.pointerEvents = 'none';
      measurer.style.zIndex = '-1';
      measurer.style.whiteSpace = 'normal';
      measurer.style.overflowWrap = 'anywhere';
      measurer.style.wordWrap = 'break-word';
      measurer.style.wordBreak = 'break-word';
      measurer.style.boxSizing = 'border-box';
      measurer.style.display = 'block';
      measurer.style.border = '0';
      measurer.style.padding = '0';
      measurer.style.margin = '0';
      measurerHost.appendChild(measurer);
      measurerRef.current = measurer;
    }

    const liveCs = useLiveIframe ? targetWin.getComputedStyle(liveCell!) : null;
    const padL = liveCs ? parseFloat(liveCs.paddingLeft) || 0 : 0;
    const padR = liveCs ? parseFloat(liveCs.paddingRight) || 0 : 0;
    const resolvedWidthPx = useLiveIframe
      ? Math.max(50, liveCell!.clientWidth - padL - padR)
      : spec.previewWidthPx;
    const resolvedFontSize = liveCs?.fontSize || `${spec.previewFontSizePt}pt`;
    const resolvedFontFamily = liveCs?.fontFamily || spec.previewFontFamily || 'Calibri, sans-serif';
    const resolvedFontWeight = liveCs?.fontWeight || String(spec.previewFontWeight ?? 400);

    measurer.style.width = `${resolvedWidthPx}px`;
    measurer.style.fontSize = resolvedFontSize;
    measurer.style.lineHeight = String(spec.previewLineHeight);
    measurer.style.fontFamily = resolvedFontFamily;
    measurer.style.fontWeight = resolvedFontWeight;

    measurer.innerHTML = safeHtml(trimmed);
    measurer.querySelectorAll('*').forEach(node => {
      const el = node as HTMLElement;
      el.style.fontSize = resolvedFontSize;
      el.style.fontFamily = resolvedFontFamily;
      el.style.whiteSpace = 'normal';
      el.style.overflowWrap = 'anywhere';
      el.style.wordBreak = 'break-word';
    });
    const blocks = measurer.querySelectorAll('p, div, ul, ol');
    const paragraphs = measurer.querySelectorAll('p');
    blocks.forEach(node => {
      const el = node as HTMLElement;
      el.style.margin = '0';
      el.style.lineHeight = String(spec.previewLineHeight);
      if (el.tagName === 'UL' || el.tagName === 'OL') {
        el.style.paddingLeft = '24px';
      }
      if (el.tagName === 'P' && !el.textContent?.replace(/\u200B/g, '').trim() && !el.querySelector('br')) {
        el.innerHTML = '<br />';
      }
    });

    const visibleChars = countVisibleCharacters(measurer.textContent || '');
    if (visibleChars === 0 && paragraphs.length <= 1 && measurer.querySelectorAll('br').length <= 1) {
      return 0;
    }

    const computedLineHeight = parseFloat(targetWin.getComputedStyle(measurer).lineHeight);
    const parsedFs = parseFloat(resolvedFontSize) || spec.previewFontSizePt * (96 / 72);
    const lineHeightPx =
      Number.isFinite(computedLineHeight) && computedLineHeight > 0
        ? computedLineHeight
        : parsedFs * spec.previewLineHeight;
    const heightPx = measurer.offsetHeight || measurer.scrollHeight;
    if (heightPx <= 0) return 0;
    return Math.max(1, Math.ceil((heightPx - 4) / lineHeightPx));
  };

  useEffect(() => {
    return () => {
      if (measurerRef.current) {
        measurerRef.current.remove();
        measurerRef.current = null;
      }
    };
  }, []);

  const triggerEditorFocus = () => {
    if (wrapperRef.current) {
      wrapperRef.current.classList.remove('fap-preview-sync-highlight');
      void wrapperRef.current.offsetWidth;
      wrapperRef.current.classList.add('fap-preview-sync-highlight');
      setTimeout(() => {
        wrapperRef.current?.classList.remove('fap-preview-sync-highlight');
      }, 2500);
    }
    if (onFocus) {
      onFocus();
    }
  };

  const initialHtml = useMemo(() => {
    if (!value) return '';
    if (
      value.includes('<p>') ||
      value.includes('<div>') ||
      value.includes('<ul>') ||
      value.includes('<ol>') ||
      value.includes('<table>')
    ) {
      return value;
    }
    return value
      .split('\n')
      .map(l => (l.trim() ? `<p>${l}</p>` : '<p>&nbsp;</p>'))
      .join('');
  }, []);

  const [charCount, setCharCount] = useState<number>(() => countHtmlCharacters(initialHtml));
  const [lineCount, setLineCount] = useState<number>(() => measureHtmlLines(initialHtml, lineLimit));

  useEffect(() => {
    const incoming = value || '';
    const editor = editorRef.current?.initialized ? editorRef.current : null;
    const nextCount = editor ? getEditorCharCount(editor) : countHtmlCharacters(incoming);
    const nextLines = measureHtmlLines(editor ? safeGetEditorContent(editor, incoming) : incoming, lineLimit);
    setCharCount(nextCount);
    setLineCount(nextLines);
    const isExternalSync = incoming !== lastEmittedHtmlRef.current;
    const withinCharLimit = !maxLength || nextCount <= maxLength || nextCount <= lastValidCountRef.current;
    const withinLineLimit = !lineLimit || nextLines <= lineLimit.maxLines || nextLines <= lastValidLinesRef.current;
    if (isExternalSync || (withinCharLimit && withinLineLimit)) {
      lastValidHtmlRef.current = incoming;
      lastValidCountRef.current = nextCount;
      lastValidLinesRef.current = nextLines;
    }
  }, [value, maxLength, lineLimit]);

  const enforceEditorLimits = (editor: any, allowRollback: boolean): boolean => {
    if (!editor?.initialized || isRestoringRef.current) return true;
    const currentHtml = safeGetEditorContent(editor, lastValidHtmlRef.current);
    const currentCount = getEditorCharCount(editor);
    const activeLineLimit = lineLimitRef.current;
    const currentLines = activeLineLimit ? measureHtmlLines(currentHtml, activeLineLimit) : 0;
    setCharCount(currentCount);
    if (activeLineLimit) setLineCount(currentLines);

    const charLimit = maxLengthRef.current;
    const exceededChars = Boolean(charLimit && currentCount > charLimit && currentCount > lastValidCountRef.current);
    const exceededLines = Boolean(
      activeLineLimit && currentLines > activeLineLimit.maxLines && currentLines > lastValidLinesRef.current,
    );

    if (exceededChars || exceededLines) {
      if (allowRollback) {
        isRestoringRef.current = true;
        try {
          editor.setContent(lastValidHtmlRef.current || '');
          if (lastBookmarkRef.current) {
            try {
              editor.selection.moveToBookmark(lastBookmarkRef.current);
            } catch (_) {
              editor.selection.select(editor.getBody(), true);
              editor.selection.collapse(false);
            }
          } else {
            editor.selection.select(editor.getBody(), true);
            editor.selection.collapse(false);
          }
        } finally {
          isRestoringRef.current = false;
        }
        setCharCount(getEditorCharCount(editor));
        if (activeLineLimit) setLineCount(measureHtmlLines(editor.getContent(), activeLineLimit));
      }
      return false;
    }
    lastValidHtmlRef.current = currentHtml;
    lastValidCountRef.current = currentCount;
    if (activeLineLimit) lastValidLinesRef.current = currentLines;
    return true;
  };

  const isOverCharLimit = maxLength !== undefined && charCount > maxLength;
  const isAtCharLimit = maxLength !== undefined && charCount === maxLength;
  const isNearCharLimit =
    maxLength !== undefined && !isOverCharLimit && !isAtCharLimit && charCount >= Math.floor(maxLength * 0.9);

  const isOverLineLimit = lineLimit !== undefined && lineCount > lineLimit.maxLines;
  const isAtLineLimit = lineLimit !== undefined && lineCount === lineLimit.maxLines;
  const isNearLineLimit =
    lineLimit !== undefined && !isOverLineLimit && !isAtLineLimit && lineCount >= Math.max(1, lineLimit.maxLines - 1);

  const hasLimitBar = lineLimit !== undefined || maxLength !== undefined;
  const isOverLimit = isOverLineLimit || isOverCharLimit;
  const isAtLimit = !isOverLimit && (isAtLineLimit || isAtCharLimit);
  const isNearLimit = !isOverLimit && !isAtLimit && (isNearLineLimit || isNearCharLimit);

  return (
    <div
      ref={wrapperRef}
      id={id || (dataField ? `crm-form-${dataField}` : undefined)}
      data-field={dataField}
      className="preana-rich-editor-wrapper crm-rich-editor-wrapper"
      onClick={() => {
        triggerEditorFocus();
        if (onClick) onClick();
      }}
      style={{
        borderRadius: '6px',
        overflow: 'hidden',
        border: `1px solid ${isOverLimit ? '#ef4444' : '#cbd5e1'}`,
        background: '#ffffff',
        transition: 'all 0.2s ease',
      }}
    >
      <style>{richEditorCss(showMenubar)}</style>
      <Editor
        licenseKey="gpl"
        tinymceScriptSrc={tinymceSrc}
        value={value || ''}
        initialValue={initialHtml}
        disabled={disabled}
        onEditorChange={(newHtml, editor) => {
          if (isRestoringRef.current) return;
          if (!enforceEditorLimits(editor, true)) return;
          if (newHtml !== value) {
            lastEmittedHtmlRef.current = newHtml;
            onChange(newHtml);
          }
        }}
        init={{
          height: Math.max(height, minHeight),
          min_height: minHeight,
          menubar: showMenubar ? 'file edit insert view format table tools' : false,
          menu: {
            file: {title: 'File', items: 'newdocument | preview | print'},
            edit: {title: 'Edit', items: 'undo redo | cut copy paste pastetext | selectall | searchreplace'},
            insert: {title: 'Insert', items: 'image link table | hr charmap emoticons | insertdatetime'},
            view: {title: 'View', items: 'visualaid visualblocks | fullscreen'},
            format: {
              title: 'Format',
              items:
                'bold italic underline strikethrough superscript subscript | styles blocks fontfamily fontsize | forecolor backcolor | align lineheight | removeformat',
            },
            table: {title: 'Table', items: 'inserttable | cell row column | tableprops deletetable'},
            tools: {title: 'Tools', items: 'wordcount'},
          },
          block_formats:
            'Paragraph=p; Heading 1=h1; Heading 2=h2; Heading 3=h3; Heading 4=h4; Heading 5=h5; Preformatted=pre; Blockquote=blockquote',
          placeholder: placeholder || '',
          branding: false,
          elementpath: false,
          toolbar_mode: 'floating',
          plugins: [
            'advlist',
            'autolink',
            'lists',
            'link',
            'image',
            'charmap',
            'emoticons',
            'searchreplace',
            'visualblocks',
            'fullscreen',
            'preview',
            'insertdatetime',
            'table',
            'wordcount',
          ],
          toolbar: CRM_EDITOR_TOOLBAR,
          toolbar_groups: CRM_EDITOR_TOOLBAR_GROUPS,
          image_title: true,
          automatic_uploads: true,
          file_picker_types: 'image',
          file_picker_callback: (callback: (url: string, meta?: any) => void) => {
            const input = document.createElement('input');
            input.setAttribute('type', 'file');
            input.setAttribute('accept', 'image/png, image/jpeg, image/jpg, image/webp, image/svg+xml');
            input.onchange = function () {
              const file = (this as HTMLInputElement).files?.[0];
              if (file) {
                const reader = new FileReader();
                reader.onload = function () {
                  callback(reader.result as string, {title: file.name, alt: file.name});
                };
                reader.readAsDataURL(file);
              }
            };
            input.click();
          },
          paste_data_images: true,
          images_upload_handler: (blobInfo: any) =>
            new Promise((resolve, reject) => {
              try {
                const base64 = 'data:' + blobInfo.blob().type + ';base64,' + blobInfo.base64();
                resolve(base64);
              } catch (e: any) {
                reject(e?.message || 'Failed to upload image');
              }
            }),
          setup: (editor: any) => {
            let userReady = false;
            editor.on('init', () => {
              editorRef.current = editor;
              const initHtml = safeGetEditorContent(editor, value || '');
              const initCount = getEditorCharCount(editor);
              const initLines = lineLimitRef.current ? measureHtmlLines(initHtml, lineLimitRef.current) : 0;
              setCharCount(initCount);
              if (lineLimitRef.current) setLineCount(initLines);
              lastValidHtmlRef.current = initHtml;
              lastValidCountRef.current = initCount;
              lastValidLinesRef.current = initLines;
              setTimeout(() => {
                userReady = true;
                if (lineLimitRef.current && editorRef.current === editor && editor.initialized) {
                  const syncedLines = measureHtmlLines(safeGetEditorContent(editor, initHtml), lineLimitRef.current);
                  setLineCount(syncedLines);
                  lastValidLinesRef.current = syncedLines;
                }
              }, 350);
            });
            editor.on('remove', () => {
              if (editorRef.current === editor) {
                editorRef.current = null;
              }
            });
            editor.on('focus', () => {
              if (userReady) triggerEditorFocus();
            });
            editor.on('click', () => {
              triggerEditorFocus();
            });
            editor.on('mousedown', () => {
              triggerEditorFocus();
            });
            editor.on('keydown', (e: KeyboardEvent) => {
              const charLimit = maxLengthRef.current;
              const activeLineLimit = lineLimitRef.current;
              if (!charLimit && !activeLineLimit) return;
              if (e.ctrlKey || e.metaKey || e.altKey) return;
              const isCharKey = e.key.length === 1 || e.key === 'Enter';
              if (!isCharKey) return;

              try {
                lastBookmarkRef.current = editor.selection.getBookmark(2, true);
              } catch (_) {
                lastBookmarkRef.current = null;
              }

              if (charLimit) {
                const currentLen = getEditorCharCount(editor);
                const selectedLen = getEditorSelectionCharCount(editor);
                const netLen = Math.max(0, currentLen - selectedLen);
                if (netLen >= charLimit) {
                  e.preventDefault();
                  e.stopPropagation();
                  return;
                }
              }

              if (activeLineLimit && e.key === 'Enter' && editor.selection.isCollapsed()) {
                const currentLines = measureHtmlLines(safeGetEditorContent(editor), activeLineLimit);
                if (currentLines >= activeLineLimit.maxLines) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }
            });
            editor.on('PastePreProcess', (e: any) => {
              const charLimit = maxLengthRef.current;
              const activeLineLimit = lineLimitRef.current;
              if (!charLimit && !activeLineLimit) return;

              try {
                lastBookmarkRef.current = editor.selection.getBookmark(2, true);
              } catch (_) {
                lastBookmarkRef.current = null;
              }

              const div = document.createElement('div');
              div.innerHTML = e.content || '';
              let rawText = (div.textContent || '').replace(/\u200B/g, '');

              if (charLimit) {
                const currentLen = getEditorCharCount(editor);
                const selectedLen = getEditorSelectionCharCount(editor);
                const baseLen = Math.max(0, currentLen - selectedLen);
                const remaining = Math.max(0, charLimit - baseLen);
                if (countVisibleCharacters(rawText) > remaining) {
                  if (remaining <= 0) {
                    e.preventDefault();
                    e.content = '';
                    return;
                  }
                  const trimmedHtml = truncateTextToHtmlLimit(rawText, remaining);
                  e.content = trimmedHtml;
                  const trimmedDiv = document.createElement('div');
                  trimmedDiv.innerHTML = trimmedHtml;
                  rawText = (trimmedDiv.textContent || '').replace(/\u200B/g, '');
                }
              }

              if (activeLineLimit && editor.selection.isCollapsed()) {
                const currentHtml = safeGetEditorContent(editor);
                const currentLines = measureHtmlLines(currentHtml, activeLineLimit);
                const candidateFull = `${currentHtml}${truncateTextToHtmlLimit(rawText, rawText.length + 1)}`;
                if (currentLines <= activeLineLimit.maxLines && measureHtmlLines(candidateFull, activeLineLimit) > activeLineLimit.maxLines) {
                  const chars = Array.from(rawText);
                  let lo = 0;
                  let hi = chars.length;
                  let best = 0;
                  while (lo <= hi) {
                    const mid = (lo + hi) >> 1;
                    const prefix = chars.slice(0, mid).join('');
                    const candidateHtml = `${currentHtml}${truncateTextToHtmlLimit(prefix, prefix.length + 1)}`;
                    if (measureHtmlLines(candidateHtml, activeLineLimit) <= activeLineLimit.maxLines) {
                      best = mid;
                      lo = mid + 1;
                    } else {
                      hi = mid - 1;
                    }
                  }
                  if (best <= 0) {
                    e.preventDefault();
                    e.content = '';
                  } else {
                    const fitted = chars.slice(0, best).join('');
                    e.content = truncateTextToHtmlLimit(fitted, fitted.length + 1);
                  }
                }
              }
            });
            editor.on('input compositionend Drop', () => {
              enforceEditorLimits(editor, true);
            });
            editor.on('NodeChange KeyUp', () => {
              if (!editor?.initialized) return;
              setCharCount(getEditorCharCount(editor));
              if (lineLimitRef.current) {
                setLineCount(measureHtmlLines(safeGetEditorContent(editor), lineLimitRef.current));
              }
            });
          },
          content_style: `
            body { 
              font-family: 'Outfit', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; 
              font-size: 13.5px; 
              line-height: 1.6; 
              color: #0f172a; 
              padding: 10px 14px; 
              background: #ffffff;
            }
            p { margin: 0 0 8px 0; }
            ol { margin: 0 0 10px 0; padding-left: 24px; list-style-type: decimal !important; }
            ol li { margin-bottom: 4px; }
            ul { margin: 0 0 10px 0; padding-left: 24px; list-style-type: disc !important; }
            ul li { margin-bottom: 4px; }
            table { border-collapse: collapse; width: 100%; margin-bottom: 12px; }
            table, th, td { border: 1px solid #cbd5e1; }
            th, td { padding: 6px 10px; }
            th { background: #f8fafc; font-weight: 600; }
          `,
        }}
      />
      {hasLimitBar && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '6px 12px',
            borderTop: '1px solid #e2e8f0',
            background: isOverLimit ? '#fef2f2' : '#f8fafc',
            fontSize: '12px',
            fontWeight: 500,
            color: isOverLimit
              ? '#dc2626'
              : isAtLimit
                ? '#d97706'
                : isNearLimit
                  ? '#b45309'
                  : '#64748b',
          }}
        >
          <span>
            {lineLimit !== undefined
              ? isOverLineLimit
                ? `Exceeds FAP box height (${lineCount} / ${lineLimit.maxLines} lines) — please shorten text`
                : isAtLineLimit
                  ? `Maximum FAP box height reached (${lineLimit.maxLines} lines)`
                  : `${lineLimit.maxLines - lineCount} line(s) remaining in FAP box`
              : maxLength !== undefined
                ? isOverCharLimit
                  ? `Exceeds maximum by ${charCount - maxLength} character(s) — please shorten text`
                  : isAtCharLimit
                    ? 'Maximum character limit reached'
                    : `${maxLength - charCount} character(s) remaining (including spaces)`
                : ''}
          </span>
          <span style={{fontVariantNumeric: 'tabular-nums', fontWeight: 600}}>
            {lineLimit !== undefined
              ? `${lineCount} / ${lineLimit.maxLines} lines`
              : `${charCount} / ${maxLength}`}
          </span>
        </div>
      )}
    </div>
  );
}
