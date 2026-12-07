import {usePageTitle} from '@/shared/lib/session';
import {useSearchParams} from 'react-router';
import {LoginForm} from './components/LoginForm';
import './login.css';

/** The reason codes the app puts in /login?reason=... and the text shown for each. Anything else shows the generic message. */
export const LOGIN_REASONS: Record<string, string> = {
  expired: 'Your session has ended. Please sign in again.',
  idle: 'Your session ended after a period of inactivity. Please sign in again.',
  'no-session': 'Please sign in first.',
  'no-access': 'No session was found, or your account has no access to this application yet. If you have just signed in, ask the IT admin for a role.',
  offline: 'The connection to the server was lost or the server is restarting. Please sign in again.',
  inactive: 'This account is inactive or was not found.',
  'signed-out': 'This session is not valid or was signed out.',
  'ended-by-admin': 'Your session was ended by an administrator.',
  'too-many-attempts': 'Too many login attempts. Try again in 15 minutes.',
};
const GENERIC_REASON = 'Please sign in to continue.';

/** Older links carry the sentence itself: accept only sentences that are in the list above or the idle sentence with minutes. */
const LEGACY_IDLE = /^Your session ended after \d{1,4} minutes without activity\. Please sign in again\.$/;

/** Pure: the message to show for a ?reason value (or null for none). */
export function loginReasonMessage(reason: string | null, timeout?: boolean): string | null {
  if (reason) {
    if (Object.hasOwn(LOGIN_REASONS, reason)) return LOGIN_REASONS[reason];
    if (Object.values(LOGIN_REASONS).includes(reason)) return reason;
    if (LEGACY_IDLE.test(reason)) return LOGIN_REASONS.idle;
    return GENERIC_REASON;
  }
  return timeout ? LOGIN_REASONS.expired : null;
}

export default function LoginPage() {
  usePageTitle('Sign in - LiuGong Apps Portal');
  const [params] = useSearchParams();
  const notice = loginReasonMessage(params.get('reason'), Boolean(params.get('timeout')));
  return <LoginForm next={params.get('next') || undefined} notice={notice} />;
}
