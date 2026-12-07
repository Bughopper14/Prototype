/**
 * useClickOutside(refs, onOutside, enabled = true): calls onOutside when a mouse down or touch start happens outside every given element.
 * refs: one RefObject or an array of RefObjects (for example a button and its popover). The latest callback is always used.
 */
import {useEffect, useRef, type RefObject} from 'react';

export function useClickOutside(
  refs: RefObject<HTMLElement | null> | RefObject<HTMLElement | null>[],
  onOutside: (e: MouseEvent | TouchEvent) => void,
  enabled = true,
) {
  const cb = useRef(onOutside);
  cb.current = onOutside;
  const list = useRef(refs);
  list.current = refs;
  useEffect(() => {
    if (!enabled) return;
    const handle = (e: MouseEvent | TouchEvent) => {
      const all = Array.isArray(list.current) ? list.current : [list.current];
      const target = e.target as Node | null;
      if (all.some(r => r.current && target && r.current.contains(target))) return;
      cb.current(e);
    };
    document.addEventListener('mousedown', handle);
    document.addEventListener('touchstart', handle);
    return () => {
      document.removeEventListener('mousedown', handle);
      document.removeEventListener('touchstart', handle);
    };
  }, [enabled]);
}
