/**
 * The one date field of the app: it always shows DD/MM/YYYY, whatever the language of the browser (the browser's own date box
 * follows the browser language, so an English (US) browser showed 01 October as 10/01). The value going in and out stays ISO
 * YYYY-MM-DD, as before. The calendar button opens the browser's own calendar.
 */
import {Calendar} from 'lucide-react';
import {normalizeBirthDate} from '@/shared/lib/dates';
import {useEffect, useId, useRef, useState, type CSSProperties, type InputHTMLAttributes} from 'react';

/** "1989-10-01" -> "01/10/1989"; anything that is not an ISO date -> "". */
export function isoToDisplayDate(iso?: string | null): string {
  const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** "01/10/1989" -> "1989-10-01" when it is a real calendar day, else "". */
function displayToIso(text: string): string {
  const m = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  const [, d, mo, y] = m;
  const day = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  const real = day.getUTCFullYear() === Number(y) && day.getUTCMonth() === Number(mo) - 1 && day.getUTCDate() === Number(d);
  return real ? `${y}-${mo}-${d}` : '';
}

/** Digits typed so far, with the slashes put in: "011019" -> "01/10/19". */
function maskDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

type DateInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange'> & {
  /** ISO YYYY-MM-DD, or empty. */
  value: string | null | undefined;
  /** Called with ISO YYYY-MM-DD for a complete real date, or "" when the field is cleared. */
  onValueChange: (iso: string) => void;
  wrapperStyle?: CSSProperties;
};

export function DateInput({value, onValueChange, wrapperStyle, style, disabled, readOnly, min, max, placeholder, onBlur, onPaste, ...rest}: DateInputProps) {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(String(value || '').trim()) ? String(value).trim() : '';
  const [text, setText] = useState(() => isoToDisplayDate(iso));
  const pickerRef = useRef<HTMLInputElement>(null);
  // a stable id and name for every date box, unless the caller gave them
  const autoId = useId();
  const inputId = rest.id ?? `date-${autoId}`;
  const inputName = rest.name ?? inputId;

  // a new value from outside (OCR, reset, another field) replaces what is shown, unless it is what is being typed
  useEffect(() => {
    if (displayToIso(text) !== iso) setText(isoToDisplayDate(iso));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso]);

  const take = (next: string) => {
    setText(next);
    if (!next) {
      if (iso) onValueChange('');
      return;
    }
    const nextIso = displayToIso(next);
    if (nextIso && nextIso !== iso) onValueChange(nextIso);
  };

  const openCalendar = () => {
    const picker = pickerRef.current as (HTMLInputElement & {showPicker?: () => void}) | null;
    if (!picker) return;
    try {
      if (picker.showPicker) picker.showPicker();
      else picker.click();
    } catch {
      picker.click();
    }
  };

  const canEdit = !disabled && !readOnly;
  return (
    <span style={{position: 'relative', display: 'block', width: (style?.width as any) ?? '100%', ...wrapperStyle}}>
      <input
        {...rest}
        id={inputId}
        name={inputName}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder ?? 'DD/MM/YYYY'}
        disabled={disabled}
        readOnly={readOnly}
        value={text}
        maxLength={10}
        style={{...style, width: '100%', paddingRight: 30, boxSizing: 'border-box'}}
        onChange={e => take(maskDigits(e.target.value))}
        onPaste={e => {
          onPaste?.(e);
          // a whole date pasted in another form ("1989-10-01", "1 Oktober 1989") is read as that date
          const pastedIso = normalizeBirthDate(e.clipboardData.getData('text'));
          if (pastedIso) {
            e.preventDefault();
            take(isoToDisplayDate(pastedIso));
          }
        }}
        onBlur={e => {
          // a half-typed or impossible date goes back to the saved one
          if (text && !displayToIso(text)) setText(isoToDisplayDate(iso));
          // an emptied box whose value was kept (the caller did not take the empty value) shows that value again
          else if (!text && iso) setText(isoToDisplayDate(iso));
          onBlur?.(e);
        }}
      />
      {canEdit && (
        <button
          type="button"
          tabIndex={-1}
          data-edit-only
          aria-label="Open calendar"
          title="Open calendar"
          onClick={openCalendar}
          style={{
            position: 'absolute',
            right: 6,
            top: '50%',
            transform: 'translateY(-50%)',
            border: 'none',
            background: 'transparent',
            padding: 2,
            cursor: 'pointer',
            color: '#475569',
            display: 'inline-flex',
          }}
        >
          <Calendar size={15} />
        </button>
      )}
      {/* the browser's own calendar, opened by the button; it is never seen as a field */}
      <input
        ref={pickerRef}
        id={`${inputId}-picker`}
        name={`${inputName}-picker`}
        aria-label="Calendar date"
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={iso}
        min={min}
        max={max}
        onChange={e => take(isoToDisplayDate(e.target.value))}
        style={{position: 'absolute', right: 0, bottom: 0, width: 1, height: 1, opacity: 0, pointerEvents: 'none', border: 0, padding: 0}}
      />
    </span>
  );
}
