/** Form dialog shell (title, fields, save / cancel). */
import {Modal} from '@/shared/ui/Modal';
import {type FormEvent, type ReactNode} from 'react';

export function Dialog({
  title,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  onClose: () => void;
  onSubmit: (form: FormData) => void;
  children: ReactNode;
}) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(new FormData(event.currentTarget));
  };
  return (
    <Modal title={title} onClose={onClose} hideHeader bare backdropClassName="pt-modal-backdrop" className="pt-modal">
      <form onSubmit={submit}>
        <div className="pt-modal-bar" />
        <div className="pt-modal-head">
          <div className="pt-modal-title">
            <h5>{title}</h5>
          </div>
          <button type="button" className="pt-modal-close" aria-label="Close" onClick={onClose}>
            <i className="fas fa-times" />
          </button>
        </div>
        <div className="pt-modal-body">{children}</div>
        <div className="pt-modal-foot">
          <button type="button" className="pt-btn-light" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="pt-btn-primary">Save Changes</button>
        </div>
      </form>
    </Modal>
  );
}
