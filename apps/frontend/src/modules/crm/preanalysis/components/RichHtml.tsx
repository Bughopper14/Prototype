import {SafeHtml} from '@/shared/ui/SafeHtml';
/** Shows saved rich text (TinyMCE HTML) in the live document. */

export function renderRichHtml(val: any) {
  if (!val) return null;
  const str = String(val).trim();
  if (!str) return null;
  const stripped = str
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
  if (!stripped && !/<(img|table|hr)/i.test(str)) return null;

  if (/<(p|ul|ol|li|div|br|strong|b|em|i|span|table|tr|td|th|img)[^>]*>/i.test(str)) {
    return (
      <SafeHtml className="preana-rich-rendered-html" style={{lineHeight: 1.2}} html={str} />
    );
  }
  return <div style={{whiteSpace: 'pre-line', lineHeight: 1.2}}>{decodeEntities(str)}</div>;
}

/** Text without tags from the editor can still hold its entities ("Land Clearing &amp; Harvesting"): shown as the characters they stand for. */
const ENTITIES: Record<string, string> = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' '};
function decodeEntities(text: string): string {
  return text.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}
