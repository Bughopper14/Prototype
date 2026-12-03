/** Shown while the data was changed after the last OCR scan: new differences are only found by scanning again. */
import {AlertTriangle} from 'lucide-react';

export function RerunOcrNotice() {
  return (
    <div className="fap-r2-banner warn">
      <div className="fap-r2-banner-left">
        <AlertTriangle size={16} style={{flexShrink: 0}} />
        <span>
          <strong>The form data changed after the last OCR scan.</strong> The results below may be out of date.
          Click Re-scan OCR to compare again before approving.
        </span>
      </div>
    </div>
  );
}
