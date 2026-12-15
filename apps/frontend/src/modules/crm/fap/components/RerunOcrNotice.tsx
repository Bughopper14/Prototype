/**
 * Shown while the data was changed after the signed FAP or Pre-analysis was uploaded: the file is compared with the data frozen at the upload, so only a
 * new upload compares with the current data. While the file is in approval it cannot be replaced, so the text says what has to happen first.
 */
import {AlertTriangle} from 'lucide-react';

export function RerunOcrNotice({documentName, inApproval}: {documentName: string; inApproval: boolean}) {
  return (
    <div className="fap-r2-banner warn">
      <div className="fap-r2-banner-left">
        <AlertTriangle size={16} style={{flexShrink: 0}} />
        <span>
          <strong>The form data changed after this file was uploaded.</strong>{' '}
          {inApproval
            ? `This file is in approval, so it cannot be replaced yet. Ask the approver to reject it, then upload the newly signed ${documentName}.`
            : `The results below compare the file with the data from the upload and may be out of date. Upload the signed ${documentName} again to compare with the current data.`}
        </span>
      </div>
    </div>
  );
}
