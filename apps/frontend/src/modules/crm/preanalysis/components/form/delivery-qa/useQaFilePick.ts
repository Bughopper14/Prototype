/** Reading the QA document chosen or dropped: the file types of the QA field's file-type business rule (else the default rule) and the
 * upload size limit. A refused file gives `error`, shown in red right under the upload (no toast). */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {useUploadRules} from '@/shared/master-data';
import {UPLOAD_DOCUMENT} from '@liugong/shared';
import {useState} from 'react';

export function useQaFilePick() {
  const {setData, scrollToPreviewElement} = usePreAnalysisContext();
  const [error, setError] = useState('');
  const upload = useUploadRules(UPLOAD_DOCUMENT.QA_DOCUMENT);

  const pick = (file?: File | null) => {
    if (!file) return;
    // a dropped file skips the accept filter of the picker: type and size are checked here, the server checks the content again on save
    const refused = upload.check(file);
    if (refused) {
      setError(refused);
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

  return {accept: upload.accept, typesText: upload.hint, pick, error};
}
