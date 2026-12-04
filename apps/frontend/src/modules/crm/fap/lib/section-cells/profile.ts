/** FAP form section "Business profile": the static sheet cells it highlights (segmentation & role cells come from Master Data at runtime). */
export const PROFILE = {
  section: 'fap-preview-sec-business',
  /** Static cells highlighted when the section is focused; dynamic seg/role cells are added from the sheet DOM. */
  cellIds: [
    'fap-cell-mainBusiness',
    'fap-cell-repaymentSource',
    'fap-cell-experienceYears',
    'fap-cell-experienceMonths',
    'fap-cell-latestDeedNo',
    'fap-cell-latestDeedDate',
  ],
  /** Cell the sheet scrolls to. */
  scrollTarget: 'fap-cell-mainBusiness',
  /** Cells that, when clicked, open this section. */
  ownCellIds: [
    'fap-cell-mainBusiness',
    'fap-cell-repaymentSource',
    'fap-cell-experienceYears',
    'fap-cell-experienceMonths',
    'fap-cell-latestDeedNo',
    'fap-cell-latestDeedDate',
    'fap-cell-shareholderDeedRef',
  ],
};
