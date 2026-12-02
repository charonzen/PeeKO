import { escapeHtml } from './html.js';
import { icon } from './icons.js';

export function iconButton({ id, label, glyph, tooltip = label, className = 'icon-button toolbar-circle', attributes = {} }) {
  const extra = Object.entries(attributes).map(([key, value]) =>
    value === true ? ` ${key}` : ` ${key}="${escapeHtml(value)}"`).join('');
  return `<button${id ? ` id="${escapeHtml(id)}"` : ''} class="${escapeHtml(className)}" type="button" data-tooltip="${escapeHtml(tooltip)}" aria-label="${escapeHtml(label)}"${extra}>${icon(glyph)}</button>`;
}
