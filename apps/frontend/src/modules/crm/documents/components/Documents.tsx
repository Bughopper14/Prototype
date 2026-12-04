import {DocumentsContext} from '@/modules/crm/documents/components/studio/DocumentsContext';
import {EvidenceRedesignView} from '@/modules/crm/documents/components/studio/evidence/EvidenceRedesignView';
import {FapRedesignView} from '@/modules/crm/fap/comparison/studio/FapRedesignView';
import {PreAnalysisDocumentsView} from '@/modules/crm/preanalysis/PreAnalysisDocumentsView';
import {UploadHistoryModal} from '@/modules/crm/documents/components/studio/UploadHistoryModal';
import {useDocumentsStudio, type DocumentsProps} from '@/modules/crm/documents/hooks/useDocumentsStudio';
import {SCREEN} from '@/shared/master-data';

export function Documents(props: DocumentsProps & {onOpenChecklist?: () => void}) {
  if (props.filterStage === SCREEN.PRE_ANALYSIS) {
    return (
      <PreAnalysisDocumentsView
        a={props.a}
        user={props.user}
        onChange={props.onChange}
        notify={props.notify}
        onOpenChecklist={props.onOpenChecklist}
      />
    );
  }
  return <StudioDocuments {...props} />;
}

/** The studio of the other stages. A component of its own: its hooks must not sit after the early return above (the hooks of a component never change between renders). */
function StudioDocuments(props: DocumentsProps & {onOpenChecklist?: () => void}) {
  const state = useDocumentsStudio(props);
  const {selectedCode, error} = state;
  return (
    <DocumentsContext.Provider value={state}>
      <div className="evidence-studio-container">
        {error && (
          <div className="error" role="alert" style={{marginBottom: '14px'}}>
            {error}
          </div>
        )}

        {selectedCode === 'FAP' ? (
          <FapRedesignView onOpenChecklist={props.onOpenChecklist} />
        ) : (
          <EvidenceRedesignView onOpenChecklist={props.onOpenChecklist} />
        )}

        <UploadHistoryModal />
      </div>
    </DocumentsContext.Provider>
  );
}
