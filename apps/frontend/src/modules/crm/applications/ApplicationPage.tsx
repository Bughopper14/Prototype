import {ErrorPage} from '@/shared/ui/ErrorPage';
import {errorKindOf, errorReferenceOf} from '@/shared/lib/error-pages';
import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {CrmPageLoading} from '@/modules/crm/shell/components/CrmPageLoading';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {api} from '@/shared/lib/api';
import {CRM_PAGES} from '@/shared/lib/routes';
import {blank, projectFields} from '@liugong/shared';
import {useEffect, useState} from 'react';
import {useLocation, useNavigate, useParams} from 'react-router';
import {ApplicationWorkspace} from './components/ApplicationWorkspace';
import {refreshMasterData, SCREEN, screenOfStageCode} from '@/shared/master-data';

const PRE_ANALYSIS_TAB = 8;
const DOCUMENTS_TAB = 6;
const APPROVALS_TAB = 10;

function ApplicationDetail() {
  const {id = ''} = useParams<{id: string}>();
  const navigate = useNavigate();
  const location = useLocation();
  const navState = (location.state ?? null) as {tab?: unknown; stage?: unknown} | null;
  const asked =
    typeof navState?.tab === 'number' && Number.isInteger(navState.tab) && navState.tab >= 0
      ? navState.tab
      : null;
  const stageParam =
    typeof navState?.stage === 'string' && navState.stage.trim()
      ? navState.stage.trim()
      : undefined;
  const {user, customers, addCustomer, reload, notify, goBack} = useCrm();
  const [application, setApplication] = useState<any>(null);
  const [error, setError] = useState<unknown>(null);
  // had something to decide when the application was opened (kept as it was then: deciding does not move the person to another tab)
  const [toDecide, setToDecide] = useState(false);

  // Strip any query string from the application URL to avoid URL parameter injection
  useEffect(() => {
    if (location.search) {
      navigate(location.pathname, {replace: true, state: location.state});
    }
  }, [location.pathname, location.search, location.state, navigate]);

  useEffect(() => {
    let live = true;
    setApplication(null);
    void refreshMasterData().catch(() => {});
    api(`/applications/${id}`)
      .then(record => {
        if (!live) return;
        if (!record.projects?.length) record.projects = [blank(projectFields)];
        setApplication(record);
        setToDecide(!!record.approval?.myTurn);
        // an old link with the uuid becomes the link with the application number
        if (record.applicationNumber && id !== record.applicationNumber)
          navigate(location.pathname.replace(/[^/]+$/, record.applicationNumber), {
            replace: true,
            state: location.state,
          });
      })
      .catch(e => live && setError(e));
    return () => {
      live = false;
    };
  }, [id]);

  if (error)
    return (
      <ErrorPage
        kind={errorKindOf(error) ?? 'server-error'}
        subject="Application"
        reference={errorReferenceOf(error)}
        onRetry={() => window.location.reload()}
        homeHref="/crm-dashboard/applications"
        homeLabel="Back to applications"
        embedded
      />
    );
  if (!application) return <CrmPageLoading label="Loading application..." />;

  // the first tab of the screen of its stage: Pre-analysis form, Document Comparison for a stage without a form screen, else the FAP form.
  // Someone with a decision to make opens on Approvals instead, unless the link asks for a particular tab (0 is what the lists ask for).
  const screen = screenOfStageCode(application, application.stage);
  const stageTab = screen === SCREEN.PRE_ANALYSIS ? PRE_ANALYSIS_TAB : screen === SCREEN.DOCUMENTS ? DOCUMENTS_TAB : 0;
  const initialTab = toDecide && asked === null ? APPROVALS_TAB : (asked ?? stageTab);

  return (
    <ApplicationWorkspace
      value={application}
      user={user}
      customers={customers}
      initialTab={initialTab}
      initialStageCode={stageParam}
      onBack={() => {
        goBack(CRM_PAGES[1].href);
        reload();
      }}
      onChange={updated => {
        setApplication(updated);
        reload();
      }}
      onCustomerCreated={addCustomer}
      notify={notify}
    />
  );
}

export default function ApplicationPage() {
  return (
    <AccessGate authority={['CRM_APPLICATION_VIEW', 'CRM_APPLICATION_ADMIN_VIEW']}>
      <ApplicationDetail />
    </AccessGate>
  );
}
