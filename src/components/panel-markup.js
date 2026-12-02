import { escapeHtml } from './html.js';
import { icon } from './icons.js';

export const dialogHint = '<p class="ui-dialog-hint">按 <kbd class="ui-key-capsule">Esc</kbd> 退出</p>';

export function panelMarkup({ id, label, labelledBy, dialogClass = '', content }) {
  const name = labelledBy ? `aria-labelledby="${escapeHtml(labelledBy)}"` : `aria-label="${escapeHtml(label)}"`;
  return `<div${id ? ` id="${escapeHtml(id)}"` : ''} class="panel-overlay"><div class="ui-mask-layer" aria-hidden="true"></div>
    <div class="ui-centered-dialog ui-panel-dialog${dialogClass ? ` ${escapeHtml(dialogClass)}` : ''}" role="dialog" aria-modal="false" ${name}>${content}</div></div>`;
}

export function floatingInputForm({ formId, inputId, label }) {
  const text = escapeHtml(label);
  return `<form${formId ? ` id="${escapeHtml(formId)}"` : ''} class="floating-input-shell ui-dialog-content" novalidate>
    <input${inputId ? ` id="${escapeHtml(inputId)}"` : ''} class="ui-text-input" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="${text}" placeholder="${text}" required aria-keyshortcuts="Enter" />
    <kbd class="ui-input-confirm-hint" aria-hidden="true">${icon('enter')}</kbd>
  </form>`;
}
