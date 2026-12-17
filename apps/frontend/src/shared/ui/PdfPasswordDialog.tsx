/**
 * Asks the password of a password-protected PDF (the signed FAP and Pre-analysis, user 2026-12-16): the file is stored as it was uploaded, so its
 * password is asked again for every upload and every Re-scan OCR. `ask(fileName, attempt)` opens the dialog; Unlock calls `attempt(password)`.
 * A wrong password (PDF_PASSWORD_WRONG) keeps the dialog open with a red message; any other error closes it and is thrown to the caller.
 * Resolves with what `attempt` returned, or null when the user cancels. The password is kept nowhere.
 */
import {ERROR_CODES} from '@liugong/shared';
import {Modal} from '@/shared/ui/Modal';
import {Lock} from 'lucide-react';
import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import './pdf-password.css';

export type AskPdfPassword = <T>(fileName: string, attempt: (password: string) => Promise<T>) => Promise<T | null>;

/** True when the API refused because the PDF needs its password (the caller then asks for it). */
export const needsPdfPassword = (e: any) => e?.code === ERROR_CODES.PDF_PASSWORD_REQUIRED;

/**
 * Sends a request that may meet a password-protected PDF: `send()` first (or the dialog first when the file is known to have a password), and when
 * the server answers PDF_PASSWORD_REQUIRED the dialog asks and `send(password)` is tried. Null: the user cancelled.
 */
export async function withPdfPassword<T>(ask: AskPdfPassword, fileName: string, send: (password?: string) => Promise<T>, knownProtected = false): Promise<T | null> {
  if (knownProtected) return ask(fileName, password => send(password));
  try {
    return await send();
  } catch (e) {
    if (!needsPdfPassword(e)) throw e;
    return ask(fileName, password => send(password));
  }
}

type Pending ={fileName: string; attempt: (password: string) => Promise<unknown>; resolve: (v: unknown) => void; reject: (e: unknown) => void};

export function usePdfPassword(): [AskPdfPassword, ReactNode] {
  const [pending, setPending] = useState<Pending | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingRef = useRef<Pending | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const ask = useCallback(
    (<T,>(fileName: string, attempt: (password: string) => Promise<T>) =>
      new Promise<T | null>((resolve, reject) => {
        pendingRef.current?.resolve(null);
        const next = {fileName, attempt, resolve: resolve as (v: unknown) => void, reject};
        pendingRef.current = next;
        setPassword('');
        setError('');
        setBusy(false);
        setPending(next);
      })) as AskPdfPassword,
    [],
  );
  useEffect(
    () => () => {
      pendingRef.current?.resolve(null);
      pendingRef.current = null;
    },
    [],
  );

  const close = () => {
    pendingRef.current = null;
    setPending(null);
    setPassword('');
    setError('');
    setBusy(false);
  };

  async function unlock() {
    const current = pendingRef.current;
    if (!current || busy) return;
    if (!password) {
      setError('Enter the password of the PDF.');
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await current.attempt(password);
      if (pendingRef.current !== current) return;
      close();
      current.resolve(result);
    } catch (e: any) {
      if (pendingRef.current !== current) return;
      if (e?.code === ERROR_CODES.PDF_PASSWORD_WRONG) {
        setBusy(false);
        setError(e?.message || 'The password is wrong. Try again.');
        setPassword('');
        inputRef.current?.focus();
        return;
      }
      close();
      current.reject(e);
    }
  }

  const element = pending ? (
    <Modal
      title="Password required"
      onClose={() => {
        const current = pendingRef.current;
        close();
        current?.resolve(null);
      }}
      busy={busy}
      className="wf-confirm-modal pdf-password-modal"
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          void unlock();
        }}
      >
        <div className="wf-confirm">
          <span className="wf-confirm-icon">
            <Lock size={22} />
          </span>
          <div className="pdf-password-body">
            <p>
              <strong>{pending.fileName}</strong> is protected with a password. Enter it to open the file.
            </p>
            <label className="pdf-password-label" htmlFor="pdf-password-input">
              Password
            </label>
            <input
              id="pdf-password-input"
              ref={inputRef}
              type="password"
              className={`pdf-password-input${error ? ' input-validation-error' : ''}`}
              value={password}
              autoFocus
              autoComplete="off"
              disabled={busy}
              onChange={e => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
            />
            {error && <div className="pdf-password-error">{error}</div>}
          </div>
        </div>
        <div className="wf-confirm-actions">
          <button
            type="button"
            className="wf-btn"
            disabled={busy}
            onClick={() => {
              const current = pendingRef.current;
              close();
              current?.resolve(null);
            }}
          >
            Cancel
          </button>
          <button type="submit" className="wf-btn primary" disabled={busy}>
            {busy ? 'Opening...' : 'Unlock'}
          </button>
        </div>
      </form>
    </Modal>
  ) : null;
  return [ask, element];
}
