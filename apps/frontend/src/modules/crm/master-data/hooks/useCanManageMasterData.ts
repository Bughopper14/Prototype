/** True when the user's role may add, edit or delete master data (the screen itself only needs the view authority). */
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {hasAuthority} from '@/shared/lib/auth';

export const useCanManageMasterData = () => hasAuthority(useCrm().user, 'CRM_MASTER-DATA_MANAGE');
