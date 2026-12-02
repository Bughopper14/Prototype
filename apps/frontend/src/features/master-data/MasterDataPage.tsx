import {AccessGate} from '@/features/crm/components/AccessGate';
import {MasterDataWorkspace} from './components/MasterDataWorkspace';

export default function MasterDataRoute() {
  return (
    <AccessGate authority="CRM_MASTER-DATA_VIEW" page="Customize master data">
      <MasterDataWorkspace />
    </AccessGate>
  );
}
