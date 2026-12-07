/**
 * useAsyncEffect(fn, deps): runs an async function in an effect. fn receives an AbortSignal that is aborted when the deps change
 * or the component unmounts (check signal.aborted before setting state; pass it to fetch if useful). Rejections of an aborted run are ignored,
 * others go to the optional onError. fn may return a cleanup function (sync) which is not supported here: keep it async-only.
 */
import {useEffect} from 'react';

export function useAsyncEffect(fn: (signal: AbortSignal) => Promise<void>, deps: React.DependencyList, onError?: (e: unknown) => void) {
  useEffect(() => {
    const controller = new AbortController();
    fn(controller.signal).catch(e => {
      if (!controller.signal.aborted) onError?.(e);
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
