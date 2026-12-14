/** A confirmation dialog in the page (instead of the browser's own box). `ask` resolves true on confirm, false on cancel. */
import {Modal} from '@/shared/ui/Modal';
import {AlertTriangle, Power, PowerOff, Trash2} from 'lucide-react';
import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';

export type ConfirmAsk = {
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'default' | 'danger';
  icon?: 'power' | 'off' | 'warn' | 'trash';
};

export function useConfirm(): [(a: ConfirmAsk) => Promise<boolean>, ReactNode] {
  const [ask, setAsk] = useState<ConfirmAsk | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const open = useCallback(
    (a: ConfirmAsk) =>
      new Promise<boolean>(resolve => {
        resolver.current?.(false);
        resolver.current = resolve;
        setAsk(a);
      }),
    [],
  );
  useEffect(
    () => () => {
      resolver.current?.(false);
      resolver.current = null;
    },
    [],
  );
  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setAsk(null);
  };
  const Icon = ask?.icon === 'power' ? Power : ask?.icon === 'off' ? PowerOff : ask?.icon === 'trash' ? Trash2 : AlertTriangle;
  const element = ask ? (
    <Modal title={ask.title} onClose={() => close(false)} className="wf-confirm-modal">
      <div className="wf-confirm">
        <span className={`wf-confirm-icon ${ask.tone === 'danger' ? 'danger' : ''}`}>
          <Icon size={22} />
        </span>
        <p>{ask.message}</p>
      </div>
      <div className="wf-confirm-actions">
        <button type="button" className="wf-btn" onClick={() => close(false)}>
          Cancel
        </button>
        <button type="button" className={`wf-btn ${ask.tone === 'danger' ? 'danger' : 'primary'}`} autoFocus onClick={() => close(true)}>
          {ask.confirmLabel || 'Confirm'}
        </button>
      </div>
    </Modal>
  ) : null;
  return [open, element];
}
