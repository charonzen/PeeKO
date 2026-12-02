import { exitMenu } from '../ui/menu-motion.js';
import { showAnchoredMenu } from '../ui/anchored-menu.js';
import { localDetails } from '../services/work-display.js';
import { icon } from './icons.js';
import { escapeHtml } from './html.js';

export function sourceEntries(post) {
  const sources = new Map();
  for (const source of post.sources || [post]) {
    const { originalUrl, author } = source;
    if (originalUrl && !sources.has(originalUrl)) {
      sources.set(originalUrl, [originalUrl, author || '微博来源', localDetails(source).sourceEpisode]);
    }
  }
  return [...sources.values()];
}

export function sourceControl(entries, buttonClass) {
  if (!entries.length) return '';
  const action = entries.length === 1
    ? `data-download-url="${escapeHtml(entries[0][0])}"`
    : `data-source-entries="${escapeHtml(JSON.stringify(entries))}" aria-expanded="false"`;
  return `<button class="${buttonClass}" type="button" ${action} aria-label="打开原微博" data-tooltip="打开原微博">${icon('arrow-up-right')}</button>`;
}

export function createSourceMenu({ root, openUrl, beforeOpen = () => {} }) {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const menu = doc.createElement('div');
  menu.id = 'postSourceMenu';
  menu.className = 'anchored-popover post-source-menu';
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-label', '微博来源');
  let anchor;

  function close(restoreFocus = false) {
    if (!anchor) return false;
    const button = anchor;
    anchor = null;
    exitMenu(menu, () => menu.remove());
    button.setAttribute('aria-expanded', 'false');
    button.removeAttribute('aria-controls');
    button.removeAttribute('data-tooltip-suppressed');
    if (restoreFocus) button.focus({ preventScroll:true });
    return true;
  }

  function show(button) {
    beforeOpen();
    const entries = JSON.parse(button.dataset.sourceEntries);
    anchor = button;
    menu.setAttribute('aria-label', button.dataset.linkMenuLabel || '微博来源');
    menu.classList.toggle('is-compact', Boolean(button.dataset.linkMenuLabel));
    menu.innerHTML = entries.map(([url, author, episode, glyph], index) =>
      `<button type="button" data-source-url="${escapeHtml(url)}" data-link-index="${index}">${glyph ? icon(glyph) : ''}<span class="post-source-author">${escapeHtml(author)}</span>${episode ? ` <span class="post-source-episode">${escapeHtml(episode)}</span>` : ''}</button>`).join('');
    showAnchoredMenu(menu, button, { constrainHeight:true, heightLimit:'--source-menu-space' });
    button.setAttribute('data-tooltip-suppressed', '');
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-controls', menu.id);
    menu.querySelector('button')?.focus({ preventScroll:true });
  }

  const listeners = new AbortController();
  const listen = (target, type, handler, options = {}) => target.addEventListener(type, handler, { ...options, signal:listeners.signal });
  listen(doc, 'click', event => {
    const button = event.target.closest?.('button');
    if (button?.dataset.sourceUrl && menu.contains(button)) {
      const entries = anchor && JSON.parse(anchor.dataset.sourceEntries);
      const url = entries?.[Number(button.dataset.linkIndex)]?.[0] || button.dataset.sourceUrl;
      close(true);
      openUrl(url);
      return;
    }
    if (menu.contains(event.target)) return;
    const wasOpen = anchor && anchor === button;
    close();
    if (!wasOpen && button?.dataset.sourceEntries && !button.disabled && root.contains(button)) show(button);
  });
  listen(doc, 'keydown', event => {
    if (!anchor || event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      close(true);
    }
    if (event.key === 'Tab') {
      const items = [...menu.querySelectorAll('button')];
      const next = items.indexOf(doc.activeElement) + (event.shiftKey ? -1 : 1);
      if (items[next]) {
        event.preventDefault();
        event.stopImmediatePropagation();
        items[next].focus({ preventScroll:true });
      } else {
        close(true);
      }
    }
  }, { capture:true });
  listen(doc, 'scroll', event => { if (anchor && !menu.contains(event.target)) close(); }, { capture:true, passive:true });
  listen(view, 'resize', () => close());

  return { close, destroy() { close(); listeners.abort(); } };
}
