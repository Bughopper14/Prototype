/** useOwnedObjectUrl(): track(file) makes a blob: URL for a picked file and revokes the one it made before; the last one is revoked on unmount. */
import {useCallback, useEffect, useRef} from 'react';

export function useOwnedObjectUrl(): (file: Blob) => string {
  const current = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (current.current) URL.revokeObjectURL(current.current);
      current.current = null;
    },
    [],
  );
  return useCallback((file: Blob) => {
    if (current.current) URL.revokeObjectURL(current.current);
    current.current = URL.createObjectURL(file);
    return current.current;
  }, []);
}
