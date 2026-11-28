import { createAccountAvatar } from '../ui/account-avatar.js';
import { icon } from "./icons.js";
import { enterKeyHint } from "./settings-controls.js";
import { createPanelDialog, dialogHint } from '../ui/panel-dialog.js';

export function addAccountDialogView() {
  return `<div id="addAccountOverlay" class="panel-overlay"><div class="ui-mask-layer" aria-hidden="true"></div><div class="ui-centered-dialog ui-panel-dialog account-input-dialog" role="dialog" aria-modal="false" aria-label="添加账号"><div class="account-avatar-preview" aria-hidden="true"><div class="account-avatar-flip"><span class="account-avatar-face account-avatar-front">${icon('user')}</span><span class="account-avatar-face account-avatar-back"><img alt="" decoding="async" /></span></div></div><form id="addAccountForm" class="floating-input-shell ui-dialog-content" novalidate><input id="accountInput" class="ui-text-input" type="text" autocomplete="off" aria-label="微博主页链接或 UID" placeholder="微博主页链接或 UID" required aria-keyshortcuts="Enter" />${enterKeyHint()}</form><div class="floating-input-feedback">${dialogHint}<p id="addAccountProgress" class="dialog-progress" role="status" hidden></p></div></div></div>`;
}

export function createAddAccountDialog({ root, state, render, task, engine, notify, beforeOpen = () => {}, resolveAvatar = async url => url, panel = createPanelDialog({ root }) }) {
  let error = '', cycle = 0, startedAt = 0;
  const avatar = createAccountAvatar({ element: () => panel.element, resolveSource: resolveAvatar });
  function reset() { avatar.reset(); cycle++; panel.destroy({ focus:false }); state.addingAccount = false; error = ''; }
  async function close() {
    const version = cycle;
    await panel.close();
    if (version !== cycle) return;
    avatar.reset(); state.addingAccount = false; error = ''; render();
  }
  function showError(message) {
    error = message; notify(message, true); sync();
    const form = panel.element?.querySelector('form');
    if (!form) return;
    form.classList.remove('is-invalid');
    void form.offsetWidth;
    form.classList.add('is-invalid');
    form.querySelector('input').focus({ preventScroll:true });
  }
  async function submit(event) {
    event.preventDefault();
    if (state.busy) return;
    const input = panel.element.querySelector('#accountInput');
    const value = input.value.trim();
    if (!value) { showError('请输入微博主页地址或 UID'); return; }
    error = '';
    avatar.reset();
    const version = cycle;
    return task('add', async () => {
      startedAt = Date.now();
      state.progress = '正在检查微博登录状态';
      sync();
      const timer = setInterval(sync, 1000);
      try {
        const linked = await engine.checkWeiboLink();
        if (!linked.linked) throw new Error('请先在设置中登录微博。');
        const result = await engine.addAccount(value);
        if (version === cycle) await close();
        const { mblogs, error: collectionError } = result.diagnostics;
        notify(collectionError ? `订阅已保存，内容抓取未完成：${collectionError}` : mblogs ? '订阅已添加' : '订阅已保存，所选时间范围内没有微博', Boolean(collectionError));
      } catch (failure) {
        const message = failure.message || String(failure);
        if (version === cycle && state.addingAccount) { showError(message); }
        else notify(message, true);
      } finally { clearInterval(timer); startedAt = 0; }
    });
  }
  function sync() {
    if (state.route !== 'subscriptions' || !state.addingAccount) {
      if (panel.element || state.addingAccount) reset();
      return;
    }
    if (!panel.element) {
      panel.open(addAccountDialogView(), { onDismiss: close, dismissible: () => !state.busy });
      const form = panel.element.querySelector('form');
      form.addEventListener('submit', submit);
      form.addEventListener('animationend', event => { if (event.target === form && event.animationName === 'floating-input-invalid') form.classList.remove('is-invalid'); });
      form.querySelector('input').addEventListener('input', () => {
        if (state.busy) return;
        error = ''; form.classList.remove('is-invalid'); sync();
      });
    }
    panel.sync();
    const node = panel.element;
    const busy = Boolean(state.busy);
    node.querySelector('.ui-dialog-hint')?.classList.toggle('is-inactive', busy);
    node.querySelector('input').readOnly = busy;
    node.querySelector('input').setAttribute('aria-invalid', String(Boolean(error)));
    node.querySelector('input').setAttribute('aria-description', error);
    node.querySelector('form').setAttribute('aria-busy', String(busy));
    const progress = node.querySelector('#addAccountProgress'); const seconds = startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0;
    progress.textContent = `${state.progress || '正在检查微博登录状态'}${seconds >= 5 ? ` · 已用时 ${seconds} 秒` : ''}${seconds >= 30 ? '，首次同步可能需要几分钟' : ''}`; progress.hidden = !busy; progress.title = progress.textContent;
  }
  return { open() {
    if (state.busy || state.addingAccount) return;
    beforeOpen(); error = ''; state.addingAccount = true; render();
  }, sync, reset, setAvatar: avatar.show, destroy(options) { avatar.reset(); panel.destroy(options); } };
}
