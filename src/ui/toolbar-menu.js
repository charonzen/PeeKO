import { enterMenu, exitMenu } from './menu-motion.js';

export function bindToolbarMenu({ header, listen, clearUnread, importSubscriptions, exportSubscriptions }) {
  const document = header?.ownerDocument;
  const moreButton = header?.querySelector('[data-toolbar-more]');
  const menu = moreButton && document.getElementById(moreButton.getAttribute('aria-controls'));
  if (moreButton && menu) {
    const setMenuOpen = open => {
      moreButton.setAttribute('aria-expanded', String(open));
      moreButton.toggleAttribute('data-tooltip-suppressed', open);
      if (open) {
        menu.hidden = false;
        enterMenu(menu, moreButton);
        menu.querySelector('button')?.focus({ preventScroll:true });
      } else {
        exitMenu(menu, () => { menu.hidden = true; });
      }
    };
    const isMenuOpen = () => moreButton.getAttribute('aria-expanded') === 'true';
    listen(moreButton, 'click', () => setMenuOpen(!isMenuOpen()));
    listen(document, 'pointerdown', event => {
      if (isMenuOpen() && !moreButton.contains(event.target) && !menu.contains(event.target)) setMenuOpen(false);
    });
    listen(header, 'keydown', event => {
      if (event.key !== 'Escape' || !isMenuOpen()) return;
      event.preventDefault();
      event.stopPropagation();
      setMenuOpen(false);
      moreButton.focus({ preventScroll:true });
    });
    listen(menu.querySelector('#clearUnreadButton'), 'click', () => {
      setMenuOpen(false);
      moreButton.focus({ preventScroll:true });
      clearUnread();
    });
    listen(menu.querySelector('#importSubscriptions'), 'click', () => { setMenuOpen(false); importSubscriptions?.(); });
    listen(menu.querySelector('#exportSubscriptions'), 'click', () => { setMenuOpen(false); exportSubscriptions?.(); });
  }
}
