/** Reading the QA document chosen or dropped: only the file types of ALLOWED_DOCUMENT_FILE_TYPES (backend .env), the list every other upload uses. */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {useAllowedDocumentFileTypes} from '@/shared/master-data';
import {detectDocumentFileType, documentAcceptAttr, formatDocumentFileTypes} from '@liugong/shared';

export function useQaFilePick() {
  const {setData, scrollToPreviewElement} = usePreAnalysisContext();
  const {notify} = useCrm();
  const allowed = useAllowedDocumentFileTypes();

  const pick = (file?: File | null) => {
    if (!file) return;
    // a dropped file skips the accept filter of the picker: the type is checked here, the server checks the content again on save
    const type = detectDocumentFileType(file.name, file.type);
    if (!type || !allowed.includes(type)) {
      notify(`Only ${formatDocumentFileTypes(allowed)} files are allowed.`, 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = uploadEvt => {
      const base64 = uploadEvt.target?.result as string;
      setData(prev => ({
        ...prev,
        qaDocumentName: file.name,
        qaIlinkComment: file.name,
        qaDocumentFile: base64,
      }));
      scrollToPreviewElement('preana-preview-cell-qaIlinkComment');
    };
    reader.readAsDataURL(file);
  };

  return {accept: documentAcceptAttr(allowed), typesText: formatDocumentFileTypes(allowed), pick};
}
