import {createContext, useContext, useEffect, useState, type ReactNode} from 'react';
import {useLocation} from 'react-router';
import {ErrorPage} from '../ui/ErrorPage';
import {api, takeSessionReason} from './api';

/** The signed-in user as returned by GET /api/v1/auth/me (the session id is never sent to the browser). */
export type SessionUser = {
  id: string;
  portalUserId: number;
  username: string;
  name: string;
  email: string;
  role: string;
  displayRole: string;
  isAdmin: boolean;
  /** False when the account has no role on the CRM app (portal only). */
  crmAccess: boolean;
  authorities: string[];
  source: 'portal';
};

/** How often the session is asked before the server counts as not answering: the first try and one more (user, 2026-12-17). */
const SESSION_TRIES = 2;

const SessionContext = createContext<SessionUser | null>(null);
let currentSessionUser: SessionUser | null = null;

/** Signed-in user display name for non-React utilities (e.g. printed document footers). */
export function getSessionUserName(): string {
  return currentSessionUser?.name || currentSessionUser?.username || 'System User';
}

/**
 * Gate for every signed-in page (replaces the Next.js middleware + server guard). The API still validates the
 * session cookie on every request; this only decides what to render and where to send signed-out users.
 */
export function RequireSession({children}: {children: ReactNode}) {
  const location = useLocation();
  const [user, setUser] = useState<SessionUser | null>(null);
  /** The server did not answer: that says nothing about the session, so the user is not sent to the login page. */
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    let retryCount = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const checkSession = () => {
      api('/auth/me')
        .then((me: SessionUser | null) => {
          if (!live) return;
          if (!me) {
            const next = location.pathname + location.search;
            window.location.replace(`/login?reason=${takeSessionReason() || 'no-session'}&next=${encodeURIComponent(next)}`);
            return;
          }
          currentSessionUser = me;
          setUser(me);
        })
        .catch((err) => {
          if (!live) return;
          console.warn('Network error checking session:', err);
          if (retryCount < SESSION_TRIES - 1) {
            retryCount++;
            retryTimer = setTimeout(checkSession, 1500);
          } else {
            setError(err);
          }
        });
    };

    checkSession();
    return () => {
      live = false;
      clearTimeout(retryTimer);
    };
    // The session is checked once per page load (and by Try again); the API redirects on expiry afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const retry = () => {
    setError(null);
    setAttempt(n => n + 1);
  };
  // going to another page from the error screen checks again (this gate stays mounted between its routes)
  useEffect(() => {
    if (error) retry();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  if (error) return <ErrorPage error={error} onRetry={retry} />;

  if (!user) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#f8fafc',
          color: '#64748b',
          fontFamily: 'Outfit, sans-serif',
        }}
      >
        <div className="loading-strip" style={{left: 0}} />
        <div
          style={{
            width: '36px',
            height: '36px',
            border: '3px solid #e2e8f0',
            borderTopColor: '#2563eb',
            borderRadius: '50%',
            animation: 'sessionSpin 0.8s linear infinite',
            marginBottom: '16px',
          }}
        />
        <p style={{fontSize: '14px', fontWeight: 500}}>Connecting to the server...</p>
        <style>{`@keyframes sessionSpin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }
  return <SessionContext.Provider value={user}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionUser {
  const user = useContext(SessionContext);
  if (!user) throw new Error('useSession must be used inside <RequireSession>');
  return user;
}

export {usePageTitle} from './page-title';
