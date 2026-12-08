import {AlertCircle, History, Loader2, Lock, LogIn, ShieldCheck, User} from 'lucide-react';
import {useState, type FormEvent} from 'react';
import {safeSameSitePath} from '@/shared/lib/safe-path';

export function LoginForm({next, notice}: {next?: string; notice?: string | null}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({username: form.get('username'), password: form.get('password'), next: next ? safeSameSitePath(next) : undefined}),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || data.error || 'Sign in failed');
      window.location.assign(safeSameSitePath(data.redirect));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in failed');
      setBusy(false);
    }
  }

  return (
    <main className="lp">
      {['lp-wm-1', 'lp-wm-2', 'lp-wm-3'].map(cls => (
        <div key={cls} className={`lp-watermark ${cls}`}>
          <img src="/img/logo.png" alt="" />
        </div>
      ))}

      <div className="lp-wrapper">
        <div className="lp-brand">
          <div className="lp-brand-logo">
            <img src="/img/logo.png" alt="LiuGong Finance Indonesia" />
          </div>
          <p className="lp-tagline">Internal Applications Portal</p>
        </div>

        <div className="lp-card">
          <div className="lp-topbar" />
          <div className="lp-body">
            <div className="lp-title">
              <div className="lp-badge">
                <ShieldCheck size={20} />
              </div>
              <div>
                <h1>Welcome</h1>
                <span>Sign in to the portal with your account</span>
              </div>
            </div>
            <hr className="lp-divider" />

            {error ? (
              <div className="lp-alert error" role="alert">
                <AlertCircle size={18} />
                {error}
              </div>
            ) : notice ? (
              <div className="lp-alert warn" role="alert">
                <History size={20} />
                <div>{notice}</div>
              </div>
            ) : null}

            <form method="post" action="/api/auth/login" onSubmit={submit}>
              {next && <input type="hidden" name="next" value={safeSameSitePath(next)} />}
              <label className="lp-label" htmlFor="username">
                Username
              </label>
              <div className="lp-group">
                <span className="lp-group-icon">
                  <User size={16} />
                </span>
                <input
                  id="username"
                  name="username"
                  placeholder="Enter username"
                  autoComplete="username"
                  autoFocus
                  required
                />
              </div>

              <label className="lp-label" htmlFor="password">
                Password
              </label>
              <div className="lp-group">
                <span className="lp-group-icon">
                  <Lock size={16} />
                </span>
                <input
                  id="password"
                  name="password"
                  type="password"
                  placeholder="Enter password"
                  autoComplete="current-password"
                  required
                />
              </div>

              <button className="lp-submit" type="submit" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 size={18} className="lp-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    <LogIn size={18} />
                    Sign in to the Portal
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="lp-accent">
            <Lock size={12} />
            <span>Secure connection, Liugong Finance Indonesia &copy; {new Date().getFullYear()}</span>
          </div>
        </div>

        <p className="lp-footer">
          For <b>authorized</b> users only. If you have a problem, contact the IT admin.
        </p>
      </div>
    </main>
  );
}
