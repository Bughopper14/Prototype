/** Small building blocks of the workflow pages: the dialog box, the right drawer and the "…" menu. */
import {MoreHorizontal, X} from 'lucide-react';
import {useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';

function useEscape(onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
}

export function Dialog({
  title,
  subtitle,
  icon,
  onClose,
  children,
  actions,
  wide,
}: {
  title: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  actions: ReactNode;
  wide?: boolean;
}) {
  useEscape(onClose);
  return (
    <div className="modal-scrim" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <section className={`modal wfm wfm-dialog ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="wfm-dialog-head">
          {icon}
          <div className="wfm-dialog-title">
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="wfm-x" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="wfm-dialog-body">{children}</div>
        <div className="wfm-dialog-foot">{actions}</div>
      </section>
    </div>
  );
}

export function Drawer({
  title,
  subtitle,
  tools,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  tools?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  useEscape(onClose);
  return (
    <div className="wfm-drawer-scrim" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <aside className="wfm wfm-drawer" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <div className="wfm-drawer-headrow">
            <div>
              <h2>{title}</h2>
              <p>{subtitle}</p>
            </div>
            <button type="button" className="wfm-x" onClick={onClose} aria-label="Close">
              <X size={20} />
            </button>
          </div>
          {tools && <div className="wfm-drawer-tools">{tools}</div>}
        </header>
        <div className="wfm-drawer-body">{children}</div>
      </aside>
    </div>
  );
}

export type MenuItem = {label: string; onClick: () => void; tone?: 'primary' | 'danger'; heading?: string; disabled?: boolean};

/** A "…" button with its list. The list is fixed to the window, so a table or card never cuts it off. */
export function Menu({items, label}: {items: MenuItem[]; label: string}) {
  const [at, setAt] = useState<{top: number; left: number} | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const away = (e: MouseEvent) => !list.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [at]);
  // opens below the button, or above it when there is no room below
  useLayoutEffect(() => {
    const box = list.current?.getBoundingClientRect();
    const from = button.current?.getBoundingClientRect();
    if (at && box && from && box.bottom > window.innerHeight - 8 && from.top - box.height - 4 > 8 && at.top > from.top) {
      setAt({...at, top: from.top - box.height - 4});
    }
  }, [at]);
  if (!items.length) return null;
  return (
    <>
      <button
        ref={button}
        type="button"
        className="wfm-more"
        aria-haspopup="menu"
        aria-expanded={!!at}
        aria-label={label}
        onClick={e => {
          e.stopPropagation();
          if (at) return setAt(null);
          const r = button.current!.getBoundingClientRect();
          setAt({top: r.bottom + 4, left: Math.max(8, r.right - 220)});
        }}
      >
        <MoreHorizontal size={18} />
      </button>
      {at && (
        <div ref={list} className="wfm wfm-menu" role="menu" style={at}>
          {items.map(i => (
            <div key={`${i.heading ?? ''}${i.label}`}>
              {i.heading && <span className="wfm-menu-title">{i.heading}</span>}
              <button
                type="button"
                role="menuitem"
                className={i.tone ?? ''}
                disabled={i.disabled}
                onClick={e => {
                  e.stopPropagation();
                  setAt(null);
                  i.onClick();
                }}
              >
                {i.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
