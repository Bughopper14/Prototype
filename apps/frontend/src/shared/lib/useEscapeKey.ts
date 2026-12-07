/**
 * useEscapeKey(handler, enabled = true): calls handler when Escape is pressed anywhere (keydown on window). The latest handler is always used.
 * Handlers are stacked: only the one enabled last (the top dialog) reacts, so Escape closes one dialog at a time.
 */
import {useEffect, useRef} from 'react';

const stack: Array<{current: (e: KeyboardEvent) => void}> = [];

export function useEscapeKey(handler: (e: KeyboardEvent) => void, enabled = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled) return;
    stack.push(ref);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stack[stack.length - 1] === ref) ref.current(e);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      const i = stack.indexOf(ref);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [enabled]);
}
