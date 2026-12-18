import {FapRichTextEditor} from '@/modules/crm/fap/components/FapRichTextEditor';
import {useState} from 'react';

export function FapRemarksTinyMCE({
  initialContent,
  disabled,
  onChange,
}: {
  initialContent: string;
  disabled?: boolean;
  onChange: (html: string) => void;
}) {
  // The editor is controlled: it must get what was typed back, or it puts the old text back on every key. Not synced from the parent after the
  // start (the caller keys this per file and read-only state).
  const [html, setHtml] = useState(() => initialContent);

  return (
    <div className="legal-tinymce-wrapper" style={{width: '100%'}}>
      <FapRichTextEditor
        value={html}
        onChange={next => {
          setHtml(next);
          onChange(next);
        }}
        disabled={disabled}
        showMenubar={false}
        height={220}
      />
    </div>
  );
}
