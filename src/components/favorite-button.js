import { t } from '../services/language.js';
import { escapeHtml } from './html.js';
import { icon } from './icons.js';

const labelFor = saved => saved ? t('取消收藏') : t('收藏');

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

export function animateFavoriteButton(button, saved) {
  syncFavoriteButton(button, saved);
  const glyph = button.querySelector('.design-icon');
  if (!glyph?.animate || button.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  return glyph.animate(saved
    ? [{ transform:'scale(.82)' }, { transform:'scale(1.18)', offset:.55 }, { transform:'scale(1)' }]
    : [{ transform:'scale(1)' }, { transform:'scale(.76)', offset:.5 }, { transform:'scale(1)' }],
  { duration:saved ? 230 : 170, easing:'cubic-bezier(.2,.65,.3,1)' }).finished.catch(() => {});
}
