/** Rich-text editor for deed remarks (the FAP form editor, with menubar). */
import {FapRichTextEditor} from '@/modules/crm/fap/components/FapRichTextEditor';

export function DeedRemarksTinyMCE({
  initialContent,
  disabled,
  onChange,
}: {
  initialContent: string;
  disabled: boolean;
  onChange: (html: string) => void;
}) {
  return (
    <div className="legal-tinymce-wrapper">
      <FapRichTextEditor
        value={initialContent}
        onChange={onChange}
        disabled={disabled}
        showMenubar
        height={260}
      />
    </div>
  );
}
