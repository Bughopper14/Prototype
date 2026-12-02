import DOMPurify from 'dompurify';

/** Cleans HTML from the rich text editors before it is shown as HTML: only formatting survives (no scripts, event handlers or iframes). */
export function safeHtml(html: unknown): string {
  return DOMPurify.sanitize(String(html ?? ''), {USE_PROFILES: {html: true}, FORBID_TAGS: ['style', 'iframe', 'object', 'embed', 'form'], FORBID_ATTR: ['srcdoc']});
}
