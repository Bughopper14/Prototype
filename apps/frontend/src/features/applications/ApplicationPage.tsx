import {AccessGate} from '@/features/crm/components/AccessGate';
import {CrmPageLoading} from '@/features/crm/components/CrmPageLoading';
import {useCrm} from '@/features/crm/components/CrmProvider';
import {api} from '@/shared/lib/api';
import {CRM_PAGES} from '@/shared/lib/routes';
import {blank, projectFields} from '@liugong/shared';
import {useEffect, useState} from 'react';
import {useNavigate, useParams, useSearchParams} from 'react-router';
import {ApplicationWorkspace} from './components/ApplicationWorkspace';
import {refreshMasterData, SCREEN, screenOfStageCode} from '@/shared/master-data';

const PRE_ANALYSIS_TAB = 8;
const DOCUMENTS_TAB = 6;
const APPROVALS_TAB = 10;

function ApplicationDetail() {
  const {id = ''} = useParams<{id: string}>();
  const tabParam = useSearchParams()[0].get('tab');
  const navigate = useNavigate();
  const {user, customers, addCustomer, reload, notify} = useCrm();
  const [application, setApplication] = useState<any>(null);
  const [error, setError] = useState('');
  // had something to decide when the application was opened (kept as it was then: deciding does not move the person to another tab)
  const [toDecide, setToDecide] = useState(false);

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
          navigate(`${window.location.pathname.replace(/[^/]+$/, record.applicationNumber)}${window.location.search}`, {replace: true});
      })
      .catch(e => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [id]);

  if (error) return <div className="error">{error}</div>;
  if (!application) return <CrmPageLoading label="Loading application..." />;

  // the first tab of the screen of its stage: Pre-analysis form, Document Comparison for a stage without a form screen, else the FAP form.
  // Someone with a decision to make opens on Approvals instead, unless the link asks for a particular tab (0 is what the lists ask for).
  const screen = screenOfStageCode(application, application.stage);
  const stageTab = screen === SCREEN.PRE_ANALYSIS ? PRE_ANALYSIS_TAB : screen === SCREEN.DOCUMENTS ? DOCUMENTS_TAB : 0;
  const asked = tabParam !== null ? Number(tabParam) : null;
  const initialTab = toDecide && !asked ? APPROVALS_TAB : (asked ?? stageTab);

  return (
    <ApplicationWorkspace
      value={application}
      user={user}
      customers={customers}
      initialTab={initialTab}
      onBack={() => {
        navigate(CRM_PAGES[1].href);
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
    <AccessGate authority="CRM_APPLICATION_VIEW" page="Application">
      <ApplicationDetail />
    </AccessGate>
  );
}
