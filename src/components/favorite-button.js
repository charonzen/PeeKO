import { escapeHtml } from './html.js';
import { icon } from './icons.js';

const labelFor = saved => saved ? '取消收藏' : '收藏';

export function favoriteButton(id, saved, className) {
  const label = labelFor(saved);
  return `<button class="${className} favorite-button${saved ? ' is-active' : ''}" type="button" data-favorite-id="${escapeHtml(id)}" aria-label="${label}" aria-pressed="${saved}" data-tooltip="${label}">${icon('bookmark')}</button>`;
}

export function syncFavoriteButton(button, saved) {
  const label = labelFor(saved);
  button.classList.toggle('is-active', saved);
  button.setAttribute('aria-pressed', String(saved));
  button.setAttribute('aria-label', label);
  button.dataset.tooltip = label;
}
