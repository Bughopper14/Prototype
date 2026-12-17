import {useCallback, useLayoutEffect, useMemo, useState, type CSSProperties, type RefObject} from 'react';

export interface ViewportPopoverOptions {
  /** Fallback width in px before panelRef mounts or if offsetWidth is 0 (default 260). */
  fallbackWidth?: number;
  /** Fallback natural height in px before panelRef mounts (default 320). */
  fallbackHeight?: number;
  /** Minimum clamped height in px when space is tight (default 180). */
  minHeight?: number;
  /** Minimum margin from viewport edges in px (default 16). */
  margin?: number;
  /** Gap between trigger element and popover in px (default 6). */
  gap?: number;
  /** Keep popover at least as wide as the trigger button (clamped to viewport). */
  matchTriggerMinWidth?: boolean;
  /** Vertical placement strategy: 'down' (default, always opens below trigger) or 'auto' (flips above when tight). */
  placement?: 'down' | 'auto';
  /** Horizontal alignment relative to trigger: 'left' (default) or 'right' (right-aligned to trigger, clamped to viewport). */
  align?: 'left' | 'right';
}

type PopoverPosition = {
  top: number;
  left: number;
  maxHeight: number;
  maxWidth: number;
  minWidth?: number;
};

/**
 * Dynamically positions a floating filter popover within the viewport:
 * clamps left/maxWidth to screen edges, flips above the trigger when bottom space is insufficient,
 * clamps maxHeight to available space, and updates on resize, scroll, or dynamic content changes.
 */
export function useViewportPopoverPosition(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLElement | null>,
  options: ViewportPopoverOptions = {},
): CSSProperties | undefined {
  const {
    fallbackWidth = 260,
    fallbackHeight = 320,
    minHeight = 180,
    margin = 16,
    gap = 6,
    matchTriggerMinWidth = false,
    placement = 'down',
    align = 'left',
  } = options;

  const [pos, setPos] = useState<PopoverPosition | null>(null);

  const update = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const panelEl = panelRef.current;
    const maxWidth = Math.max(200, window.innerWidth - margin * 2);
    const minWidth = matchTriggerMinWidth
      ? Math.min(Math.max(fallbackWidth, Math.ceil(rect.width)), maxWidth)
      : undefined;

    let naturalHeight = fallbackHeight;
    let width = Math.min(minWidth ?? fallbackWidth, maxWidth);

    if (panelEl) {
      const prevMaxH = panelEl.style.maxHeight;
      const prevMaxW = panelEl.style.maxWidth;
      const prevMinW = panelEl.style.minWidth;

      // Preserve inner scroll positions (e.g. when expanding a team inside a scrolled list)
      // because temporarily unclamping maxHeight can reset child scrollTop to 0 during layout.
      const savedScrolls: Array<{el: HTMLElement; top: number; left: number}> = [];
      if (panelEl.scrollTop || panelEl.scrollLeft) {
        savedScrolls.push({el: panelEl, top: panelEl.scrollTop, left: panelEl.scrollLeft});
      }
      for (const child of panelEl.querySelectorAll<HTMLElement>('*')) {
        if (child.scrollTop || child.scrollLeft) {
          savedScrolls.push({el: child, top: child.scrollTop, left: child.scrollLeft});
        }
      }

      // Measure unclamped height and viewport-bounded width synchronously before painting.
      panelEl.style.maxHeight = 'none';
      panelEl.style.maxWidth = `${maxWidth}px`;
      if (minWidth !== undefined) {
        panelEl.style.minWidth = `${minWidth}px`;
      }

      naturalHeight = panelEl.scrollHeight || fallbackHeight;
      width = Math.min(panelEl.offsetWidth || fallbackWidth, maxWidth);

      panelEl.style.maxHeight = prevMaxH;
      panelEl.style.maxWidth = prevMaxW;
      panelEl.style.minWidth = prevMinW;

      for (const s of savedScrolls) {
        s.el.scrollTop = s.top;
        s.el.scrollLeft = s.left;
      }
    }

    const maxLeft = Math.max(margin, window.innerWidth - width - margin);
    const rawLeft = align === 'right' ? rect.right - width : rect.left;
    const left = Math.round(Math.min(Math.max(rawLeft, margin), maxLeft));

    const spaceBelow = window.innerHeight - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const openAbove = placement === 'auto' && spaceBelow < naturalHeight && spaceAbove > spaceBelow;
    const availableHeight = openAbove ? spaceAbove : spaceBelow;
    const maxViewportHeight = Math.max(120, window.innerHeight - margin * 2);
    const effectiveMinHeight =
      placement === 'down'
        ? Math.min(minHeight, Math.max(80, spaceBelow), maxViewportHeight)
        : Math.min(minHeight, Math.max(140, availableHeight), maxViewportHeight);
    const maxHeight = Math.round(
      Math.max(effectiveMinHeight, Math.min(maxViewportHeight, availableHeight)),
    );
    const renderedHeight = Math.min(naturalHeight, maxHeight);
    const rawTop = openAbove ? rect.top - gap - renderedHeight : rect.bottom + gap;
    const top = Math.round(openAbove ? Math.max(margin, rawTop) : rawTop);

    setPos(prev =>
      prev &&
      prev.top === top &&
      prev.left === left &&
      prev.maxHeight === maxHeight &&
      prev.maxWidth === maxWidth &&
      prev.minWidth === minWidth
        ? prev
        : {top, left, maxHeight, maxWidth, minWidth},
    );
  }, [triggerRef, panelRef, fallbackWidth, fallbackHeight, minHeight, margin, gap, matchTriggerMinWidth, placement, align]);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }

    const handleScroll = (e: Event) => {
      const panelEl = panelRef.current;
      // Ignore scroll events originating inside the popover itself so inner scrolling
      // never triggers a height re-measure or resets scrollTop.
      if (panelEl && e.target instanceof Node && panelEl.contains(e.target)) {
        return;
      }
      update();
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', handleScroll, true);

    const panelEl = panelRef.current;
    let ro: ResizeObserver | undefined;
    let mo: MutationObserver | undefined;
    if (panelEl) {
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(update);
        ro.observe(panelEl);
      }
      if (typeof MutationObserver !== 'undefined') {
        mo = new MutationObserver(update);
        mo.observe(panelEl, {childList: true, subtree: true});
      }
    }

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', handleScroll, true);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [open, update, panelRef]);

  return useMemo<CSSProperties | undefined>(() => {
    if (!open) return undefined;
    if (!pos) {
      return {position: 'fixed', top: 0, left: 0, visibility: 'hidden'};
    }
    return {
      position: 'fixed',
      top: pos.top,
      left: pos.left,
      right: 'auto',
      bottom: 'auto',
      maxHeight: pos.maxHeight,
      maxWidth: pos.maxWidth,
      ...(pos.minWidth !== undefined ? {minWidth: pos.minWidth} : {}),
    };
  }, [open, pos]);
}
