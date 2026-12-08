/**
 * The focus view draws the same spotlight as the FAP (applyFocusSpotlight): a box around the field (blue on the system data, orange on the signed
 * form), the rest of the page dimmed, and a pill above it with the value. `tint` marks every differing field the way the FAP sheet does.
 */
import {paSectionTitle} from '@/modules/crm/preanalysis/lib/pa-section-names';
import {findPreviewCell} from '@/modules/crm/preanalysis/lib/preview-cells';

export type SpotlightTone = 'system' | 'ocr';

/** Elements of the keys, without the ones that hold another of them (a list and its rows would outline twice). */
export function leafCells(root: ParentNode, keys: string[]): HTMLElement[] {
  const found = [...new Set(keys.map(k => findPreviewCell(root, k)).filter((el): el is HTMLElement => !!el))];
  return found.filter(el => !found.some(other => other !== el && el.contains(other)));
}

/** The title bar of a section of the document ("2. PROJECT INFORMATION"); section 1 has none, its anchor is the "No. :" line under the title. Where a text without a field of its own belongs. */
export function sectionAnchor(root: ParentNode, sectionId: string): HTMLElement | null {
  if (sectionId === '1') return findPreviewCell(root, 'preAnalysisNo') || root.querySelector<HTMLElement>('table');
  const title = paSectionTitle(sectionId);
  if (!title) return null;
  const starts = `${sectionId}. ${title}`.toUpperCase();
  return [...root.querySelectorAll<HTMLElement>('div, h2, h3')].find(el => !el.children.length && (el.textContent || '').trim().toUpperCase().startsWith(starts)) || null;
}

/** The orange (system) or red (signed form) tint of a field that differs (user, 2026-12-08). */
export function tintCell(el: HTMLElement, tone: SpotlightTone): () => void {
  const before = {bg: el.style.backgroundColor, outline: el.style.outline, offset: el.style.outlineOffset, shadow: el.style.boxShadow};
  const border = tone === 'ocr' ? '#ef4444' : '#f97316';
  el.style.backgroundColor = tone === 'ocr' ? '#fef2f2' : '#fff7ed';
  el.style.outline = `2px solid ${border}`;
  el.style.outlineOffset = '-2px';
  el.style.boxShadow = `inset 0 0 0 2px ${border}`;
  return () => {
    el.style.backgroundColor = before.bg;
    el.style.outline = before.outline;
    el.style.outlineOffset = before.offset;
    el.style.boxShadow = before.shadow;
  };
}

/** Draws the spotlight over `el` inside `root` and brings it to the middle of the pane that scrolls (`[data-pa-scroll]`). Returns the cleanup. */
export function spotlight(root: HTMLElement, el: HTMLElement, pillText: string, tone: SpotlightTone, scroll = true): () => void {
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  const rr = root.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const color = tone === 'system' ? '#2563eb' : '#f59e0b';
  const layer = document.createElement('div');
  layer.setAttribute('data-pa-spotlight', '1');
  layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:50;overflow:visible;';
  const pad = 4;
  const box = document.createElement('div');
  box.style.cssText = [
    'position:absolute',
    `left:${Math.max(0, r.left - rr.left - pad)}px`,
    `top:${Math.max(0, r.top - rr.top - pad)}px`,
    `width:${r.width + pad * 2}px`,
    `height:${r.height + pad * 2}px`,
    `border:4px solid ${color}`,
    'border-radius:6px',
    `background:${tone === 'system' ? 'rgba(37, 99, 235, 0.08)' : 'rgba(245, 158, 11, 0.12)'}`,
    'box-shadow:0 0 0 99999px rgba(15, 23, 42, 0.18)',
    'box-sizing:border-box',
  ].join(';');
  const pill = document.createElement('div');
  pill.textContent = pillText;
  pill.style.cssText = [
    'position:absolute',
    'left:0',
    'bottom:calc(100% + 8px)',
    `background:${color}`,
    'color:#ffffff',
    "font-family:'Outfit',system-ui,sans-serif",
    'font-size:13px',
    'font-weight:700',
    'line-height:1.25',
    'padding:5px 12px',
    'border-radius:8px',
    'white-space:nowrap',
    'max-width:340px',
    'overflow:hidden',
    'text-overflow:ellipsis',
    'box-shadow:0 6px 18px rgba(15, 23, 42, 0.22)',
  ].join(';');
  box.appendChild(pill);
  layer.appendChild(box);
  root.appendChild(layer);
  const pane = root.closest<HTMLElement>('[data-pa-scroll]');
  if (scroll && pane) {
    const c = pane.getBoundingClientRect();
    // vertical: the field in the middle. Horizontal: stay at the left edge (the row label is there) unless the field is far to the right
    const relLeft = pane.scrollLeft + (r.left - c.left);
    const reachable = relLeft + Math.min(r.width, pane.clientWidth * 0.5) <= pane.clientWidth;
    pane.scrollTo({
      top: Math.max(0, pane.scrollTop + (r.top - c.top) - pane.clientHeight / 2 + r.height / 2),
      left: reachable ? 0 : Math.max(0, relLeft - pane.clientWidth * 0.25),
    });
  }
  return () => layer.remove();
}
