/**
 * SafeHtml: renders HTML from the rich text editors after cleaning it with shared/lib/sanitize-html (safeHtml).
 * Props: html (unknown, anything is turned into text), className, style, as (tag name, default 'div').
 */
import {createElement} from 'react';
import {safeHtml} from '@/shared/lib/sanitize-html';

export function SafeHtml({
  html,
  className,
  style,
  as = 'div',
}: {
  html: unknown;
  className?: string;
  style?: React.CSSProperties;
  as?: keyof React.JSX.IntrinsicElements;
}) {
  return createElement(as, {className, style, dangerouslySetInnerHTML: {__html: safeHtml(html)}});
}
