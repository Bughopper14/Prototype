/** The URL of a stored checklist file: its storage path (`crm/<application number>/<file name>`) under /documents. */
export const storedFileUrl = (file?: {storagePath?: string | null} | null) => {
  if (!file?.storagePath) return '';
  const clean = String(file.storagePath).replace(/^documents[\\/]+/i, '');
  return `/documents/${clean}`;
};
