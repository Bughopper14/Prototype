import {useRef} from 'react';
import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {CrmDataGate} from '@/modules/crm/shell/components/CrmDataGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {PageHeading} from '@/modules/crm/shell/components/PageHeading';
import {ApplicationTable, type ApplicationTableHandle} from './components/ApplicationTable';

export default function ApplicationsPage() {
  const {rows, openApplication, recentlyCreatedAppId} = useCrm();
  const tableRef = useRef<ApplicationTableHandle>(null);

  return (
    <AccessGate authority={['CRM_APPLICATION_VIEW', 'CRM_APPLICATION_VIEW_ALL']}>
      <CrmDataGate>
        <PageHeading
          page="Applications"
          newApplicationButton
          exportButton
          onExport={() => tableRef.current?.exportApplicationToExcel()}
        />
        <ApplicationTable ref={tableRef} rows={rows} open={openApplication} highlightId={recentlyCreatedAppId} />
      </CrmDataGate>
    </AccessGate>
  );
}
