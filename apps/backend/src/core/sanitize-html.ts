import sanitizeHtml from 'sanitize-html';

/**
 * The rich text the editors (TinyMCE) produce: remarks, proposal notes, verification remarks. Only formatting survives (paragraphs, lists, bold,
 * tables, links with http(s)/mailto); scripts, event handlers, iframes and style blocks are removed, so what is stored can be shown as HTML safely.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'sub', 'sup', 'blockquote', 'pre', 'code', 'hr',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'a', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  ],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    th: ['colspan', 'rowspan', 'style'],
    td: ['colspan', 'rowspan', 'style'],
    table: ['border', 'style'],
    span: ['style'],
    p: ['style'],
    div: ['style'],
    col: ['span', 'style'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesAppliedToAttributes: ['href'],
  allowProtocolRelative: false,
  allowedStyles: {
    '*': {
      'text-align': [/^(left|right|center|justify)$/],
      'font-weight': [/^(bold|normal|\d{3})$/],
      'font-style': [/^(italic|normal)$/],
      'text-decoration': [/^(underline|line-through|none)$/],
      color: [/^[a-z]{3,20}$/i, /^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i],
      'background-color': [/^[a-z]{3,20}$/i, /^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i],
      'font-size': [/^\d{1,3}(\.\d+)?(px|pt|em|rem|%)$/],
      'padding-left': [/^\d{1,3}(px|pt|em)$/],
      width: [/^\d{1,4}(px|%)$/],
      border: [/^[\w\s#().,%-]{1,60}$/],
    },
  },
  transformTags: {a: sanitizeHtml.simpleTransform('a', {rel: 'noopener noreferrer'})},
};

/** Cleans editor HTML. Null / empty stays as it is (the caller decides what an empty note is). */
export function cleanRichText<T>(html: T): T | string {
  if (html === null || html === undefined) return html;
  return sanitizeHtml(String(html), OPTIONS);
}
