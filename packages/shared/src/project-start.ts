/** Start month and year of a Pre-analysis project, the same words on the form, the document and the comparison. */
export const PROJECT_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Start from November 2025", "Start estimated 2026" for a project that has not started (New Project), '' without a year. */
export function projectStartText(project: {startMonth?: unknown; startYear?: unknown} | null | undefined, estimated = false): string {
  const year = String(project?.startYear ?? '').trim();
  if (!year) return '';
  const month = PROJECT_MONTHS[Number(project?.startMonth) - 1];
  return `${estimated ? 'Start estimated' : 'Start from'} ${month ? `${month} ` : ''}${year}`;
}
