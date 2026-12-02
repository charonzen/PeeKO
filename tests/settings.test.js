import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createViews } from '../src/components/views.js';
import { renderInto } from '../src/ui/reconcile.js';
import { createAppEvents } from '../src/ui/events.js';

function fixture() {
  const { document, window } = parseHTML('<html><body><div id="app"></div></body></html>');
  const state = { route: 'settings', sidebarOpen: true, posts: [], accounts: [], favorites: new Set(), query: '', updateRange: 60, refreshHours: 6, linkedAccount: { linked: true, accessReady: true, screenName: '示例账号' } };
  const views = createViews(state);
  const app = document.querySelector('#app');
  const render = () => renderInto(app, views.simpleView('settings'));
  render();
  return { document, window, app, state, render };
}

test('设置更新保留下拉控件和焦点目标，并同步选中项', () => {
  const { app, state, render } = fixture();
  const select = app.querySelector('#contentRangeOptions');
  assert.equal(app.querySelectorAll('.settings-row select').length, 4);
  assert.deepEqual([...app.querySelectorAll('.settings-group h2')].map(heading => heading.textContent), ['外观', '账号', '内容更新', 'AI', '关于']);
  assert.match(app.querySelector('.settings-group-heading').textContent, /自然语言/);
  assert.match(app.querySelector('.settings-group-heading').textContent, /豆瓣和 IMDb/);
  assert.equal(app.querySelector('#deepSeekStatus').textContent, 'DeepSeek');
  assert.equal(app.querySelector('.deepseek-settings-icon').getAttribute('aria-hidden'), 'true');
  assert.equal(select.querySelector('option[selected]').value, '60');
  state.updateRange = 90;
  render();
  assert.equal(app.querySelector('#contentRangeOptions'), select);
  assert.equal(select.querySelector('option[selected]').value, '90');
  assert.equal(app.querySelector('.profile-link').textContent, '示例账号');
  assert.equal(app.querySelector('.profile-link').parentElement.textContent, '已登录 示例账号');
  assert.equal(app.querySelector('#checkConnectionButton').textContent.trim(), '连接正常');
});

test('替换设置组件后，时间范围、刷新周期及登录检测仍调用原有操作', async () => {
  const { document, window, app, state } = fixture();
  const previous = globalThis.document;
  globalThis.document = document;
  const calls = [];
  try {
    const bind = createAppEvents({ app, state, search: { bind() {} }, task: (_name, action) => action(), notify() {}, openWeiboDrawer() { calls.push(['drawer']); }, watcher: { engine: {
      async updateContentRange(value) { calls.push(['range', value]); },
      async updateRefreshInterval(value) { calls.push(['hours', value]); },
      async checkWeiboLink() { calls.push(['check']); return { accessReady: true }; },
      async openWeiboLogin() { calls.push(['login']); }
    } } });
    bind();
    for (const [id, value] of [['contentRangeOptions', '90'], ['refreshIntervalOptions', '12']]) {
      const select = document.getElementById(id);
      select.querySelector('option[selected]').removeAttribute('selected');
      select.querySelector(`option[value="${value}"]`).setAttribute('selected', '');
      select.dispatchEvent(new window.Event('change'));
    }
    for (const id of ['checkConnectionButton', 'loginWeiboButton']) {
      document.getElementById(id).dispatchEvent(new window.Event('click'));
    }
    await Promise.resolve();
    assert.deepEqual(calls, [['range', 90], ['hours', 12], ['check'], ['drawer']]);
    state.busy = 'range'; bind();
    assert.equal(app.querySelector('#contentRangeOptions').disabled, true);
    assert.equal(app.querySelector('#sidebarToggle').disabled, false);
  } finally { globalThis.document = previous; }
});
