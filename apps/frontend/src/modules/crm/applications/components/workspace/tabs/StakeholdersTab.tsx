/** Tab: Stakeholders. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {StakeholderDeedView} from '@/modules/crm/fap/legal/components/DeedViews';

export function StakeholdersTab() {
  const {tab, draft} = useWorkspace();
  return (
    <>
      {tab === 1 && (
        <>
          <StakeholderDeedView legal={draft.legal || {}} />
        </>
      )}
    </>
  );
}
