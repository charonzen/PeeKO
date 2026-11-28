import { escapeHtml } from './html.js';
import { icon } from './icons.js';
import { actionButton } from './settings-controls.js';

export function emptyState({ title, description = '', iconName, className = '', loading = false, action }) {
  return `<div class="empty-state ${className}"${loading ? ' role="status"' : ''}><div class="empty-state-copy">${iconName ? icon(iconName) : ''}<strong>${escapeHtml(title)}</strong>${description ? `<p>${escapeHtml(description)}</p>` : ''}${action ? actionButton(action) : ''}</div></div>`;
}
