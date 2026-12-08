/** TinyMCE editor used by every rich-text field of the Pre-Analysis form. */
import {RICH_EDITOR_CONTENT_STYLE} from '@/modules/crm/preanalysis/lib/rich-editor';
import {richEditorCss} from '@/shared/ui/rich-editor/editor-css';
import {fullEditorInit} from '@/shared/ui/rich-editor/editor-config';
import {useRef, useMemo} from 'react';
import {getStaticAssetUrl} from '@/shared/lib/static-asset';
import {Editor} from '@tinymce/tinymce-react';

export function PreAnalysisRichEditor({
  value,
  onChange,
  onFocus,
  height = 160,
  dataField,
}: {
  value: string;
  onChange: (val: string) => void;
  onFocus?: () => void;
  height?: number;
  dataField?: string;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const tinymceSrc = getStaticAssetUrl('tinymce/tinymce.min.js');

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
      value.includes('<ol>')
    ) {
      return value;
    }
    return value
      .split('\n')
      .map(l => (l.trim() ? `<p>${l}</p>` : '<p>&nbsp;</p>'))
      .join('');
  }, []);

  return (
    <div
      ref={wrapperRef}
      id={dataField ? `preana-form-${dataField}` : undefined}
      data-field={dataField}
      className="preana-rich-editor-wrapper crm-rich-editor-wrapper"
      onClick={() => triggerEditorFocus()}
      onFocus={() => triggerEditorFocus()}
      style={{
        borderRadius: '6px',
        overflow: 'hidden',
        border: '1px solid #cbd5e1',
        background: '#ffffff',
        transition: 'all 0.2s ease',
      }}
    >
      <style>{richEditorCss(true)}</style>
      <Editor
        licenseKey="gpl"
        tinymceScriptSrc={tinymceSrc}
        value={value || ''}
        initialValue={initialHtml}
        onEditorChange={newHtml => {
          if (newHtml !== value) {
            onChange(newHtml);
          }
        }}
        init={fullEditorInit({
          height: Math.max(height + 100, 260),
          min_height: 240,
          placeholder: '',
          setup: (editor: any) => {
            let userReady = false;
            editor.on('init', () => {
              setTimeout(() => {
                userReady = true;
              }, 300);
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
          },
          content_style: RICH_EDITOR_CONTENT_STYLE,
          // 1.35 is the default of the editor and the document, so it can be chosen again
          line_height_formats: '1 1.1 1.2 1.3 1.35 1.4 1.5 2',
        })}
      />
    </div>
  );
}
