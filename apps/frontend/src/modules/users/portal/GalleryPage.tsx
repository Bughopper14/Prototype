import {api} from '@/shared/lib/api';
import {isSafeAppLink} from '@/shared/lib/safe-path';
import {usePageTitle, useSession} from '@/shared/lib/session';
import {ErrorPage} from '@/shared/ui/ErrorPage';
import {useEffect, useState} from 'react';
import {PortalShell} from './components/PortalShell';

type PortalApp = {
  id: number;
  app_name: string;
  url_path: string;
  description: string | null;
  icon_class: string | null;
  role_name: string;
};

export default function GalleryPage() {
  usePageTitle('Apps Hub - LiuGong Apps Portal');
  const user = useSession();
  const [apps, setApps] = useState<PortalApp[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api('/portal/apps')
      .then(setApps)
      .catch(setError);
  }, []);

  // not the same as having no application: the list could not be loaded
  if (error) return <ErrorPage error={error} />;

  return (
    <PortalShell name={user.name}>
      <div className="pt-welcome">
        <img className="logo-bg" src="/img/logo.png" alt="" />
        <div className="pt-pill">
          <i className="fas fa-circle" style={{fontSize: 6}} /> LiuGong Finance Indonesia
        </div>
        <h2>Welcome, {user.name}!</h2>
        <p>Choose an application below to start working.</p>
      </div>

      <p className="pt-section-title">
        <i className="fas fa-th-large" style={{marginRight: 8}} />
        Available Applications
      </p>
      <div className="pt-grid">
        {apps === null ? null : apps.length === 0 ? (
          <div className="pt-empty">
            <i className="fas fa-folder-open fa-4x" />
            <h5>No applications available</h5>
            <p style={{fontSize: '0.875rem'}}>
              Your account has not been given access to any application.
              <br />
              Contact the IT admin to set up your access.
            </p>
          </div>
        ) : (
          apps.map(app => {
            const content = (
              <>
                <div className="pt-app-icon">
                  <i className={app.icon_class || 'fas fa-layer-group'} />
                </div>
                <div className="pt-app-name">{app.app_name}</div>
                <div className="pt-app-desc">{app.description}</div>
                <span className="pt-role-badge">
                  <i className="fas fa-user-tag" style={{marginRight: 4}} />
                  {app.role_name}
                </span>
              </>
            );
            // only a same-site path or an http(s) address becomes a link; anything else is shown but disabled
            return isSafeAppLink(app.url_path) ? (
              <a key={app.id} href={app.url_path} className="pt-app-card">
                {content}
              </a>
            ) : (
              <div key={app.id} className="pt-app-card" aria-disabled="true" title="This application has no valid address" style={{opacity: 0.55, cursor: 'not-allowed'}}>
                {content}
              </div>
            );
          })
        )}
      </div>
    </PortalShell>
  );
}
