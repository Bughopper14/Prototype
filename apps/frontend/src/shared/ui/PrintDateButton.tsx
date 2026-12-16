/** Compact ribbon control next to Print for overriding the date shown in FAP / Pre-Analysis print footers. */
import {hasAuthority} from '@/shared/lib/auth';
import {getSessionUserName, useSession} from '@/shared/lib/session';
import {setPrintDateIso, usePrintDate} from '@/shared/lib/print-date';
import {useClickOutside} from '@/shared/lib/useClickOutside';
import {useEscapeKey} from '@/shared/lib/useEscapeKey';
import {Calendar} from 'lucide-react';
import {useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

export function PrintDateButton() {
  const user = useSession();
  if (!hasAuthority(user, 'CRM_CHANGE_FOOTER_DATE')) return null;
  return <PrintDateButtonControl />;
}

function PrintDateButtonControl() {
  const {iso, label, isCustom} = usePrintDate();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{top: number; left: number} | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useClickOutside([btnRef, popRef], () => setOpen(false), open);
  useEscapeKey(() => setOpen(false), open);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) {
      setPos(null);
      return;
    }
    const update = () => {
      const rect = btnRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = 276;
      const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12));
      setPos({top: rect.bottom + 6, left});
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`excel-change-date-btn ${isCustom ? 'is-custom' : ''}`}
        onClick={() => setOpen(v => !v)}
        title={`Print footer date: ${label}${isCustom ? ' (custom)' : ' (today)'}`}
      >
        <Calendar size={13} />
        <span>{isCustom ? `Date: ${label}` : 'Change date'}</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={popRef}
            className="excel-print-date-popover"
            role="dialog"
            aria-label="Change print footer date"
            style={pos ? {top: pos.top, left: pos.left} : {visibility: 'hidden'}}
          >
            <div className="excel-print-date-title">Print Footer Date</div>
            <label className="excel-print-date-field">
              <span>Date on printout footer</span>
              <input
                type="date"
                value={iso}
                onChange={e => setPrintDateIso(e.target.value)}
              />
            </label>
            <div className="excel-print-date-preview">
              Printed by system, by {getSessionUserName()}, on <strong>{label}</strong>
            </div>
            <div className="excel-print-date-actions">
              <button
                type="button"
                className="excel-print-date-reset"
                onClick={() => setPrintDateIso('')}
                disabled={!isCustom}
              >
                Use today
              </button>
              <button
                type="button"
                className="excel-print-date-done"
                onClick={() => setOpen(false)}
              >
                Done
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
