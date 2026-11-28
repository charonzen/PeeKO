import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createPanelDialog } from '../src/ui/panel-dialog.js';
import { addAccountDialogView, createAddAccountDialog } from '../src/components/add-account-dialog.js';

function fixture(reduced = false) {
  const { document, window } = parseHTML('<html><body><div id="app"><aside id="appSidebar" aria-hidden="false"></aside><main class="workspace"><button id="addAccountButton"></button></main><div id="panelLayer"></div></div></body></html>');
  const root = document.querySelector('#app');
  let sequence = 0;
  const frames = new Map(), waits = [];
  const panel = createPanelDialog({ root, doc: document, requestFrame: fn => { frames.set(++sequence, fn); return sequence; }, cancelFrame: id => frames.delete(id), reducedMotion: () => reduced, wait: ms => new Promise(resolve => waits.push({ ms, resolve })) });
  const flush = () => { while (frames.size) { const work = [...frames.values()]; frames.clear(); work.forEach(fn => fn()); } };
  return { document, window, root, panel, flush, waits };
}

test('BooMO 遮罩分两阶段退出，隔离底层交互，Esc 可关闭并清理，快速开关不遗留状态', async () => {
  const { root, document, window, panel, flush, waits } = fixture();
  let dismissals = 0;
  const options = { onDismiss: () => dismissals++ };
  panel.open(addAccountDialogView(), options); flush();
  assert.equal(root.querySelectorAll('#addAccountOverlay').length, 1);
  assert.equal(panel.element.classList.contains('is-open'), true);
  assert.equal(root.querySelector('.workspace').hasAttribute('inert'), true);
  assert.equal(root.querySelector('#appSidebar').hasAttribute('inert'), false);
  const escape = new window.Event('keydown'); escape.key = 'Escape'; document.dispatchEvent(escape);
  assert.equal(dismissals, 1);
  const closing = panel.close();
  assert.equal(panel.close(), closing);
  await Promise.resolve();
  assert.equal(panel.element.classList.contains('is-hint-closing'), true);
  for (const [ms, next] of [[200, 'is-content-closing'], [250, 'is-preview-closing'], [240, 'is-closing']]) {
    assert.equal(waits[0].ms, ms); waits.shift().resolve(); await Promise.resolve();
    assert.equal(panel.element.classList.contains(next), true);
  }
  assert.equal(waits[0].ms, 250); waits.shift().resolve(); await closing;
  assert.equal(panel.element, null);
  assert.equal(root.querySelector('.workspace').hasAttribute('inert'), false);
  panel.open(addAccountDialogView(), options); panel.destroy(); flush();
  assert.equal(panel.element, null);
  assert.equal(root.querySelector('#appSidebar').hasAttribute('inert'), false);
});

test('添加成功才关闭弹窗；失败保留输入并在弹窗内报错，忙碌时禁止重复提交', async () => {
  const { document, window } = parseHTML('<div id="layer"></div>');
  const layer = document.querySelector('#layer');
  const state = { route: 'subscriptions', addingAccount: false, busy: '' };
  let pending, reject = true, calls = 0, notice;
  const panel = {
    get element() { return layer.firstElementChild; },
    open(html) { layer.innerHTML = html; }, sync() {},
    async close() { layer.innerHTML = ''; }, destroy() { layer.innerHTML = ''; }
  };
  let controller;
  controller = createAddAccountDialog({ root: layer, state, panel,
    render: () => controller.sync(), notify: message => { notice = message; },
    task(_name, action) { state.busy = 'add'; controller.sync(); pending = action().finally(() => { state.busy = ''; controller.sync(); }); return pending; },
    engine: { async checkWeiboLink() { return { linked: true }; }, async addAccount(value) { calls++; assert.equal(value, '12345'); if (reject) throw Error('网络暂不可用'); return { diagnostics: { mblogs: 1 } }; } }
  });
  controller.open();
  const input = panel.element.querySelector('input'); input.value = '12345';
  panel.element.querySelector('form').dispatchEvent(new window.Event('submit'));
  panel.element.querySelector('form').dispatchEvent(new window.Event('submit'));
  await pending;
  assert.equal(calls, 1);
  assert.equal(panel.element.querySelector('input'), input);
  assert.equal(input.value, '12345');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(panel.element.querySelector('form').classList.contains('is-invalid'), true);
  input.dispatchEvent(new window.Event('input'));
  assert.equal(input.getAttribute('aria-invalid'), 'false');
  assert.equal(panel.element.querySelector('form').classList.contains('is-invalid'), false);
  assert.equal(panel.element.querySelector('#addAccountError'), null);
  assert.equal(notice, '网络暂不可用');
  assert.equal(panel.element.querySelector('form button'), null);
  assert.ok(panel.element.querySelector('kbd.ui-input-confirm-hint'));
  reject = false;
  panel.element.querySelector('form').dispatchEvent(new window.Event('submit'));
  await pending;
  assert.equal(state.addingAccount, false);
  assert.equal(panel.element, null);
  assert.equal(notice, '订阅已添加');
});


test('减少动态效果时可连续打开关闭，取消待执行入场帧', async () => {
  const { panel, flush, waits } = fixture(true);
  for (let i = 0; i < 2; i++) {
    panel.open(addAccountDialogView(), { onDismiss() {} });
    await panel.close(); flush();
    assert.equal(panel.element, null);
  }
  assert.equal(waits.length, 0);
});

test('切页清空弹窗草稿，已提交的添加继续完成且不重新打开遮罩', async () => {
  const { document, window } = parseHTML('<div id="layer"></div>');
  const layer = document.querySelector('#layer');
  const state = { route:'subscriptions', addingAccount:false, busy:'' };
  const panel = { get element() { return layer.firstElementChild; }, open(html) { layer.innerHTML = html; }, sync() {}, async close() { layer.innerHTML = ''; }, destroy() { layer.innerHTML = ''; } };
  let controller, pending, complete, notice;
  controller = createAddAccountDialog({ root:layer, state, panel, render:() => controller.sync(), notify:message => notice = message,
    task(_name, action) { state.busy = 'add'; pending = action().finally(() => { state.busy = ''; controller.sync(); }); return pending; },
    engine:{ async checkWeiboLink() { return { linked:true }; }, addAccount() { return new Promise(resolve => complete = resolve); } }
  });
  controller.open(); panel.element.querySelector('input').value = 'draft'; controller.reset();
  controller.open(); assert.equal(panel.element.querySelector('input').value || '', '');
  panel.element.querySelector('input').value = '12345';
  panel.element.querySelector('form').dispatchEvent(new window.Event('submit'));
  await Promise.resolve();
  controller.reset(); state.route = 'feed'; controller.sync();
  complete({ diagnostics:{ mblogs:1 } }); await pending;
  assert.equal(notice, '订阅已添加'); assert.equal(panel.element, null);
  state.route = 'subscriptions'; controller.sync();
  assert.equal(panel.element, null); assert.equal(state.addingAccount, false);
});
