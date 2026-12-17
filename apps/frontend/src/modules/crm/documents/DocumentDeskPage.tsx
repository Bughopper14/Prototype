import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {DocumentDesk} from './components/DocumentDesk';

export default function DocumentDeskPage() {
  const {rows, openApplication} = useCrm();
  return (
    <AccessGate authority="CRM_DOCUMENT-DESK_VIEW">
      <DocumentDesk rows={rows} open={openApplication} />
    </AccessGate>
  );
}
