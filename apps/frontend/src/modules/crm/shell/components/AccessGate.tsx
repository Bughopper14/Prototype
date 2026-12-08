import {hasAnyAuthority} from '@/shared/lib/auth';
import {canAccessCrmPage, CRM_PAGES} from '@/shared/lib/routes';
import {useSession} from '@/shared/lib/session';
import {ErrorPage} from '@/shared/ui/ErrorPage';
import type {ReactNode} from 'react';

/**
 * Renders its children only when the signed-in user holds one of `authority`; otherwise a plain notice (never names the authority).
 * `standalone`: the gate is not inside the CRM shell, so the notice covers the whole window instead of the shell's content area.
 */
export function AccessGate({authority, standalone = false, children}: {authority: string | string[]; standalone?: boolean; children: ReactNode}) {
  const user = useSession();
  const required = Array.isArray(authority) ? authority : [authority];
  if (hasAnyAuthority(user, ...required)) return <>{children}</>;

  const firstAllowed = CRM_PAGES.find(item => canAccessCrmPage(user, item));
  return (
    <ErrorPage
      kind="access-restricted"
      embedded={!standalone}
      homeHref={firstAllowed?.href ?? '/gallery'}
      homeLabel={firstAllowed ? 'Back to dashboard' : 'Back to gallery'}
    />
  );
}
