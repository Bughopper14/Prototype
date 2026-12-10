/**
 * One screen for every kind of error, split in two: a navy panel on the left (icon tile, orange bar, the code large and half cut off at the
 * bottom) and the title, message and buttons on the right (Try again, home).
 * The kinds and their texts are in shared/lib/error-pages.ts.
 *
 *   <ErrorPage kind="page-not-found" />                                  a whole page (outside the app shell)
 *   <ErrorPage kind="data-not-found" subject="Application" embedded />    inside a screen
 *   <ErrorPage kind={errorKindOf(err) ?? 'server-error'} reference={errorReferenceOf(err)} onRetry={load} embedded />
 */
import {Clock, FileX, Lock, Search, TriangleAlert, WifiOff, Wrench} from 'lucide-react';
import {Link} from 'react-router';
import {ERROR_PAGES, type ErrorIcon, type ErrorKind} from '../lib/error-pages';
import {usePageTitle} from '../lib/session';
import './error-page.css';

const ICONS: Record<ErrorIcon, typeof Search> = {search: Search, file: FileX, lock: Lock, clock: Clock, alert: TriangleAlert, offline: WifiOff, wrench: Wrench};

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
  const spec = ERROR_PAGES[kind];
  const Icon = ICONS[spec.icon];
  usePageTitle(spec.title.replace('{subject}', subject));

  return (
    <div className={`err-page${embedded ? ' embedded' : ''}`} data-tone={spec.tone} role="alert">
      <aside className="err-side" aria-hidden="true">
        <span className="err-badge">
          <Icon size={30} strokeWidth={1.75} />
        </span>
        <span className="err-bar" />
        <span className={`err-code${spec.code.length > 3 ? ' long' : ''}`}>{spec.code}</span>
      </aside>
      <div className="err-main">
        <div className="err-content">
          <h1 className="err-title">{spec.title.replace('{subject}', subject)}</h1>
          <p className="err-message">{spec.message}</p>
          {reference && spec.showReference && <span className="err-detail">Reference code: {reference}</span>}
          <div className="err-actions">
            {spec.retry && onRetry && (
              <button type="button" className="err-btn primary" onClick={onRetry}>
                Try again
              </button>
            )}
            <Link className={`err-btn${spec.retry && onRetry ? '' : ' primary'}`} to={homeHref}>
              {homeLabel}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
