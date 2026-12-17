/** The date in the footer of a print, when the user changed it (it is the day of the print otherwise). `footerDate` comes from the screen. */
export function footerDateNote(footerDate: unknown): string {
  const hit = typeof footerDate === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(footerDate) : null;
  return hit ? `Footer date changed to ${hit[3]}/${hit[2]}/${hit[1]}` : '';
}
