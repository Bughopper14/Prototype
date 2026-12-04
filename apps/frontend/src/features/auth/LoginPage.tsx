import {usePageTitle} from '@/shared/lib/session';
import {useSearchParams} from 'react-router';
import {LoginForm} from './components/LoginForm';
import './login.css';

export default function LoginPage() {
  usePageTitle('Sign in - LiuGong Apps Portal');
  const [params] = useSearchParams();
  const reason = params.get('reason');
  const notice =
    reason || (params.get('timeout') ? 'Your session has ended. Please sign in again.' : null);
  return <LoginForm next={params.get('next') || undefined} notice={notice} />;
}
