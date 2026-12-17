import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {CrmDataGate} from '@/modules/crm/shell/components/CrmDataGate';
import {useMasterData} from '@/shared/master-data';
import {MasterDataWorkspace} from './components/MasterDataWorkspace';

export default function MasterDataRoute() {
  const catalog = useMasterData();
  return (
    <AccessGate authority="CRM_MASTER-DATA_VIEW">
      <CrmDataGate ready={Object.values(catalog).some(list => list?.length)}>
        <MasterDataWorkspace />
      </CrmDataGate>
    </AccessGate>
  );
}
