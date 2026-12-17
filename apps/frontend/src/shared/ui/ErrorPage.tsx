/**
 * One screen for every kind of error, split in two: a navy panel on the left (icon tile, orange bar, the code large and half cut off at the
 * bottom) and the title, message and buttons on the right (Try again, home).
 * The kinds and their texts are in shared/lib/error-pages.ts.
 *
 * A screen only gives the content; which kind fits, the reference code, "Try again" and the layout are decided here:
 *   <ErrorPage error={err} subject="Application" homeHref="..." homeLabel="..." />    a load that failed (pass the error as it was thrown)
 *   <ErrorPage kind="page-not-found" />                                              a problem the screen itself knows
 * Use kind="data-not-found" only when the data was loaded and the record is not in it: a failed load is `error`.
 * Inside the CRM shell it fills the area under the header, anywhere else the whole window (error-page.css).
 */
import {Clock, FileX, Lock, Search, TriangleAlert, WifiOff, Wrench} from 'lucide-react';
import {Link, useLocation} from 'react-router';
import {ERROR_PAGES, errorKindOf, errorReferenceOf, type ErrorIcon, type ErrorKind} from '../lib/error-pages';
import {usePageTitle} from '../lib/page-title';
import './error-page.css';

const ICONS: Record<ErrorIcon, typeof Search> = {search: Search, file: FileX, lock: Lock, clock: Clock, alert: TriangleAlert, offline: WifiOff, wrench: Wrench};

export function ErrorPage({
  kind: givenKind,
  error,
  subject = 'Record',
  onRetry = () => window.location.reload(),
  homeHref = '/gallery',
  homeLabel = 'Back to gallery',
}: ({kind: ErrorKind; error?: undefined} | {kind?: undefined; error: unknown}) & {
  /** For `data-not-found`: what was not found ("Application", "Customer", ...). */
  subject?: string;
  /** What "Try again" does (shown for the kinds where it can help); reloads the page when not given. */
  onRetry?: () => void;
  homeHref?: string;
  homeLabel?: string;
}) {
  const {pathname} = useLocation();
  const kind = givenKind ?? errorKindOf(error) ?? 'server-error';
  const reference = errorReferenceOf(error);
  const spec = ERROR_PAGES[kind];
  const Icon = ICONS[spec.icon];
  usePageTitle(spec.title.replace('{subject}', subject));

  return (
    <div className="err-page" data-tone={spec.tone} role="alert">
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
            {spec.retry && (
              <button type="button" className="err-btn primary" onClick={onRetry}>
                Try again
              </button>
            )}
            {/* no link to the screen that just failed */}
            {homeHref !== pathname && (
              <Link className={`err-btn${spec.retry ? '' : ' primary'}`} to={homeHref}>
                {homeLabel}
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
