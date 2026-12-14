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
  const [initialValue] = useState(() => initialContent);

  return (
    <div className="legal-tinymce-wrapper" style={{width: '100%'}}>
      <FapRichTextEditor
        value={initialValue}
        onChange={onChange}
        disabled={disabled}
        showMenubar={false}
        height={220}
      />
    </div>
  );
}
