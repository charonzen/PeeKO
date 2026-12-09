import { icon } from "./icons.js";
import { escapeHtml } from './html.js';

export function actionButton({ id, label, primary = false, expanded, controls, iconName }) {
  return `<button id="${escapeHtml(id)}" class="${primary ? 'primary' : 'secondary'}-button" type="button"${expanded === undefined ? "" : ` aria-expanded="${Boolean(expanded)}" aria-controls="${escapeHtml(controls)}"`}>${iconName ? icon(iconName) : ""}${escapeHtml(label)}</button>`;
}

export function settingSelect({ id, label, values, selected, unit = "", labels = {}, counts = {}, triggerContent, triggerClass = "settings-select-trigger", align = "end" }) {
  const current = values.includes(selected) ? selected : values[0];
  const optionLabel = value => labels[value] || [value, unit].filter(Boolean).join(' ');
  const currentLabel = escapeHtml(optionLabel(current));
  const options = values.map(value =>
    `<option value="${escapeHtml(value)}"${value === current ? ' selected' : ''}${counts[value] == null ? '' : ` data-count="${escapeHtml(counts[value])}"`}>${escapeHtml(optionLabel(value))}</option>`);
  return `<div class="settings-select-shell">
    <select id="${escapeHtml(id)}" class="settings-select" aria-label="${escapeHtml(label)}" hidden>${options.join('')}</select>
    <button type="button" class="${escapeHtml(triggerClass)}" data-select-align="${escapeHtml(align)}" data-select-id="${escapeHtml(id)}" data-select-label="${escapeHtml(label)}" aria-label="${escapeHtml(label)}，${currentLabel}" aria-expanded="false" aria-haspopup="menu">
      ${triggerContent ?? `<span>${currentLabel}</span>`}${icon('chevron-down')}
    </button>
  </div>`;
}

// BooMO's compact glass selector: 36px high, 4px inset and a sliding indicator.
export function segmentedControl({ id, label, attribute, values, selected, unit = "", labels = {} }) {
  const index = Math.max(0, values.indexOf(selected));
  return `<div id="${escapeHtml(id)}" class="settings-options glass-selector" role="group" aria-label="${escapeHtml(label)}"><span class="selector-decoration" aria-hidden="true" data-preserve-children="true"><span class="selector-optics"><span class="selector-surface"></span></span><span class="sliding-indicator"></span></span>${values.map((value, i) => `<button type="button" ${attribute}="${value}" aria-pressed="${i === index}" class="${i === index ? 'is-active' : ''}">${escapeHtml(labels[value] || [value, unit].filter(Boolean).join(" "))}</button>`).join('')}</div>`;
}

export function settingRow({ id, title, description, descriptionAction, content = '', leading }) {
  const heading = `<strong id="${escapeHtml(id)}">${escapeHtml(title)}</strong>`;
  const subtitle = descriptionAction || (description ? escapeHtml(description) : '');
  const copy = `<div class="settings-row-copy">${heading}
    ${subtitle ? `<p>${subtitle}</p>` : ''}</div>`;
  const identity = leading ? `<div class="settings-row-identity">${leading}${copy}</div>` : copy;
  return `<div class="settings-row">${identity}${content}</div>`;
}

export function settingsProfileLink({ text, id, url }) {
  const target = id
    ? `id="${escapeHtml(id)}" data-tooltip="打开微博"`
    : `data-open-profile="${escapeHtml(url)}" data-weibo-source`;
  return `<button type="button" class="profile-link" ${target}><span>${escapeHtml(text)}</span>${icon('arrow-up-right')}</button>`;
}

export function settingsStatusButton({ id, text, tooltip, label = tooltip, checking, glyph = 'refresh', indicator }) {
  const dot = indicator === undefined ? ''
    : `<span class="settings-status-dot${indicator ? ' is-ready' : ''}" aria-hidden="true"></span>`;
  return `<button id="${escapeHtml(id)}" type="button" class="secondary-button settings-status-button${checking ? ' is-checking' : ''}"
    aria-label="${escapeHtml(label)}" data-tooltip="${escapeHtml(tooltip)}"${checking ? ' disabled' : ''}>
    ${dot}${escapeHtml(text)}${icon(glyph)}
  </button>`;
}
