import { createPanelDialog } from '../ui/panel-dialog.js';
import { iconButton } from './icon-button.js';
import { panelMarkup } from './panel-markup.js';

export function createWeiboDrawer({ root, invoke, notify = () => {}, onClose }) {
  const panel = createPanelDialog({ root, layerSelector:"#drawerLayer" });
  let observer;
  let queue = Promise.resolve();
  let closing = false;

  function setBounds(bounds, overlay, url = null) {
    const update = queue.then(() => {
      if (bounds && (panel.element !== overlay || closing)) return;
      return invoke('set_weibo_drawer', { bounds, url });
    });
    queue = update.catch(() => {});
    return update;
  }

  async function dismiss() {
    const overlay = panel.element;
    if (!overlay || closing) return;
    closing = true;
    observer?.disconnect();
    await setBounds(null).catch(() => {});
    if (panel.element !== overlay) return;
    await panel.close({ exit: async () => {
      overlay.classList.add('is-closing');
      await Promise.allSettled(overlay.querySelector('.weibo-drawer').getAnimations().map(animation => animation.finished));
      return true;
    } });
    onClose();
  }

  return {
    open({ url = null, returnFocus = "#loginWeiboButton" } = {}) {
      if (panel.element) return;
      closing = false;
      const content = `<header class="weibo-drawer-header">
        ${iconButton({ id:'closeWeiboDrawer', label:'关闭微博', glyph:'close', attributes:{ 'data-close-dialog':true, 'data-tooltip-side':'right' } })}
        <h2 id="weiboDrawerTitle" class="window-title"><strong>微博</strong></h2>
        ${iconButton({ id:'openWeiboInBrowser', label:'在浏览器中打开', glyph:'globe-01', attributes:{ 'data-tooltip-side':'left' } })}
      </header><div class="weibo-drawer-page"><p role="status">正在打开微博</p></div>`;
      panel.open(panelMarkup({ id:'weiboDrawerOverlay', labelledBy:'weiboDrawerTitle', dialogClass:'weibo-drawer', content }), {
        focus:'#closeWeiboDrawer', returnFocus, onDismiss:dismiss,
        async onOpen(overlay) {
          const drawer = overlay.querySelector('.weibo-drawer');
          const page = overlay.querySelector('.weibo-drawer-page');
          await Promise.allSettled(drawer.getAnimations().map(animation => animation.finished));
          if (panel.element !== overlay || closing) return;
          let previous;
          const resize = () => {
            const { left:x, top:y, width, height } = page.getBoundingClientRect();
            const key = [x, y, width, height].join(':');
            if (key === previous || !width || !height) return;
            previous = key;
            void setBounds({ x, y, width, height }, overlay, url).catch(() => {
              page.querySelector('p').textContent = '暂时无法打开微博';
            });
          };
          observer = new ResizeObserver(resize);
          observer.observe(page);
          resize();
        }
      });
      panel.element?.querySelector('#openWeiboInBrowser').addEventListener('click', () => {
        void invoke('open_weibo_drawer_in_browser', { fallbackUrl:url }).catch(() => {
          notify('无法在浏览器中打开微博', true);
        });
      });
    },
    sync:panel.sync,
    destroy() {
      if (!panel.element) return;
      closing = true;
      observer?.disconnect();
      panel.destroy({ focus:false });
      void setBounds(null).catch(() => {});
    }
  };
}
