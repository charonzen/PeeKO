import { enterMenu, exitMenu } from './menu-motion.js';
import { anchoredPosition, anchoredSpacing } from './anchored-position.js';
import { icon } from '../components/icons.js';

export function bindSettingsSelectMenus({ app, workspace, signal }) {
  const triggers = app.querySelectorAll('.settings-select-trigger');
  if (!triggers.length) return;
  const doc = app.ownerDocument;
  const view = doc.defaultView;
  let activeTrigger;
  let menu;

  function close(restoreFocus = false) {
    if (!menu) return;
    const closing = menu;
    menu = undefined;
    exitMenu(closing, () => closing.remove());
    activeTrigger.setAttribute('aria-expanded', 'false');
    activeTrigger.removeAttribute('aria-controls');
    if (restoreFocus) activeTrigger.focus({ preventScroll:true });
    activeTrigger = undefined;
  }

  for (const trigger of triggers) {
    const select = doc.getElementById(trigger.dataset.selectId);
    trigger.disabled = select.disabled;
    function choose(option) {
      if (signal.aborted || !option || option.value === select.value) return;
      select.value = option.value;
      select.dispatchEvent(new view.Event('change'));
    }
    function openWebMenu(options) {
      activeTrigger = trigger;
      menu = doc.createElement('div');
      menu.id = `${select.id}Menu`;
      doc.getElementById(menu.id)?.remove();
      menu.className = 'anchored-popover settings-select-menu';
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-label', trigger.dataset.selectLabel);
      for (const option of options) {
        const selected = option.value === select.value;
        const item = doc.createElement('button');
        item.type = 'button';
        item.setAttribute('role', 'menuitemradio');
        item.setAttribute('aria-checked', String(selected));
        item.textContent = option.textContent;
        if (selected) item.insertAdjacentHTML('beforeend', icon('check'));
        item.addEventListener('click', () => {
          close(true);
          choose(option);
        });
        menu.append(item);
      }
      doc.body.append(menu);
      const rect = trigger.getBoundingClientRect();
      const position = anchoredPosition(rect, menu, view, anchoredSpacing(view.getComputedStyle(menu)),
        { preferAbove:false, align:'end', constrainHeight:true });
      Object.assign(menu.style, { left:`${position.left}px`, top:`${position.top}px`, maxHeight:`${position.availableHeight}px` });
      trigger.setAttribute('aria-controls', menu.id);
      trigger.setAttribute('aria-expanded', 'true');
      enterMenu(menu, trigger);
      (menu.querySelector('[aria-checked="true"]') || menu.firstElementChild)?.focus({ preventScroll:true });
    }
    trigger.addEventListener('click', () => {
      const wasOpen = activeTrigger === trigger;
      close();
      if (wasOpen || trigger.disabled) return;
      openWebMenu([...select.options]);
    }, { signal });
  }

  doc.addEventListener('pointerdown', event => {
    if (menu && !menu.contains(event.target) && !activeTrigger.contains(event.target)) close();
  }, { signal });
  doc.addEventListener('keydown', event => {
    if (!menu) return;
    if (event.key === 'Tab') { close(true); return; }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      close(true);
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) || !menu.contains(event.target)) return;
    event.preventDefault();
    const items = [...menu.children];
    const index = items.indexOf(event.target);
    const target = { Home:0, End:items.length - 1, ArrowUp:index - 1, ArrowDown:index + 1 }[event.key];
    items[(target + items.length) % items.length]?.focus();
  }, { capture:true, signal });
  workspace?.addEventListener('scroll', () => close(), { passive:true, signal });
  view.addEventListener('resize', () => close(), { signal });
  signal.addEventListener('abort', () => close(), { once:true });
}
