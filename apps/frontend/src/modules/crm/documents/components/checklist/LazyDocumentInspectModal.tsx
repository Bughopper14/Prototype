/** Lazy wrapper around DocumentInspectModal so pdfjs-dist is only downloaded when a user opens a document preview. */
import {CrmPageLoading} from '@/modules/crm/shell/components/CrmPageLoading';
import {Modal} from '@/shared/ui/Modal';
import {lazy, Suspense, type ComponentProps} from 'react';
import type {DocumentInspectModal as DocumentInspectModalType} from './DocumentInspectModal';

const AsyncDocumentInspectModal = lazy(() =>
  import('./DocumentInspectModal').then(m => ({default: m.DocumentInspectModal})),
);

export function DocumentInspectModal(props: ComponentProps<typeof DocumentInspectModalType>) {
  return (
    <Suspense
      fallback={
        <Modal title="Document viewer" onClose={props.onClose}>
          <CrmPageLoading label="Loading document viewer..." />
        </Modal>
      }
    >
      <AsyncDocumentInspectModal {...props} />
    </Suspense>
  );
}
