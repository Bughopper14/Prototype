import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {MasterDataWorkspace} from './components/MasterDataWorkspace';

export default function MasterDataRoute() {
  return (
    <AccessGate authority="CRM_MASTER-DATA_VIEW">
      <MasterDataWorkspace />
    </AccessGate>
  );
}
