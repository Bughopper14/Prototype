/** One field that picks a month and a year together: year arrows, a grid of months, Clear and This month. */
import {PROJECT_MONTHS} from '@liugong/shared';
import {Calendar, ChevronLeft, ChevronRight} from 'lucide-react';
import {useEffect, useLayoutEffect, useRef, useState, type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import './month-year-picker.css';

const PANEL_HEIGHT = 232;
const PANEL_WIDTH = 248;

export function MonthYearPicker({
  month,
  year,
  onChange,
  onFocus,
  label,
}: {
  /** '1' to '12', '' when empty. */
  month: string;
  year: string;
  /** Both values together; both '' when cleared. */
  onChange: (month: string, year: string) => void;
  onFocus?: () => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const monthName = PROJECT_MONTHS[Number(month) - 1];
  const text = year ? `${monthName ? `${monthName} ` : ''}${year}` : '';

  const place = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const openUp = window.innerHeight - rect.bottom < PANEL_HEIGHT && rect.top > PANEL_HEIGHT;
    setPanelStyle({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - PANEL_WIDTH - 8)),
      width: PANEL_WIDTH,
      ...(openUp ? {bottom: window.innerHeight - rect.top + 4} : {top: rect.bottom + 4}),
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    setViewYear(Number(year) || new Date().getFullYear());
    place();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  const pick = (nextMonth: string, nextYear: string) => {
    onChange(nextMonth, nextYear);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className="myp-trigger"
        aria-label={text ? `${label}: ${text}` : label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        onFocus={onFocus}
      >
        <span className={text ? '' : 'myp-placeholder'}>{text || 'Select month and year'}</span>
        <Calendar size={14} />
      </button>
      {open &&
        createPortal(
          <div ref={panelRef} className="myp-panel" style={panelStyle} role="dialog" aria-label={label}>
            <div className="myp-head">
              <button type="button" className="myp-nav" aria-label="Previous year" onClick={() => setViewYear(y => y - 1)}>
                <ChevronLeft size={16} />
              </button>
              <span>{viewYear}</span>
              <button type="button" className="myp-nav" aria-label="Next year" onClick={() => setViewYear(y => y + 1)}>
                <ChevronRight size={16} />
              </button>
            </div>
            <div className="myp-grid">
              {PROJECT_MONTHS.map((name, i) => {
                const selected = String(viewYear) === year && String(i + 1) === month;
                return (
                  <button
                    type="button"
                    key={name}
                    className={`myp-month${selected ? ' selected' : ''}`}
                    aria-pressed={selected}
                    aria-label={`${name} ${viewYear}`}
                    onClick={() => pick(String(i + 1), String(viewYear))}
                  >
                    {name.slice(0, 3)}
                  </button>
                );
              })}
            </div>
            <div className="myp-foot">
              <button type="button" onClick={() => pick('', '')}>Clear</button>
              <button type="button" onClick={() => pick(String(new Date().getMonth() + 1), String(new Date().getFullYear()))}>This month</button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
