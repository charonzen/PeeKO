import { t } from '../services/language.js';
import { exitMenu } from '../ui/menu-motion.js';
import { showAnchoredMenu } from '../ui/anchored-menu.js';
import { createSlidingIndicators } from '../ui/sliding-indicators.js';
import { iconButton } from './icon-button.js';
import { segmentedControl } from './settings-controls.js';

const storageKey = 'peeko.posterLayout';
const sizes = ['small', 'medium', 'large'];

const panelId = 'layoutPopover';

export function layoutButton() {
  return iconButton({ id:'layoutToggle', label:t('调整布局'), glyph:'layout-grid',
    attributes:{ 'aria-haspopup':'dialog', 'aria-controls':panelId, 'aria-expanded':'false' } });
}

export function createLayoutPopover({ root, storage, onSizeChange = () => {}, onTagsChange = () => {}, beforeOpen = () => {} }) {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  let saved;
  try { saved = JSON.parse(storage.getItem(storageKey)); } catch { /* Defaults also work without storage. */ }
  let size = sizes.includes(saved?.size) ? saved.size : 'medium';
  let showTags = saved?.showTags !== false;
  let anchor;

  const panel = doc.createElement('div');
  panel.id = panelId;
  panel.className = 'anchored-popover layout-popover';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', t('卡片布局'));
  panel.innerHTML = `<div class="layout-option"><span>${t('卡片尺寸')}</span>
    ${segmentedControl({ id:'layoutCardSize', label:t('卡片尺寸'), attribute:'data-layout-size', values:sizes, selected:size, labels:{ small:t('小'), medium:t('中'), large:t('大') } })}
  </div><div class="layout-option"><span id="layoutTagsLabel">${t('显示标签')}</span>
    <button class="ui-switch" type="button" role="switch" aria-labelledby="layoutTagsLabel"><span class="ui-switch-thumb" aria-hidden="true"></span></button>
  </div>`;
  const indicator = createSlidingIndicators(panel);
  const options = [...panel.querySelectorAll('[data-layout-size]')];
  const tags = panel.querySelector('.ui-switch');

  function sync() {
    root.dataset.posterSize = size;
    root.toggleAttribute('data-hide-poster-tags', !showTags);
    for (const option of options) {
      const selected = option.dataset.layoutSize === size;
      option.classList.toggle('is-active', selected);
      option.setAttribute('aria-pressed', String(selected));
    }
    tags.setAttribute('aria-checked', String(showTags));
    if (anchor) indicator.update();
  }
  sync();

  function save() {
    sync();
    try { storage.setItem(storageKey, JSON.stringify({ size, showTags })); } catch { /* Keep the current layout in memory. */ }
  }

  function close(restoreFocus = false) {
    if (!anchor) return;
    const button = anchor;
    anchor = null;
    exitMenu(panel, () => panel.remove());
    indicator.destroy();
    button.setAttribute('aria-expanded', 'false');
    button.removeAttribute('data-tooltip-suppressed');
    if (restoreFocus) button.focus({ preventScroll:true });
  }

  function open(button) {
    panel.setAttribute('aria-label', t('卡片布局'));
    panel.querySelector('.layout-option > span').textContent = t('卡片尺寸');
    panel.querySelector('#layoutCardSize').setAttribute('aria-label', t('卡片尺寸'));
    panel.querySelector('#layoutTagsLabel').textContent = t('显示标签');
    options.forEach((option, index) => { option.textContent = t(['小', '中', '大'][index]); });
    beforeOpen();
    anchor = button;
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('data-tooltip-suppressed', '');
    showAnchoredMenu(panel, button, { align:'start' });
    indicator.update();
    panel.querySelector('.is-active').focus({ preventScroll:true });
  }

  const listeners = new AbortController();
  const listen = (target, type, handler, options = {}) => target.addEventListener(type, handler, { ...options, signal:listeners.signal });
  listen(doc, 'click', event => {
    const button = event.target.closest?.('button');
    if (panel.contains(event.target)) {
      if (button === tags) {
        showTags = !showTags;
        save();
        onTagsChange();
      } else if (options.includes(button) && button.dataset.layoutSize !== size) {
        size = button.dataset.layoutSize;
        save();
        onSizeChange();
      }
      return;
    }
    const wasOpen = anchor && anchor === button;
    close();
    if (!wasOpen && button?.id === 'layoutToggle' && !button.disabled && root.contains(button)) open(button);
  });
  listen(doc, 'keydown', event => {
    if (!anchor || event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close(true);
  }, { capture:true });
  listen(panel, 'focusout', event => {
    if (event.relatedTarget && !panel.contains(event.relatedTarget) && event.relatedTarget !== anchor) close();
  });
  listen(view, 'resize', () => close());

  return { close, destroy() { close(); listeners.abort(); } };
}
