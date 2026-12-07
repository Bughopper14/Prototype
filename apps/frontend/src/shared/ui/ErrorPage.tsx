/**
 * One screen for every kind of error: a big icon (cross = not found, exclamation = something failed, shield = not allowed),
 * the code, a title and a message that fit the kind, and the buttons that make sense (Try again, Go back, home).
 * The kinds and their texts are in shared/lib/error-pages.ts.
 *
 *   <ErrorPage kind="page-not-found" />                                  a whole page (outside the app shell)
 *   <ErrorPage kind="data-not-found" subject="Application" embedded />    inside a screen
 *   <ErrorPage kind={errorKindOf(err) ?? 'server-error'} reference={errorReferenceOf(err)} onRetry={load} embedded />
 */
import {CircleAlert, CircleX, ShieldAlert, ArrowLeft, Home, RefreshCw} from 'lucide-react';
import {Link, useNavigate} from 'react-router';
import {ERROR_PAGES, type ErrorIcon, type ErrorKind} from '../lib/error-pages';
import './error-page.css';

const ICONS: Record<ErrorIcon, typeof CircleX> = {cross: CircleX, alert: CircleAlert, shield: ShieldAlert};

export function ErrorPage({
  kind,
  subject = 'Record',
  reference,
  onRetry,
  homeHref = '/gallery',
  homeLabel = 'Back to gallery',
  embedded = false,
}: {
  kind: ErrorKind;
  /** For `data-not-found`: what was not found ("Application", "Customer", ...). */
  subject?: string;
  /** A support reference to show (the request id of a failed call). */
  reference?: string;
  /** Shows a "Try again" button for kinds where trying again can help. */
  onRetry?: () => void;
  homeHref?: string;
  homeLabel?: string;
  /** Inside a screen (no full-page background) instead of a whole page. */
  embedded?: boolean;
}) {
  const navigate = useNavigate();
  const spec = ERROR_PAGES[kind];
  const Icon = ICONS[spec.icon];
  const canGoBack = typeof window !== 'undefined' && window.history.length > 1;

  return (
    <div className={`err-page${embedded ? ' embedded' : ''}`} data-tone={spec.tone} role="alert">
      <div className="err-card">
        <span className="err-badge" aria-hidden="true">
          <Icon size={46} strokeWidth={1.75} />
        </span>
        <p className="err-code">{spec.code}</p>
        <h1 className="err-title">{spec.title.replace('{subject}', subject)}</h1>
        <p className="err-message">{spec.message}</p>
        {reference && <span className="err-detail">Reference: {reference}</span>}
        <div className="err-actions">
          {spec.retry && onRetry && (
            <button type="button" className="err-btn primary" onClick={onRetry}>
              <RefreshCw size={16} /> Try again
            </button>
          )}
          {canGoBack && (
            <button type="button" className="err-btn" onClick={() => navigate(-1)}>
              <ArrowLeft size={16} /> Go back
            </button>
          )}
          <Link className={`err-btn${spec.retry && onRetry ? '' : ' primary'}`} to={homeHref}>
            <Home size={16} /> {homeLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
