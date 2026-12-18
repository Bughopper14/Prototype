type DismissFn = () => void;

let activeBottomToastDismiss: DismissFn | null = null;

/** Dismisses any currently visible bottom-center toast and registers the new one's dismiss handler. */
export function claimBottomToastSlot(dismiss: DismissFn): void {
  if (activeBottomToastDismiss && activeBottomToastDismiss !== dismiss) {
    activeBottomToastDismiss();
  }
  activeBottomToastDismiss = dismiss;
}

/** Releases the bottom-center toast slot when the owning toast closes. */
export function releaseBottomToastSlot(dismiss: DismissFn): void {
  if (activeBottomToastDismiss === dismiss) {
    activeBottomToastDismiss = null;
  }
}
