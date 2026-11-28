import { icon } from "./icons.js";
import { escapeHtml } from './html.js';

export function enterKeyHint() {
  return `<kbd class="ui-input-confirm-hint" aria-hidden="true">${icon('enter')}</kbd>`;
}

export function actionButton({ id, label, primary = false, expanded, controls, iconName }) {
  return `<button id="${escapeHtml(id)}" class="${primary ? 'primary' : 'secondary'}-button" type="button"${expanded === undefined ? "" : ` aria-expanded="${Boolean(expanded)}" aria-controls="${escapeHtml(controls)}"`}>${iconName ? icon(iconName) : ""}${escapeHtml(label)}</button>`;
}

export function settingSelect({ id, label, values, selected, unit = "", labels = {} }) {
  const current = values.includes(selected) ? selected : values[0];
  const optionLabel = value => labels[value] || [value, unit].filter(Boolean).join(' ');
  const currentLabel = escapeHtml(optionLabel(current));
  const options = values.map(value =>
    `<option value="${escapeHtml(value)}"${value === current ? ' selected' : ''}>${escapeHtml(optionLabel(value))}</option>`);
  return `<div class="settings-select-shell">
    <select id="${escapeHtml(id)}" class="settings-select" aria-label="${escapeHtml(label)}" hidden>${options.join('')}</select>
    <button type="button" class="settings-select-trigger" data-select-id="${escapeHtml(id)}" data-select-label="${escapeHtml(label)}" aria-label="${escapeHtml(label)}，${currentLabel}" aria-expanded="false" aria-haspopup="menu">
      <span>${currentLabel}</span>${icon('chevron-down')}
    </button>
  </div>`;
}

// BooMO's compact glass selector: 36px high, 4px inset and a sliding indicator.
export function segmentedControl({ id, label, attribute, values, selected, unit = "", labels = {} }) {
  const index = Math.max(0, values.indexOf(selected));
  return `<div id="${escapeHtml(id)}" class="settings-options glass-selector" role="group" aria-label="${escapeHtml(label)}"><span class="selector-decoration" aria-hidden="true" data-preserve-children="true"><span class="selector-optics"><span class="selector-surface"></span></span><span class="sliding-indicator"></span></span>${values.map((value, i) => `<button type="button" ${attribute}="${value}" aria-pressed="${i === index}" class="${i === index ? 'is-active' : ''}">${escapeHtml(labels[value] || [value, unit].filter(Boolean).join(" "))}</button>`).join('')}</div>`;
}

export function settingRow({ id, title, description, content, leading }) {
  const copy = `<div class="settings-row-copy"><strong id="${escapeHtml(id)}">${escapeHtml(title)}</strong>${description ? `<p>${escapeHtml(description)}</p>` : ''}</div>`;
  const identity = leading ? `<div class="settings-row-identity">${leading}${copy}</div>` : copy;
  return `<div class="settings-row">${identity}${content}</div>`;
}
