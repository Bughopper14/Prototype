/** Extracts clean subject text from a notification title to help match notifications without explicit doc/deed params. */
export function subjectHintFromTitle(title: string): string {
  return String(title || '')
    .replace(/^Waiting for (?:your )?approval:\s*/i, '')
    .replace(/^Legal approved\s+/i, '')
    .replace(/^Document requirement removed:\s*/i, '')
    .replace(/^Document requirement deleted:\s*/i, '')
    .replace(/\s*(?:,|-|\xB7)\s*level\s+\d+.*$/i, '')
    .replace(/\s+was\s+(?:rejected|approved).*$/i, '')
    .replace(/\s+(?:approved|rejected)(?:\s*—.*)?$/i, '')
    .replace(/\s+file\s+deleted$/i, '')
    .replace(/\s+deleted$/i, '')
    .replace(/\s+stage$/i, '')
    .trim();
}
