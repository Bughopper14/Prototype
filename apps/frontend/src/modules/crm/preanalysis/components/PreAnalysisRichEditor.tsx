/** TinyMCE editor used by every rich-text field of the Pre-Analysis form. */
import {keyOfDataField} from '@/shared/lib/data-field';
import {RICH_EDITOR_CONTENT_STYLE} from '@/modules/crm/preanalysis/lib/rich-editor';
import {richEditorCss} from '@/shared/ui/rich-editor/editor-css';
import {fullEditorInit} from '@/shared/ui/rich-editor/editor-config';
import {useRef, useMemo} from 'react';
import {getStaticAssetUrl} from '@/shared/lib/static-asset';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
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
  /** data-field: the field code (form.section.field), or a screen name for a part with no code. */
  dataField?: string;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  // a locked form (submitted, approved) is read-only: the editor sits in its own frame, so the fieldset of the form does not reach it
  const {locked} = usePreAnalysisContext();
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
      id={dataField ? `preana-form-${keyOfDataField(dataField)}` : undefined}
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
        disabled={locked}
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
        })}
      />
    </div>
  );
}
