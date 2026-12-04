import {hasAnyAuthority, hasAuthority} from '@/shared/lib/auth';
import {CRM_PAGES} from '@/shared/lib/routes';
import {useSession} from '@/shared/lib/session';
import {ShieldAlert} from 'lucide-react';
import type {ReactNode} from 'react';
import {Link} from 'react-router';

/** Renders its children only when the signed-in user holds one of `authority`; otherwise a plain notice (never names the authority). */
export function AccessGate({authority, children}: {authority: string | string[]; children: ReactNode}) {
  const user = useSession();
  const required = Array.isArray(authority) ? authority : [authority];
  if (hasAnyAuthority(user, ...required)) return <>{children}</>;

  const firstAllowed = CRM_PAGES.find(item => hasAuthority(user, item.authority));
  const displayAuthority = required.join(' / ');
  return (
    <div
      style={{
        textAlign: 'center',
        padding: '60px 20px',
        background: '#fff',
        borderRadius: 12,
        border: '1px solid #e2e8f0',
        margin: '20px 0',
      }}
    >
      <ShieldAlert size={48} color="#ef4444" style={{marginBottom: 16}} />
      <h2 style={{fontSize: 20, fontWeight: 700, color: '#1e293b', margin: '0 0 20px'}}>Access restricted</h2>
      <Link className="button primary" to={firstAllowed?.href ?? '/gallery'}>
        {firstAllowed ? 'Back to dashboard' : 'Back to gallery'}
      </Link>
    </div>
  );
}
