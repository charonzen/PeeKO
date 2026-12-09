import { escapeHtml } from './html.js';
import { icon } from './icons.js';
import { actionButton } from './settings-controls.js';

export function emptyState({ title, description = '', progress, iconName, className = '', loading = false, action, secondaryAction, shortcut }) {
  const hint = shortcut
    ? `<p class="empty-state-shortcut"><span>${escapeHtml(shortcut.before)}</span><kbd class="ui-key-capsule" aria-hidden="true">${icon(shortcut.iconName)}</kbd><span>${escapeHtml(shortcut.after)}</span></p>`
    : progress ? `<p id="firstSyncProgress" class="dialog-progress">${escapeHtml(progress)}</p>`
      : description ? `<p>${escapeHtml(description)}</p>` : '';
  return `<div class="empty-state ${className}"${loading ? ' role="status"' : ''}><div class="empty-state-copy">${iconName ? icon(iconName) : ''}<strong>${escapeHtml(title)}</strong>${hint}${secondaryAction ? `<div class="empty-state-actions">${actionButton(action)}${actionButton(secondaryAction)}</div>` : action ? actionButton(action) : ''}</div></div>`;
}
