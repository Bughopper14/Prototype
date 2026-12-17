/**
 * Rules that judge each character (Master Data > Business Rules: the special characters rules, "No digits", "No letters" and "No spaces") also act while typing: a character such a rule refuses is not typed in, and a paste drops it.
 * The "at most" rules of a number (At most, Less than) act the same way: what would go over the limit is not typed in, and a short note
 * ("Maximum 100") shows under the input for a moment. A length rule does not stop typing: its message shows under the input instead.
 * One listener for the whole page; the input says which field it is by `data-field` (or `data-rule-fields`, several codes
 * separated by spaces, for one input that fills several fields) on itself or a parent. A rule that applies only when
 * another field has a value is not used here: it still shows its message under the input.
 */
import {blocksTyping, fieldRuleError, typingLimitBreak, type AttachedRule} from '@liugong/shared';
import {useEffect, useRef} from 'react';
import {rulesOf, useAttachedRules} from './rules-store';

const fieldCodesOf = (target: EventTarget | null): string[] => {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return [];
  if (target instanceof HTMLInputElement && !['text', 'search', 'email', 'tel', 'url', ''].includes(target.type)) return [];
  const holder = target.closest<HTMLElement>('[data-rule-fields],[data-field]');
  if (!holder) return [];
  return (holder.dataset.ruleFields || holder.dataset.field || '').split(/\s+/).filter(Boolean);
};

/** The text with every character a special characters rule of these fields refuses taken out. */
export function keepAllowedChars(rules: AttachedRule[], codes: string[], text: string): string {
  const checks = codes
    .map(code => [code, rulesOf(rules, code).filter(r => blocksTyping(r.operatorCode) && !r.conditionFieldCode)] as const)
    .filter(([, list]) => list.length);
  if (!checks.length) return text;
  return [...text].filter(c => checks.every(([code, list]) => !fieldRuleError(code, list, c))).join('');
}

/** The part of `text` that can go in at the cursor without going over an "at most" rule, and the note to show when some of it cannot. */
export function fitTypingLimits(rules: AttachedRule[], codes: string[], before: string, text: string, after: string): {kept: string; note: string} {
  const lists = codes.map(code => [code, rulesOf(rules, code)] as const).filter(([, list]) => list.length);
  const breakOf = (t: string) => {
    for (const [code, list] of lists) {
      const note = typingLimitBreak(code, list, before + t + after);
      if (note) return note;
    }
    return '';
  };
  const note = breakOf(text);
  if (!note) return {kept: text, note: ''};
  // a paste keeps what still fits (like a length cap); a single typed character is simply not typed
  const chars = [...text];
  for (let n = chars.length - 1; n > 0; n--) if (!breakOf(chars.slice(0, n).join(''))) return {kept: chars.slice(0, n).join(''), note};
  return {kept: '', note};
}

let noteBox: HTMLDivElement | null = null;
let noteTimer: ReturnType<typeof setTimeout> | undefined;
/** A short note right under the input (for the limit a typed character went over); it goes away after a moment or when the input loses focus. */
function showTypingNote(input: HTMLElement, note: string) {
  if (!noteBox) {
    noteBox = document.createElement('div');
    noteBox.className = 'input-validation-error';
    noteBox.setAttribute('role', 'status');
    Object.assign(noteBox.style, {position: 'fixed', zIndex: '100000', pointerEvents: 'none', fontSize: '11px', padding: '2px 6px', borderRadius: '4px', background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,0.15)'});
    document.body.appendChild(noteBox);
  }
  const box = input.getBoundingClientRect();
  noteBox.textContent = note;
  noteBox.style.left = `${Math.round(box.left)}px`;
  noteBox.style.top = `${Math.round(box.bottom + 2)}px`;
  noteBox.style.display = 'block';
  const hide = () => {
    if (noteBox) noteBox.style.display = 'none';
    input.removeEventListener('blur', hide);
  };
  input.addEventListener('blur', hide);
  clearTimeout(noteTimer);
  noteTimer = setTimeout(hide, 2500);
}

export function useRuleCharFilter() {
  const rules = useAttachedRules();
  const latest = useRef(rules);
  latest.current = rules;
  useEffect(() => {
    const insert = (e: Event, text: string) => {
      const codes = fieldCodesOf(e.target);
      if (!codes.length) return;
      const allowed = keepAllowedChars(latest.current, codes, text);
      const input = e.target as HTMLInputElement | HTMLTextAreaElement;
      const value = input.value ?? '';
      const start = input.selectionStart ?? value.length;
      const end = input.selectionEnd ?? value.length;
      const {kept, note} = fitTypingLimits(latest.current, codes, value.slice(0, start), allowed, value.slice(end));
      if (note) showTypingNote(input, note);
      if (kept === text) return;
      e.preventDefault();
      // the input's own paste handler would put the whole text in again
      e.stopPropagation();
      // the allowed part goes in through the browser, so the input's own change handler sees it like typing
      if (kept) document.execCommand('insertText', false, kept);
    };
    const onBeforeInput = (e: InputEvent) => {
      if ((e.inputType === 'insertText' || e.inputType === 'insertReplacementText') && e.data) insert(e, e.data);
    };
    const onPaste = (e: ClipboardEvent) => insert(e, e.clipboardData?.getData('text') ?? '');
    const onDrop = (e: DragEvent) => {
      const text = e.dataTransfer?.getData('text') ?? '';
      if (text && fieldCodesOf(e.target).length && keepAllowedChars(latest.current, fieldCodesOf(e.target), text) !== text) e.preventDefault();
    };
    document.addEventListener('beforeinput', onBeforeInput, true);
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('drop', onDrop, true);
    return () => {
      document.removeEventListener('beforeinput', onBeforeInput, true);
      document.removeEventListener('paste', onPaste, true);
      document.removeEventListener('drop', onDrop, true);
    };
  }, []);
}
