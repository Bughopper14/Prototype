/**
 * useClickOutside(refs, onOutside, enabled = true): calls onOutside when a mouse down, touch start, or focus move happens outside every given element.
 * refs: one RefObject or an array of RefObjects (for example a button and its popover). The latest callback is always used.
 */
import {useEffect, useId, useRef, type RefObject} from 'react';

const POPOVER_OPEN_EVENT = 'crm:popover-open';

export function useClickOutside(
  refs: RefObject<HTMLElement | null> | RefObject<HTMLElement | null>[],
  onOutside: (e: MouseEvent | TouchEvent | FocusEvent) => void,
  enabled = true,
) {
  const cb = useRef(onOutside);
  cb.current = onOutside;
  const list = useRef(refs);
  list.current = refs;
  useEffect(() => {
    if (!enabled) return;
    const handle = (e: MouseEvent | TouchEvent | FocusEvent) => {
      const all = Array.isArray(list.current) ? list.current : [list.current];
      const target = e.target as Node | null;
      if (all.some(r => r.current && target && r.current.contains(target))) return;
      cb.current(e);
    };
    document.addEventListener('mousedown', handle);
    document.addEventListener('touchstart', handle);
    document.addEventListener('focusin', handle, true);
    return () => {
      document.removeEventListener('mousedown', handle);
      document.removeEventListener('touchstart', handle);
      document.removeEventListener('focusin', handle, true);
    };
  }, [enabled]);
}

/** Ensures only one dropdown/filter popover using this hook stays open at a time. */
export function useExclusivePopover(open: boolean, onClose: () => void) {
  const id = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new CustomEvent(POPOVER_OPEN_EVENT, {detail: id}));
    const onOtherOpen = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== id) {
        closeRef.current();
      }
    };
    window.addEventListener(POPOVER_OPEN_EVENT, onOtherOpen);
    return () => window.removeEventListener(POPOVER_OPEN_EVENT, onOtherOpen);
  }, [open, id]);
}
