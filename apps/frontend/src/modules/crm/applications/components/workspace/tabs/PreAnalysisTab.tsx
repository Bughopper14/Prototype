/** Tab: Pre Analysis form. */
import {api} from '@/shared/lib/api';
import {ACTIVITY_EVENT} from '@/modules/crm/activity/lib/activity-store';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {PaArchiveButton} from '@/modules/crm/preanalysis/comparison/studio/PaArchiveButton';
import {PreAnalysisForm} from '@/modules/crm/shell/components/lazy';

export function PreAnalysisTab() {
  const {
    a,
    notify,
    preAnalysisSaveRef,
    setPreAnalysisSaving,
    tab,
    draft,
    busy,
    saveNewApplication,
    setPreAnalysisDraft,
    assignedPreAnalysisNo,
    onChange,
    refreshDocuments,
    retryStageChecks,
  } = useWorkspace();
  return (
    <>
      {tab === 8 && (
        <PreAnalysisForm
          key={draft.isNew ? 'new-preana' : draft.id || a.id}
          applicationId={draft.id || a.id || 'new'}
          application={draft}
          isNew={draft.isNew}
          headerActions={!draft.isNew && a?.id ? <PaArchiveButton a={a} notify={notify} /> : undefined}
          busy={busy}
          assignedPreAnalysisNo={assignedPreAnalysisNo}
          onSaveNewApplication={saveNewApplication}
          onChange={setPreAnalysisDraft}
          onApplicationChange={onChange}
          customer={draft.customer}
          // the server records what the save changed (Activity tab); the activity lists only read it again
          onSaved={() => {
            window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
            // the stored form changes what the stage still misses: the Submit tab count reads it again (QA BUG-09)
            retryStageChecks();
            // the QA file of the form is also a row of the document checklist: read the checklist again so the tab shows it at once
            if (a?.id) api(`/applications/${a.id}`).then(fresh => fresh?.documentChecks && refreshDocuments(fresh)).catch(() => undefined);
          }}
          notify={notify}
          registerSave={fn => {
            preAnalysisSaveRef.current = fn;
          }}
          onSavingChange={setPreAnalysisSaving}
        />
      )}
    </>
  );
}
