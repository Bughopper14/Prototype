/**
 * One TinyMCE configuration for every rich-text editor (FAP form editor, Pre-Analysis editor, remarks editor).
 *  - fullEditorInit(overrides): the full editor (menubar, floating toolbar, image dialog, data URL images); overrides win.
 *  - remarksEditorInit(overrides): the small remarks editor (plugins and one row toolbar); overrides win.
 * Toolbar buttons and CSS of the toolbar live in ./editor-css.ts. The editors keep only what is theirs (height, setup, content_style).
 */
import {CRM_EDITOR_TOOLBAR, CRM_EDITOR_TOOLBAR_GROUPS} from '@/shared/ui/rich-editor/editor-css';

/** File picker of the image dialog: reads the chosen image as a data URL. */
export const pickImageFile = (callback: (url: string, meta?: any) => void) => {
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
};

/** Pasted / dropped images are kept inside the text as data URLs. */
export const imageUploadHandler = (blobInfo: any): Promise<string> =>
  new Promise<string>((resolve, reject) => {
    try {
      const base64 = 'data:' + blobInfo.blob().type + ';base64,' + blobInfo.base64();
      resolve(base64);
    } catch (e: any) {
      reject(e?.message || 'Failed to upload image');
    }
  });

const FULL_MENU = {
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
};

export const FULL_MENUBAR = 'file edit insert view format table tools';

const FULL_PLUGINS = [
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
];

export function fullEditorInit(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    menubar: FULL_MENUBAR,
    menu: FULL_MENU,
    block_formats:
      'Paragraph=p; Heading 1=h1; Heading 2=h2; Heading 3=h3; Heading 4=h4; Heading 5=h5; Preformatted=pre; Blockquote=blockquote',
    branding: false,
    elementpath: false,
    toolbar_mode: 'floating',
    plugins: FULL_PLUGINS,
    toolbar: CRM_EDITOR_TOOLBAR,
    toolbar_groups: CRM_EDITOR_TOOLBAR_GROUPS,
    image_title: true,
    automatic_uploads: true,
    file_picker_types: 'image',
    file_picker_callback: pickImageFile,
    paste_data_images: true,
    images_upload_handler: imageUploadHandler,
    ...overrides,
  };
}

export function remarksEditorInit(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    menubar: false,
    plugins: [
      'advlist',
      'autolink',
      'lists',
      'link',
      'charmap',
      'searchreplace',
      'visualblocks',
      'code',
      'fullscreen',
      'insertdatetime',
      'table',
      'help',
      'wordcount',
    ],
    toolbar:
      'undo redo | blocks | bold italic underline forecolor | alignleft aligncenter alignright alignjustify | bullist numlist outdent indent | removeformat | help',
    branding: false,
    promotion: false,
    statusbar: true,
    ...overrides,
  };
}
