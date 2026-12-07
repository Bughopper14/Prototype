import {hasAnyAuthority, hasAuthority} from '@/shared/lib/auth';
import {CRM_PAGES} from '@/shared/lib/routes';
import {useSession} from '@/shared/lib/session';
import {ErrorPage} from '@/shared/ui/ErrorPage';
import type {ReactNode} from 'react';

/** Renders its children only when the signed-in user holds one of `authority`; otherwise a plain notice (never names the authority). */
export function AccessGate({authority, children}: {authority: string | string[]; children: ReactNode}) {
  const user = useSession();
  const required = Array.isArray(authority) ? authority : [authority];
  if (hasAnyAuthority(user, ...required)) return <>{children}</>;

  const firstAllowed = CRM_PAGES.find(item => hasAuthority(user, item.authority));
  return (
    <ErrorPage
      kind="access-restricted"
      embedded
      homeHref={firstAllowed?.href ?? '/gallery'}
      homeLabel={firstAllowed ? 'Back to dashboard' : 'Back to gallery'}
    />
  );
}
