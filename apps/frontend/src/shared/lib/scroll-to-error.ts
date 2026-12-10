/**
 * After a refused save: bring the message into view. The field whose red message (.input-validation-error) appears in the save error
 * comes first, so the user sees the field and its message together and the cursor goes into it; otherwise the fallback (the save banner).
 * A red message that the save error does not mention (an older one elsewhere on the page) is skipped.
 */
export function scrollToSaveError(saveError: string, fallback?: HTMLElement | null) {
  if (!saveError) return;
  window.requestAnimationFrame(() => {
    const messages = [...document.querySelectorAll<HTMLElement>('.input-validation-error')];
    const target = messages.find(m => {
      const text = m.textContent?.trim();
      return !!text && m.offsetParent !== null && saveError.includes(text);
    });
    if (!target) {
      fallback?.scrollIntoView({behavior: 'smooth', block: 'center'});
      return;
    }
    const field = target.closest<HTMLElement>('label, [data-field], .field-group') || target;
    field.scrollIntoView({behavior: 'smooth', block: 'center'});
    field
      .querySelector<HTMLElement>(
        'input:not([disabled]):not([readonly]), textarea:not([disabled]), select:not([disabled])',
      )
      ?.focus({preventScroll: true});
  });
}
