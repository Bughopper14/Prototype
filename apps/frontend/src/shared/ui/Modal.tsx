/**
 * Generic modal dialog shell.
 *
 * Props:
 *  - title, children, onClose, className: as before (className goes on the dialog box).
 *  - closeOnEscape (default true): Escape calls onClose.
 *  - busy (default false): while true, Escape, backdrop click and the close button do nothing.
 *  - size: 'sm' | 'md' | 'lg' | 'xl' (md = the default width, no extra class).
 *  - variant: 'dialog' (centered, default) | 'drawer' (right side panel).
 *  - backdropClassName: extra class(es) on the backdrop (for example 'deed-drawer-scrim').
 *  - hideHeader: do not render the built in head (the content brings its own, title is still the aria-label).
 *  - bare (default false): omit the default 'modal' / 'modal-scrim' classes so custom modal shells keep their exact CSS.
 * Behaviour: focus moves to the first control on open and returns to the previously focused element on close;
 * Tab stays inside the dialog; the backdrop closes only when mouse down and mouse up are both on the backdrop.
 */
import {X} from 'lucide-react';
import {useEffect, useRef, type CSSProperties, type ReactNode} from 'react';
import {useEscapeKey} from '@/shared/lib/useEscapeKey';
import './modal.css';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';
export type ModalVariant = 'dialog' | 'drawer';

/** The open dialogs, the last one is on top. */
const openBoxes: Array<{current: HTMLElement | null}> = [];

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Modal({
  title,
  children,
  onClose,
  className = '',
  backdropClassName = '',
  closeOnEscape = true,
  busy = false,
  size,
  variant = 'dialog',
  hideHeader = false,
  bare = false,
  style,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
  backdropClassName?: string;
  closeOnEscape?: boolean;
  busy?: boolean;
  size?: ModalSize;
  variant?: ModalVariant;
  hideHeader?: boolean;
  bare?: boolean;
  style?: CSSProperties;
}) {
  const boxRef = useRef<HTMLElement>(null);
  const downOnBackdrop = useRef(false);
  const close = () => {
    if (!busy) onClose();
  };

  useEscapeKey(close, closeOnEscape && !busy);

  // focus the first control on open, give focus back on close
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const box = boxRef.current;
    if (box && !box.contains(document.activeElement)) {
      const first = box.querySelector<HTMLElement>('[autofocus],input:not([disabled]),select:not([disabled]),textarea:not([disabled])') ?? box.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? box).focus({preventScroll: true});
    }
    return () => {
      if (previous && document.contains(previous)) previous.focus({preventScroll: true});
    };
  }, []);

  // Focus lost to the page (something inside the dialog closed and took the focused element with it): the next Tab comes back into the top dialog
  useEffect(() => {
    openBoxes.push(boxRef);
    const onTab = (e: KeyboardEvent) => {
      const box = boxRef.current;
      const active = document.activeElement;
      if (e.key !== 'Tab' || !box || openBoxes[openBoxes.length - 1] !== boxRef) return;
      if (active && active !== document.body) return;
      const items = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => el.offsetParent !== null);
      e.preventDefault();
      (e.shiftKey ? items[items.length - 1] : items[0] ?? box)?.focus();
    };
    document.addEventListener('keydown', onTab);
    return () => {
      document.removeEventListener('keydown', onTab);
      const i = openBoxes.indexOf(boxRef);
      if (i >= 0) openBoxes.splice(i, 1);
    };
  }, []);

  const trapTab = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !boxRef.current) return;
    const items = Array.from(boxRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => el.offsetParent !== null);
    if (!items.length) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const drawer = variant === 'drawer';
  const boxClass = [bare ? '' : 'modal', !bare && drawer ? 'modal-drawer' : '', !bare && size && size !== 'md' ? `modal-size-${size}` : '', className]
    .filter(Boolean)
    .join(' ');
  const scrimClass = [bare ? '' : 'modal-scrim', !bare && drawer ? 'modal-scrim-drawer' : '', backdropClassName].filter(Boolean).join(' ');

  return (
    <div
      className={scrimClass}
      onMouseDown={e => {
        downOnBackdrop.current = e.target === e.currentTarget;
      }}
      onMouseUp={e => {
        if (downOnBackdrop.current && e.target === e.currentTarget) close();
        downOnBackdrop.current = false;
      }}
    >
      <section
        ref={boxRef}
        className={boxClass}
        style={style}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-busy={busy || undefined}
        tabIndex={-1}
        onKeyDown={trapTab}
      >
        {!hideHeader && (
          <div className="modal-head">
            <h2>{title}</h2>
            <button type="button" className="icon-button" onClick={close} disabled={busy} aria-label="Close">
              <X size={20} />
            </button>
          </div>
        )}
        {children}
      </section>
    </div>
  );
}
