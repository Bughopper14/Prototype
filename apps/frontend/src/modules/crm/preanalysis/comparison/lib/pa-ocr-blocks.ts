/** Writes what the OCR read of a project list or a lender line back into the layout of the document: head, numbered projects, table columns. */

export const PROJECT_KEY = /^(currentProjects|historyProjects|investmentProjectPlans)-\d+$/;
export const LENDER_KEY = /^slik-\d+-(?:head|lender-\d+)$/;

const squeeze = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Cuts the head ("A. Name") from the projects; the projects are cut at "1.", "2." ... in that order, so other figures with a dot stay in their line. */
function projectLines(value: string, systemHead: string): {head: string; items: string[]} {
  let rest = value.trim();
  // the reading keeps the head on a line of its own ("A. Gardu induk", then the project under it)
  const [first, ...more] = rest.split('\n').map(l => l.trim());
  if (more.length && /^[A-Za-z]\s?\.\s*\p{L}/u.test(first)) {
    const inner = projectLines(more.join(' '), '');
    return {head: first, items: [inner.head, ...inner.items].filter(Boolean)};
  }
  rest = rest.replace(/\s*\n\s*/g, ' ');
  const marks: number[] = [];
  for (let n = 1, from = 0; ; n++) {
    const hit = new RegExp(`(^|\\s)${n}\\s?\\.\\s*(?=\\p{L})`, 'u').exec(rest.slice(from));
    if (!hit) break;
    const at = from + hit.index + hit[1].length;
    marks.push(at);
    from = at + 1;
  }
  if (marks.length) {
    const items = marks.map((at, i) => rest.slice(at, marks[i + 1]).trim());
    return {head: rest.slice(0, marks[0]).trim(), items};
  }
  // one project without a number: the head ends where the head name of the system ends
  const want = squeeze(systemHead);
  if (want && squeeze(rest).startsWith(want)) {
    let end = 0;
    while (end < rest.length && squeeze(rest.slice(0, end)) !== want) end++;
    const head = rest.slice(0, end).trim();
    rest = rest.slice(end).trim();
    return {head, items: rest ? [rest] : []};
  }
  return {head: '', items: [rest]};
}

/** The head and the projects as the document prints them. */
export function writeProjectBlock(block: HTMLElement, value: string, systemHead = '') {
  const {head, items} = projectLines(value, systemHead);
  const line = (text: string, style: string) => {
    const div = document.createElement('div');
    div.setAttribute('style', `line-height:1.2;${style}`);
    div.textContent = text;
    return div;
  };
  block.setAttribute('style', 'display:flex;flex-direction:column;gap:0;');
  block.replaceChildren(...(head ? [line(head, 'font-weight:700;color:#000000;')] : []), ...items.map(item => line(item, head ? 'padding-left:12px;' : '')));
}

/** Lender, plafond and rate of one read line. */
export function lenderCells(value: string): [string, string, string] {
  // a scan can read the decimal comma of a plafond as a point ("2.000.000.000.00")
  const hit = /^(.*?)\s*((?:\d{1,3}(?:\.\d{3})+(?:[,.]\d{2})?)|\d{4,}|0,00)(?:\s+(\d{1,2}(?:[.,]\d+)?))?$/.exec(value.trim());
  return hit ? [hit[1], hit[2], hit[3] || ''] : [value, '', ''];
}

/** Puts a read lender line in the three columns of a table row. */
export function writeLenderRow(row: HTMLElement, value: string) {
  const cells = row.querySelectorAll<HTMLElement>('td');
  lenderCells(value).forEach((text, i) => {
    if (cells[i]) cells[i].textContent = text;
  });
}

const AMOUNT = /^(?:\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d{4,})$/;
const RATE = /^\d{1,2}(?:[.,]\d+)?%?$/;
const TABLE_HEAD = /^(row\s*labels|sum\s*of\s*plafo?n|interest\s*rate)\b/i;

/**
 * An entity of the SLIK part that only the signed document has, drawn the way the form prints one: "A. NAME :", the highlight, the table of lenders
 * (Row Labels, Sum of plafon, Interest Rate, Grand Total), the notes and the terms. `value` holds the printed lines, one per line (a scan may give
 * every table cell as a line of its own, a digital PDF a whole row).
 */
export function writeSlikBlock(block: HTMLElement, value: string) {
  const lines = value.split('\n').map(l => l.trim()).filter(Boolean);
  const el = (tag: string, style: string, text?: string) => {
    const n = document.createElement(tag);
    n.setAttribute('style', style);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  block.setAttribute('style', 'margin-top:5px;padding:0;');
  const title = (lines.shift() || '').replace(/\s*:?\s*$/, '');
  block.replaceChildren(el('div', 'font-weight:700;color:#000000;margin-bottom:2px;', `${title} :`));
  const head = lines.findIndex(l => TABLE_HEAD.test(l));
  if (head < 0) {
    block.append(el('div', 'font-size:8pt;color:#000000;font-style:italic;padding-left:8px;', lines.join(' ')));
    return;
  }
  block.append(el('div', 'font-style:italic;margin-bottom:2px;font-size:8pt;color:#000000;', lines.slice(0, head).join(' ')));
  // the words of the table, without its header, up to "Grand Total" and its amount
  const words = lines.slice(head).join(' ').replace(/row\s*labels|sum\s*of\s*plafo?n|interest\s*rate/gi, ' ').split(/\s+/).filter(Boolean);
  const rows: [string, string, string][] = [];
  let name: string[] = [];
  let total = '';
  let i = 0;
  for (; i < words.length; i++) {
    const w = words[i];
    if (/^grand$/i.test(w) && /^total$/i.test(words[i + 1] || '')) {
      i += 2;
      if (AMOUNT.test(words[i] || '')) total = words[i++];
      break;
    }
    if (AMOUNT.test(w) && name.length) {
      const rate = RATE.test(words[i + 1] || '') ? words[++i] : '';
      rows.push([name.join(' '), w, rate]);
      name = [];
    } else name.push(w);
  }
  const cell = (tag: 'td' | 'th', text: string, style: string) => el(tag, `padding:1px 5px;border:1px solid #000000;${style}`, text);
  const table = el('table', 'width:100%;border-collapse:collapse;font-size:8pt;margin-bottom:2px;');
  const thead = el('thead', '');
  const hr = el('tr', 'background:#f1f5f9;');
  hr.append(cell('th', 'Row Labels', 'text-align:left;'), cell('th', 'Sum of plafon', 'width:35%;text-align:right;'), cell('th', 'Interest Rate', 'width:22%;text-align:right;'));
  thead.append(hr);
  const tbody = el('tbody', '');
  for (const [lender, plafond, rate] of rows) {
    const tr = el('tr', '');
    tr.append(cell('td', lender, ''), cell('td', plafond, 'text-align:right;font-family:monospace;'), cell('td', rate, 'text-align:right;'));
    tbody.append(tr);
  }
  const tfoot = el('tfoot', '');
  const fr = el('tr', 'background:#f8fafc;font-weight:700;');
  fr.append(cell('th', 'Grand Total', 'text-align:left;'), cell('th', total, 'text-align:right;font-family:monospace;'), cell('th', '-', 'text-align:right;'));
  tfoot.append(fr);
  table.append(thead, tbody, tfoot);
  block.append(table);
  // after the table: the notes, then the terms in their box (the last printed line)
  const after = lines.slice(head).join('\n').split(/grand\s*total/i)[1] || '';
  const rest = after.split('\n').map(l => l.trim()).filter(Boolean);
  if (rest.length && AMOUNT.test(rest[0].split(/\s+/)[0])) rest[0] = rest[0].split(/\s+/).slice(1).join(' ');
  if (rest[0] === '-' || rest[0] === '') rest.shift();
  const terms = rest.length > 1 ? rest.pop()! : '';
  if (rest.length) block.append(el('div', 'font-size:8pt;color:#000000;margin-bottom:2px;', rest.join(' ')));
  if (terms) block.append(el('div', 'font-size:8pt;color:#000000;font-weight:600;background:#f8fafc;padding:1px 5px;border:1px solid #e2e8f0;', terms));
}

/** The part a row of a SLIK entity only the signed document has ("SLIK A, lender 1" -> "lender 1"); null for a row of a whole entity (an older comparison). */
export const slikPartOf = (label: string): string | null => /^SLIK [A-Z], (.+)$/.exec(label)?.[1] ?? null;

/**
 * A SLIK entity only the signed document has, drawn from its rows (entity, highlight, lender 1..n, grand total, notes, terms, or entity and
 * remarks) the way the form prints one. Every part carries the id of its row, so the focus view frames that part.
 */
export function writeSlikEntity(block: HTMLElement, parts: {id: string; part: string; value: string}[]) {
  const el = (tag: string, style: string, text?: string, id?: string) => {
    const n = document.createElement(tag);
    n.setAttribute('style', style);
    if (text !== undefined) n.textContent = text;
    if (id) n.id = id;
    return n;
  };
  const cell = (tag: 'td' | 'th', text: string, style: string) => el(tag, `padding:1px 5px;border:1px solid #000000;${style}`, text);
  block.setAttribute('style', 'margin-top:5px;padding:0;');
  block.replaceChildren();
  let table: HTMLElement | null = null;
  const tableOf = () => {
    if (table) return table;
    table = el('table', 'width:100%;border-collapse:collapse;font-size:8pt;margin-bottom:2px;');
    const hr = el('tr', 'background:#f1f5f9;');
    hr.append(cell('th', 'Row Labels', 'text-align:left;'), cell('th', 'Sum of plafon', 'width:35%;text-align:right;'), cell('th', 'Interest Rate', 'width:22%;text-align:right;'));
    const thead = el('thead', '');
    thead.append(hr);
    table.append(thead, el('tbody', ''), el('tfoot', ''));
    block.append(table);
    return table;
  };
  for (const {id, part, value} of parts) {
    if (part === 'entity') block.append(el('div', 'font-weight:700;color:#000000;margin-bottom:2px;', value, id));
    else if (part === 'highlight') block.append(el('div', 'font-style:italic;margin-bottom:2px;font-size:8pt;color:#000000;', value, id));
    else if (part === 'remarks') block.append(el('div', 'font-size:8pt;color:#000000;font-style:italic;padding-left:8px;', value, id));
    else if (part === 'notes') block.append(el('div', 'font-size:8pt;color:#000000;margin-bottom:2px;', value, id));
    else if (part === 'terms') block.append(el('div', 'font-size:8pt;color:#000000;font-weight:600;background:#f8fafc;padding:1px 5px;border:1px solid #e2e8f0;', value, id));
    else if (/^lender\b/.test(part)) {
      const tr = el('tr', '', undefined, id);
      const [lender, plafond, rate] = lenderCells(value);
      tr.append(cell('td', lender, ''), cell('td', plafond, 'text-align:right;font-family:monospace;'), cell('td', rate, 'text-align:right;'));
      tableOf().querySelector('tbody')!.append(tr);
    } else if (part === 'grand total') {
      const tr = el('tr', 'background:#f8fafc;font-weight:700;', undefined, id);
      const amount = value.replace(/^\s*grand\s*total\s*/i, '').replace(/\s*-\s*$/, '');
      tr.append(cell('th', 'Grand Total', 'text-align:left;'), cell('th', amount, 'text-align:right;font-family:monospace;'), cell('th', '-', 'text-align:right;'));
      tableOf().querySelector('tfoot')!.append(tr);
    } else block.append(el('div', 'font-size:8pt;color:#000000;', value, id));
  }
}

/** The tables that follow their header on the document: their key after `extra-N@` and the columns of a row. */
export const TABLE_AFTER = /^(milestones|unitComposition|competition):head$/;

type TableKind = 'milestones' | 'unitComposition' | 'competition';

/**
 * The rows of a table the system has empty, from the printed lines the reader found (a scan gives one cell per line, a digital PDF one row per
 * line): milestones are a year and its text, units a category, a brand and a quantity (then TOTAL), competitors a finco, a rate and a purpose.
 * Lines that are no row (the sign-off block under the competition table) come back as `rest`.
 */
export function tableRows(kind: TableKind, value: string): {rows: string[][]; total: string; rest: string[]} {
  const lines = value.split('\n').map(l => l.trim()).filter(Boolean);
  const rows: string[][] = [];
  let total = '';
  if (kind === 'milestones') {
    for (const line of lines) {
      const m = /^((?:19|20)\d{2})\b\s*(.*)$/.exec(line);
      if (m) rows.push([m[1], m[2]]);
      else if (rows.length) rows[rows.length - 1][1] = `${rows[rows.length - 1][1]} ${line}`.trim();
      else rows.push(['', line]);
    }
    return {rows, total, rest: []};
  }
  if (kind === 'unitComposition') {
    let cells: string[] = [];
    let totalNext = false;
    for (const line of lines) {
      const t = /^total\b\s*(\d+)?$/i.exec(line);
      if (t) {
        total = t[1] || '';
        totalNext = !t[1];
        continue;
      }
      if (totalNext && /^\d+$/.test(line)) {
        total = line;
        totalNext = false;
        continue;
      }
      const end = /^(.*?)\s*\b(\d+)$/.exec(line);
      if (end && (end[1] || cells.length)) {
        const all = [...cells, ...(end[1] ? [end[1]] : [])];
        // a scan gives category and brand as cells of their own; a digital row is one line, its last word the brand
        const words = all[0].split(' ');
        const [category, brand] = all.length >= 2 ? [all.slice(0, -1).join(' '), all[all.length - 1]] : [words.slice(0, -1).join(' '), words[words.length - 1]];
        rows.push([category, brand, end[2]]);
        cells = [];
      } else cells.push(line);
    }
    return {rows, total, rest: cells};
  }
  // competition: a finco, its rate, its purpose (the cell after the rate)
  const RATE_IN = /^(.*?)\s*\b(\d{1,2}(?:[.,]\d+)?)\s*%?\s*(.*)$/;
  let name: string[] = [];
  let open: string[] | null = null;
  const cells = lines.some(l => /^\d{1,2}(?:[.,]\d+)?\s*%?$/.test(l));
  for (const [k, line] of lines.entries()) {
    // the sign-off block under the table is no competitor
    if (/^(propose|proposed|reviewed|approved|checked)\s*by\b/i.test(line)) return {rows, total, rest: [...name, ...lines.slice(k)]};
    if (open && !open[2]) {
      open[2] = line;
      open = null;
      continue;
    }
    // a scan gives every cell as a line: then only a line that is a rate is the rate ("BNI Multifinance" read as "BN 1 Multifinance" is a name)
    const m = cells ? (/^\d{1,2}(?:[.,]\d+)?\s*%?$/.test(line) ? ['', '', line.replace(/\s*%$/, ''), ''] : null) : RATE_IN.exec(line);
    if (m && (m[1] || name.length) && /^\d{1,2}(?:[.,]\d+)?$/.test(m[2])) {
      const row = [[...name, m[1]].filter(Boolean).join(' '), m[2], m[3]];
      rows.push(row);
      name = [];
      open = m[3] ? null : row;
    } else name.push(line);
  }
  return {rows, total, rest: name};
}

/** Adds the rows read for a table the system has empty to that table of the document copy, cells styled as the form prints them. */
export function writeTableRows(table: HTMLTableElement, kind: TableKind, value: string, id: string): string[] {
  const {rows, total, rest} = tableRows(kind, value);
  const body = table.tBodies[0] || table.createTBody();
  // the rows read are the whole body when the system has none (the spotlight then frames all of them), else the first one carries the id
  if (!body.rows.length && rows.length) body.id = id;
  rows.forEach((cells, i) => {
    const tr = document.createElement('tr');
    if (i === 0 && body.id !== id) tr.id = id;
    cells.forEach((text, c) => {
      const td = document.createElement('td');
      td.setAttribute('style', `padding:1px 5px;border:1px solid #000000;${kind === 'milestones' && c === 0 ? 'font-weight:600;' : ''}${kind === 'unitComposition' && c === 2 ? 'text-align:right;' : ''}`);
      td.textContent = text;
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
  if (kind === 'unitComposition' && total) {
    const cells = table.tFoot?.rows[0]?.cells;
    if (cells?.length) cells[cells.length - 1].textContent = total;
  }
  return rest;
}
