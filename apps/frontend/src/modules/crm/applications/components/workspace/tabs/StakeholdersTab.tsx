/** Tab: Stakeholders. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {StakeholderDeedView} from '@/modules/crm/fap/legal/components/DeedViews';

export function StakeholdersTab() {
  const {tab, draft, setTab} = useWorkspace();
  if (tab !== 1) return null;
  return <StakeholderDeedView legal={draft.legal || {}} onOpenLegal={() => setTab(5)} />;
}
