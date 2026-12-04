/** Settings of the TinyMCE editor used by the Pre-Analysis form: image picker, upload handler and iframe content style (toolbar CSS lives in shared/ui/rich-editor/editor-css.ts). */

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

/** Look of the text inside the editor frame. */
export const RICH_EDITOR_CONTENT_STYLE = `
            body { 
              font-family: 'Outfit', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; 
              font-size: 13px; 
              line-height: 1.5; 
              color: #0f172a; 
              padding: 8px 12px; 
            }
            h1, h2, h3, h4, h5 {
              color: #1e3a8a;
              margin: 8px 0 4px 0;
              font-weight: 700;
            }
            h1 { font-size: 1.35rem; }
            h2 { font-size: 1.2rem; }
            h3 { font-size: 1.05rem; }
            h4 { font-size: 0.95rem; }
            ol, ul {
              margin: 0 0 6px 0;
              padding-left: 20px;
            }
            li {
              margin-bottom: 3px;
              line-height: 1.5;
            }
            p {
              margin: 0 0 5px 0;
            }
            img {
              max-width: 100%;
              height: auto;
              border-radius: 4px;
              display: block;
              margin: 8px auto;
            }
            table {
              border-collapse: collapse;
              width: 100%;
              margin: 6px 0;
            }
            table td, table th {
              border: 1px solid #cbd5e1;
              padding: 4px 6px;
            }
          `;
