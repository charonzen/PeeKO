import { enterMenu, exitMenu } from './menu-motion.js';
import { bindSettingsSelectMenus } from './settings-select-menu.js';

// Bind app controls with an explicit lifecycle; card actions use one delegated listener.
export function createAppEvents({ app, state, render, search, task, watcher, notify, refresh, clearUnread, initialize, openDownload, openResources, openDetail = () => {}, changeTheme = () => {}, changeNotificationMode, toggleFavorite, toggleSidebar, openAddAccount, importSubscriptions, importExampleSubscriptions, exportSubscriptions, deepSeek, beforeNavigate = () => {} }) {
app.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (event.target.closest('#searchOverlay')) return;
  if (!button) {
    const card = event.target.closest('[data-post-id]');
    if (card) openDetail(card.dataset.postId, card);
    return;
  }
  if (button.disabled) return;
  if (button.dataset.resourceId) openResources(button.dataset.resourceId, button.dataset.resourceProvider);
  if (button.dataset.downloadUrl) openDownload(button.dataset.downloadUrl);
  if (button.dataset.favoriteId) toggleFavorite(button.dataset.favoriteId);
});

app.addEventListener('keydown', event => {
  if (!event.target.matches('[data-post-id]') || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  openDetail(event.target.dataset.postId, event.target);
});

let eventBindings;
let returnFrame;
let returningWorkspace;
let finishReturn;
const view = app.ownerDocument.defaultView;
function stopReturn() {
  if (returnFrame !== undefined) view.cancelAnimationFrame(returnFrame);
  returnFrame = undefined;
  returningWorkspace = undefined;
  finishReturn?.();
  finishReturn = undefined;
}
function bindEvents() {
  eventBindings?.abort();
  eventBindings = new AbortController();
  const listen = (node, type, handler, options = {}) => node?.addEventListener(type, handler, { ...options, signal: eventBindings.signal });
  const workspace = document.querySelector('.workspace');
  const header = workspace?.querySelector('.titlebar');
  const backToTop = header?.querySelector('#backToTop');
  const syncHeaderScroll = () => {
    if (!header) return;
    const { scrollTop, clientHeight } = workspace;
    header.classList.toggle('is-scrolled', scrollTop > 0);
    const reachedThreshold = clientHeight > 0 && scrollTop >= clientHeight;
    backToTop?.toggleAttribute('inert', !reachedThreshold && returningWorkspace !== workspace);
  };
  if (returningWorkspace && returningWorkspace !== workspace) stopReturn();
  listen(workspace, 'wheel', stopReturn, { passive:true });
  listen(workspace, 'pointerdown', stopReturn);
  listen(backToTop, 'click', () => {
    stopReturn();
    if (view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      workspace.scrollTop = 0;
      return;
    }
    const distance = workspace.scrollTop;
    if (distance <= 0) return;
    const speed = 9; // CSS pixels per millisecond.
    const brakingDistance = 360;
    const glideDistance = 60;
    const accelerationMs = Math.min(60, 2 * Math.max(0, distance - brakingDistance) / speed);
    const glideSpeed = speed * .05;
    const brakingSlope = (speed - glideSpeed) / (brakingDistance - glideDistance);
    const accelerationDistance = speed * accelerationMs / 2;
    let startedAt;
    let previousTime;
    let remaining = distance;
    returningWorkspace = workspace;
    finishReturn = syncHeaderScroll;
    function step(time) {
      returnFrame = undefined;
      startedAt ??= time;
      previousTime ??= time;
      const elapsed = time - startedAt;
      let delta = time - previousTime;
      previousTime = time;
      if (delta === 0) {
        returnFrame = view.requestAnimationFrame(step);
        return;
      }
      if (elapsed <= accelerationMs) {
        remaining = distance - accelerationDistance * (elapsed / accelerationMs) ** 2;
      } else {
        if (elapsed - delta < accelerationMs) {
          remaining = distance - accelerationDistance;
          delta = elapsed - accelerationMs;
        }
        const cruiseTime = Math.max(0, remaining - brakingDistance) / speed;
        remaining -= speed * Math.min(delta, cruiseTime);
        if (delta > cruiseTime) {
          let brakingTime = delta - cruiseTime;
          if (remaining > glideDistance) {
            const currentSpeed = glideSpeed + brakingSlope * (remaining - glideDistance);
            const timeToGlide = Math.log(currentSpeed / glideSpeed) / brakingSlope;
            const stepTime = Math.min(timeToGlide, brakingTime);
            remaining -= currentSpeed * -Math.expm1(-brakingSlope * stepTime) / brakingSlope;
            brakingTime -= stepTime;
          }
          if (brakingTime > 0) {
            // The final glide starts at 5% of cruise speed and falls to zero at the top.
            const root = Math.max(0, Math.sqrt(remaining) - glideSpeed * brakingTime / (2 * Math.sqrt(glideDistance)));
            remaining = root ** 2;
          }
        }
      }
      workspace.scrollTop = remaining;
      if (remaining > 0) returnFrame = view.requestAnimationFrame(step);
      else stopReturn();
    }
    returnFrame = view.requestAnimationFrame(step);
  });
  listen(view, 'resize', syncHeaderScroll);
  syncHeaderScroll();
  listen(workspace, 'scroll', syncHeaderScroll, { passive:true });
  document.querySelectorAll("[data-route]").forEach((button) => listen(button, "click", () => { stopReturn(); beforeNavigate(); state.route = button.dataset.route; state.searchOpen = false; state.query = ""; render(); }));
  listen(document.querySelector("#sidebarToggle"), "click", toggleSidebar);
  listen(document.querySelector("#searchToggle"), "click", search.open);
  search.bind();
  listen(document.querySelector("#addAccountButton"), "click", openAddAccount);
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
  listen(document.querySelector('#deepSeekBind'), 'click', deepSeek?.open);
  listen(document.querySelector('#deepSeekUnbind'), 'click', deepSeek?.unbind);
  document.querySelectorAll('[data-remove-account]').forEach(button => listen(button, 'click', () => task('remove', async () => { await watcher.engine.removeAccount(button.dataset.removeAccount); notify('已删除订阅及其内容。'); })));
  listen(document.querySelector('#loginWeiboButton'), 'click', () => task('login', () => watcher.engine.openWeiboLogin()));
  listen(document.querySelector("#checkConnectionButton"), "click", () => task('connection', async () => { const result = await watcher.engine.checkWeiboLink(); notify(result.accessReady ? '微博连接正常。' : result.linked ? `已登录，但接口暂不可用：${result.accessError}` : '尚未登录微博。', !result.accessReady); }));
  listen(document.getElementById('themeOptions'), 'change', event => changeTheme(event.currentTarget.value));
  listen(document.getElementById('notificationOptions'), 'change', event => changeNotificationMode(event.currentTarget.value));
  listen(document.getElementById('contentRangeOptions'), 'change', event => {
    const days = Number(event.currentTarget.value);
    return task('range', async () => { await watcher.engine.updateContentRange(days); notify('时间范围已更新'); });
  });
  listen(document.getElementById('refreshIntervalOptions'), 'change', event => {
    const hours = Number(event.currentTarget.value);
    return task('interval', async () => { await watcher.engine.updateRefreshInterval(hours); notify('刷新周期已更新'); });
  });
  app.querySelectorAll('.settings-select').forEach(select => { select.disabled = Boolean(state.busy && select.id !== 'themeOptions'); });
  listen(document.querySelector("#refreshButton"), "click", () => refresh());
  listen(document.getElementById('importExampleSubscriptions'), 'click', importExampleSubscriptions);
  listen(document.querySelector('#retryInitialize'), 'click', initialize);
  document.querySelectorAll('[data-open-profile]').forEach(button => listen(button, 'click', () => openDownload(button.dataset.openProfile)));
  document.querySelectorAll('button').forEach(button => { button.disabled = Boolean(state.busy && !button.dataset.route && !['dismissMessage', 'sidebarToggle', 'backToTop'].includes(button.id)); });
  bindSettingsSelectMenus({ app, workspace, signal:eventBindings.signal });
}

return bindEvents;
}
