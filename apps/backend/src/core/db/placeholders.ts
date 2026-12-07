/** `n` SQL placeholders for an IN list: placeholders(3) is '?,?,?'. */
export function placeholders(n: number): string {
  return Array(n).fill('?').join(',');
}
