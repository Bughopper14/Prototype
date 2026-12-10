/** Reading the QA document chosen or dropped: only the file types of ALLOWED_DOCUMENT_FILE_TYPES (backend .env), the list every other upload uses.
 * A refused file gives `error`, shown in red right under the upload (no toast). */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {useAllowedDocumentFileTypes, useMaxDocumentFileSizeMb} from '@/shared/master-data';
import {detectDocumentFileType, documentAcceptAttr, formatDocumentFileTypes} from '@liugong/shared';
import {useState} from 'react';

export function useQaFilePick() {
  const {setData, scrollToPreviewElement} = usePreAnalysisContext();
  const [error, setError] = useState('');
  const allowed = useAllowedDocumentFileTypes();
  const maxMb = useMaxDocumentFileSizeMb();

  const pick = (file?: File | null) => {
    if (!file) return;
    // a dropped file skips the accept filter of the picker: the type is checked here, the server checks the content again on save
    const type = detectDocumentFileType(file.name, file.type);
    if (!type || !allowed.includes(type)) {
      setError(`${file.name} was not attached: only ${formatDocumentFileTypes(allowed)} files are allowed.`);
      return;
    }
    if (file.size > Math.round(maxMb * 1024 * 1024)) {
      setError(`${file.name} was not attached: maximum file size is ${maxMb} MB.`);
      return;
    }
    setError('');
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

  return {accept: documentAcceptAttr(allowed), typesText: formatDocumentFileTypes(allowed), pick, error};
}
