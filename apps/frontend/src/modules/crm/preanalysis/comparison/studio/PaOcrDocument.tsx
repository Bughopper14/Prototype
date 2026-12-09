/**
 * The signed Pre-analysis document as the OCR read it (the counterpart of the OCR sheet in the FAP side by side): the same document layout as the system
 * data, with the text each field was read as. A field that differs is outlined. The layout is rendered once, copied, and the copy is filled with what the
 * OCR read, so the live document is never touched.
 */
import {useLayoutEffect, useRef, useState} from 'react';
import {PreAnalysisStaticDocument} from '@/modules/crm/preanalysis/components/preview/PreAnalysisStaticDocument';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {extraAnchorKey} from '@/modules/crm/preanalysis/comparison/lib/pa-comparison-rows';
import {LENDER_KEY, PROJECT_KEY, TABLE_AFTER, slikPartOf, writeLenderRow, writeProjectBlock, writeSlikBlock, writeSlikEntity, writeTableRows} from '@/modules/crm/preanalysis/comparison/lib/pa-ocr-blocks';
import {findPreviewCell} from '@/modules/crm/preanalysis/lib/preview-cells';
import {leafCells, sectionAnchor, spotlight, tintCell} from '@/modules/crm/preanalysis/lib/spotlight';

/**
 * The element that holds the value inside the element of a field: a table row holds it in a column, a rich text field in its rendered text (all of
 * it: paragraphs and lists of the system must not stay around what was read), a list in its first list, a block with a label in its last part.
 */
function fillTarget(el: HTMLElement, key: string): HTMLElement {
  if (el.tagName === 'TR') {
    const cells = el.querySelectorAll<HTMLElement>('td, th');
    const cell = (/Note$/.test(key) ? cells[cells.length - 1] : cells[Math.min(1, cells.length - 1)]) || el;
    return cell.querySelector<HTMLElement>('.preana-rich-rendered-html') || valueHolder(cell);
  }
  const rich = el.matches('.preana-rich-rendered-html') ? el : el.querySelector<HTMLElement>('.preana-rich-rendered-html');
  if (rich) return rich;
  const list = el.querySelector<HTMLElement>('ul, ol');
  if (list) return list;
  return valueHolder(el);
}

/**
 * The last part of an element. It stops where a value is written as a tag and loose text next to each other ("<span>Not Yet Started</span> - remarks"):
 * both are the value, so the whole element is replaced.
 */
function valueHolder(el: HTMLElement): HTMLElement {
  let t = el;
  while (t.lastElementChild && ![...t.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) t = t.lastElementChild as HTMLElement;
  return t;
}

/** Puts the extra text next to its anchor: after the table row or list item of the field it follows, else under the title of its section (before the table of section 1). */
function insertNear(anchor: HTMLElement, block: HTMLElement, afterField: boolean) {
  const row = afterField ? anchor.closest('tr') : null;
  if (row?.parentElement) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 99;
    td.style.padding = '0';
    // the cell already has the padding of a document cell
    block.style.padding = '0';
    td.appendChild(block);
    tr.appendChild(td);
    row.parentElement.insertBefore(tr, row.nextSibling);
    return;
  }
  const item = afterField ? anchor.closest('li') : null;
  if (item?.parentElement) {
    const li = document.createElement('li');
    li.style.listStyle = 'none';
    li.appendChild(block);
    item.parentElement.insertBefore(li, item.nextSibling);
    return;
  }
  if (anchor.tagName === 'TABLE') anchor.parentElement?.insertBefore(block, anchor);
  else anchor.parentElement?.insertBefore(block, anchor.nextSibling);
}

/** Puts the text read by the OCR in the element; a printed label before the value ("No. : ...") stays, a list becomes one line. */
function fillText(target: HTMLElement, text: string) {
  if (target.tagName === 'UL' || target.tagName === 'OL') {
    const li = document.createElement('li');
    li.textContent = text;
    target.replaceChildren(li);
    return;
  }
  const prefix = /^(?:No\.|RECOMMENDATION)\s*:\s*/.exec(target.textContent || '')?.[0] || '';
  // the lines of a longer text stay lines
  target.style.whiteSpace = 'pre-line';
  target.textContent = prefix + text;
}

/**
 * A signatory box only the signed document has ("Checked by" next to the three of the system): one more box of the sign-off grid, three to a row as
 * the form prints them. `value` holds its head, name, position and date, one per line. Returns the table it went into (the next box joins it).
 */
function addSignBox(model: HTMLTableElement, open: HTMLTableElement | null, id: string, value: string): HTMLTableElement {
  const [role = '', name = '', position = '', date = ''] = value.split('\n');
  let table = open && open.rows[0].cells.length < 3 ? open : null;
  if (!table) {
    table = model.cloneNode(true) as HTMLTableElement;
    table.removeAttribute('id');
    for (const tr of [...table.rows]) while (tr.cells.length) tr.deleteCell(-1);
    const host = model.parentElement!;
    const tables = [...host.children].filter(e => e.tagName === 'TABLE');
    (open || tables[tables.length - 1] || model).after(table);
  }
  const cols = table.rows[0].cells.length;
  [...model.rows].forEach((tr, k) => {
    const cell = tr.cells[0].cloneNode(true) as HTMLTableCellElement;
    cell.removeAttribute('id');
    cell.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
    cell.style.borderRight = 'none';
    const before = table!.rows[k].cells[cols - 1];
    if (before) before.style.borderRight = '1.5px solid #000000';
    table!.rows[k].appendChild(cell);
  });
  table.style.width = `${(((cols + 1) / 3) * 100).toFixed(2)}%`;
  table.rows[0].cells[cols].textContent = role;
  const info = table.rows[table.rows.length - 1].cells[cols];
  info.id = `preana-preview-cell-${id}`;
  [name, position, date].forEach((text, k) => {
    const line = info.children[k] as HTMLElement | undefined;
    if (line) line.textContent = text;
  });
  return table;
}

const UBO_TITLE ='UBO Information (Group Shareholding Structure & Legal Profile)';

/**
 * The UBO information read, under its printed title, as the form prints it with "Include UBO Information" on. When the system has it switched off
 * the copy has no such row: it is added under the company background, where the signed document prints it.
 */
function writeUboInformation(copy: HTMLElement, text: string) {
  let cell = copy.querySelector<HTMLElement>('#preana-preview-cell-uboInformation');
  if (!cell) {
    const above = copy.querySelector<HTMLElement>('#preana-preview-cell-companyBackground')?.closest('tr');
    if (!above?.parentElement) return;
    const tr = document.createElement('tr');
    tr.setAttribute('style', 'border-bottom:1px solid #e2e8f0;');
    const td = document.createElement('td');
    td.colSpan = 2;
    cell = td;
    cell.id = 'preana-preview-cell-uboInformation';
    cell.setAttribute('style', 'width:100%;padding:8px 10px;');
    const title = document.createElement('div');
    title.setAttribute('style', 'font-weight:700;font-size:9pt;color:#1e3a8a;margin-bottom:6px;');
    title.textContent = UBO_TITLE;
    cell.appendChild(title);
    tr.appendChild(cell);
    above.after(tr);
  }
  // the title stays; the text replaces what the system prints under it
  const title = cell.firstElementChild;
  const value = document.createElement('div');
  value.setAttribute('style', 'font-size:8.5pt;color:#000000;margin-bottom:10px;line-height:1.2;');
  value.textContent = text;
  cell.replaceChildren(...(title ? [title] : []), value);
}

export function PaOcrDocument({zoom, focusKeys}: {zoom: number; /** The fields of the focus view (the entries of a list, or one field): outlined harder and brought to the middle of the pane. */ focusKeys?: string[]}) {
  const {pieceRows: rows, systemForm, systemNames} = usePaStudio();
  const sourceRef = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState('');
  const shownRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const src = sourceRef.current;
    if (!src) return;
    const copy = src.cloneNode(true) as HTMLElement;
    const diff = rows.filter(r => r.status !== 'match');
    // a text that has no field in the system form is added under the title of its section, so the page shows what the signed document says there
    // heads and lenders added behind the same field keep the order of the signed document
    const lastAdded = new Map<string, HTMLElement>();
    // a SLIK entity only the signed document has comes as one row per part: it is drawn once, from all its parts
    const slikDrawn = new Set<string>();
    for (const row of diff.filter(r => r.noSystemField)) {
      const after = extraAnchorKey(row.field);
      const slikPart = after === 'slik:label' ? slikPartOf(row.label) : null;
      // the entity is the start of the label ("SLIK A" of "SLIK A, lender 1"): stored rows keep no sub-section of their own
      const entity = slikPart ? row.label.slice(0, row.label.indexOf(',')) : '';
      if (entity && slikDrawn.has(entity)) continue;
      const near = (after ? findPreviewCell(copy, after) : null) || null;
      const anchor = near || sectionAnchor(copy, String(row.sectionId));
      if (!anchor) continue;
      // a head project only the signed document has stands in the same cell, under the last one
      if (near && after && PROJECT_KEY.test(after)) {
        const head = document.createElement('div');
        head.id = `preana-preview-cell-${row.field}`;
        writeProjectBlock(head, row.ocrValue);
        (lastAdded.get(after) || near).after(head);
        lastAdded.set(after, head);
        continue;
      }
      // a signatory only the signed document has is one more box of the sign-off grid
      const signGrid = near && after && /^signatory-\d+-/.test(after) && /^Signatory \d+$/.test(row.label) ? near.closest('table') : null;
      if (signGrid) {
        lastAdded.set('@signatory', addSignBox(signGrid, (lastAdded.get('@signatory') as HTMLTableElement | undefined) || null, row.field, row.ocrValue));
        continue;
      }
      // a lender only the signed document has is one more row of the same table
      const table = near && after && LENDER_KEY.test(after) ? near.closest('table') : null;
      const model = table?.querySelector<HTMLElement>('tbody tr');
      if (table && model) {
        const tr = model.cloneNode(true) as HTMLElement;
        tr.id = `preana-preview-cell-${row.field}`;
        writeLenderRow(tr, row.ocrValue);
        const previous = lastAdded.get(after!) || (near!.id.includes('-lender-') ? near! : null);
        if (previous) previous.after(tr);
        else table.querySelector('tbody')!.prepend(tr);
        lastAdded.set(after!, tr);
        continue;
      }
      const block = document.createElement('div');
      block.id = `preana-preview-cell-${row.field}`;
      block.setAttribute('style', 'margin:0;padding:1px 5px;font-size:8pt;color:#000000;');
      // text behind a printed label whose field the system has empty (a whole list the system has not): inside that field's own cell,
      // a head project as a head project block, in the order of the signed document
      if (near && after?.endsWith(':label')) {
        if (/^(currentProjects|historyProjects|investmentProjectPlans):label$/.test(after)) writeProjectBlock(block, row.ocrValue);
        else if (entity) {
          slikDrawn.add(entity);
          const parts = diff.filter(r => r.noSystemField && extraAnchorKey(r.field) === after && r.label.startsWith(`${entity}, `) && slikPartOf(r.label));
          block.removeAttribute('id');
          writeSlikEntity(block, parts.map(r => ({id: `preana-preview-cell-${r.field}`, part: slikPartOf(r.label)!, value: r.ocrValue})));
        } else if (after === 'slik:label') writeSlikBlock(block, row.ocrValue);
        else block.textContent = row.ocrValue;
        const previous = lastAdded.get(after);
        if (previous) previous.after(block);
        else (near.tagName === 'TR' ? fillTarget(near, after) : near).appendChild(block);
        lastAdded.set(after, block);
        continue;
      }
      // rows of a table the system has empty: into that table, as the form prints them; what is no row stays text under the table
      const kind = after ? TABLE_AFTER.exec(after)?.[1] : undefined;
      const grid = kind && near ? (near.tagName === 'TABLE' ? (near as HTMLTableElement) : near.querySelector('table')) : null;
      if (kind && grid) {
        const id = `preana-preview-cell-${row.field}`;
        const rest = writeTableRows(grid, kind as 'milestones' | 'unitComposition' | 'competition', row.ocrValue, id);
        if (rest.length) {
          const note = document.createElement('div');
          note.setAttribute('style', 'margin:0;padding:1px 5px;font-size:8pt;color:#000000;');
          note.textContent = rest.join(' ');
          // text that is no row of the table (the sign-off block under the competition table) stands under it, in the order of the document
          if (!copy.querySelector(`#${CSS.escape(id)}`)) note.id = id;
          const chain = `@${after}:after`;
          (lastAdded.get(chain) || grid).after(note);
          lastAdded.set(chain, note);
        }
        continue;
      }
      block.textContent = row.ocrValue;
      // more text under the same anchor keeps the order of the signed document
      const chain = `@${near ? after : `section-${row.sectionId}`}`;
      const previous = lastAdded.get(chain);
      if (previous) previous.after(block);
      else insertNear(anchor, block, !!near);
      lastAdded.set(chain, block);
    }
    for (const row of diff.filter(r => !r.noSystemField)) {
      if (row.field === 'uboInformation') {
        writeUboInformation(copy, row.ocrValue);
        continue;
      }
      const el = findPreviewCell(copy, row.field);
      if (!el || el.querySelector('img, svg, canvas')) continue;
      const text = row.ocrValue || (row.detail === 'NOT_READ' ? 'Not read' : '');
      if (PROJECT_KEY.test(row.field) && text) {
        writeProjectBlock(el, text, el.querySelector('[id$="-head"]')?.textContent || '');
        continue;
      }
      // a head project the signed document does not have: the whole block is empty (its head name too), at the height of the system block
      if (PROJECT_KEY.test(row.field)) {
        const h = findPreviewCell(src, row.field)?.getBoundingClientRect().height || 0;
        el.replaceChildren();
        if (h) el.style.minHeight = `${Math.round(h)}px`;
        continue;
      }
      // a signatory box holds the name, the position and the date one under the other: each is written in its own line of the box
      const sig = /^signatory-\d+-(name|position)$/.exec(row.field);
      if (sig) {
        const line = el.children[sig[1] === 'name' ? 0 : 1] as HTMLElement | undefined;
        if (line) {
          line.style.whiteSpace = 'pre-line';
          line.textContent = text;
        }
        continue;
      }
      // a lender row: name, plafond and rate in their columns; a lender the signed document has not is an empty row, no system text stays
      if (el.tagName === 'TR' && LENDER_KEY.test(row.field)) {
        writeLenderRow(el, row.ocrValue);
        // an empty row keeps the height of the system row, so each lender the paper has not stays a row of its own
        const h = findPreviewCell(src, row.field)?.getBoundingClientRect().height || 0;
        if (h && !row.ocrValue) el.style.height = `${Math.round(h)}px`;
        continue;
      }
      // the grand total row prints "Grand Total" in its first column: only the amount read goes in the amount column
      if (el.tagName === 'TR' && /^slik-\d+-total$/.test(row.field)) {
        fillText(fillTarget(el, row.field), text.replace(/^\s*grand\s*total\s*/i, '').replace(/\s+-\s*$/, ''));
        continue;
      }
      const target = fillTarget(el, row.field);
      // an empty cell keeps the height of the system cell, so its box stays visible
      const srcEl = findPreviewCell(src, row.field);
      const h = (srcEl ? fillTarget(srcEl, row.field) : null)?.getBoundingClientRect().height || 0;
      if (h && !text) target.style.minHeight = `${Math.round(h)}px`;
      fillText(target, text);
    }
    setHtml(copy.innerHTML);
  }, [rows, systemForm, systemNames, zoom]);

  // after the copy is on the screen: the differing fields are tinted, the focused one gets the spotlight
  useLayoutEffect(() => {
    const shown = shownRef.current;
    if (!shown) return;
    const diff = rows.filter(r => r.status !== 'match');
    const undo = leafCells(shown, diff.map(r => r.field)).map(el => tintCell(el, 'ocr'));
    let clean: (() => void) | null = null;
    if (focusKeys?.length) {
      const els = focusKeys.map(k => findPreviewCell(shown, k)).filter((e): e is HTMLElement => !!e);
      const picked = rows.filter(r => focusKeys.includes(r.field));
      const text = picked.map(r => r.ocrValue).filter(Boolean).join(' ');
      if (els.length) clean = spotlight(shown, els, text || (picked.some(r => r.detail === 'NOT_READ') ? 'Not read' : 'Empty'), 'ocr');
    }
    return () => {
      undo.forEach(f => f());
      clean?.();
    };
  }, [html, rows, focusKeys?.join('|')]);

  return (
    <>
      <div ref={sourceRef} aria-hidden style={{position: 'absolute', left: -100000, top: 0, visibility: 'hidden', pointerEvents: 'none'}}>
        <PreAnalysisStaticDocument data={systemForm} names={systemNames} zoom={zoom} tone="signed" scroll={false} />
      </div>
      <div ref={shownRef} dangerouslySetInnerHTML={{__html: html}} />
    </>
  );
}
