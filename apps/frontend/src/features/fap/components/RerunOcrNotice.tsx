/** Shown while the data was changed after the signed FAP was uploaded: the file is compared with the data frozen at the upload, so only a new upload compares with the current data. */
import {AlertTriangle} from 'lucide-react';

export function RerunOcrNotice() {
  return (
    <div className="fap-r2-banner warn">
      <div className="fap-r2-banner-left">
        <AlertTriangle size={16} style={{flexShrink: 0}} />
        <span>
          <strong>The form data changed after this file was uploaded.</strong> The results below compare the file with the data
          from the upload and may be out of date. Upload the signed FAP again to compare with the current data.
        </span>
      </div>
    </div>
  );
}
