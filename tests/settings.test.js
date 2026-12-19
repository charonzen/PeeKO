import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createViews } from '../src/components/views.js';
import { renderInto } from '../src/ui/reconcile.js';
import { createAppEvents } from '../src/ui/events.js';

function fixture() {
  const { document, window } = parseHTML('<html><body><div id="app"></div></body></html>');
  const state = { route: 'settings', sidebarOpen: true, posts: [], accounts: [], favorites: new Set(), query: '', updateRange: 60, refreshHours: 6, notificationPermission:'granted', linkedAccount: { linked: true, accessReady: true, screenName: '示例账号' } };
  const views = createViews(state);
  const app = document.querySelector('#app');
  const render = () => renderInto(app, views.simpleView('settings'));
  render();
  return { document, window, app, state, render };
}

test('设置更新保留下拉控件和焦点目标，并同步选中项', () => {
  const { app, state, render } = fixture();
  const select = app.querySelector('#contentRangeOptions');
  assert.equal(app.querySelectorAll('.settings-row select').length, 5);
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
  assert.ok(app.querySelector('#accountMore'));
  for (const account of [null, { linked:true, accessReady:false }]) {
    state.linkedAccount = account;
    render();
    assert.equal(app.querySelector('#accountMore'), null);
    assert.ok(app.querySelector('#loginWeiboButton'));
  }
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

test('通知范围只在系统授权后显示，并保留原先选中的范围', () => {
  const { app, state, render } = fixture();
  state.notificationMode = 'favorites';
  for (const [permission, label] of [[undefined, '开启通知'], ['prompt', '开启通知'], ['denied', '打开系统设置']]) {
    state.notificationPermission = permission;
    render();
    assert.equal(app.querySelector('#notificationOptions'), null);
    assert.equal(app.querySelector('#enableSystemNotifications').textContent, label);
  }
  state.notificationPermission = 'granted';
  render();
  assert.equal(app.querySelector('#enableSystemNotifications'), null);
  assert.equal(app.querySelector('#notificationOptions option[selected]').value, 'favorites');
});

test('语言选择持久化，设置和更新记录随界面语言切换', async () => {
  const { loadLanguage, setLanguage } = await import('../src/services/language.js');
  const { createAboutSettings } = await import('../src/components/about-settings.js');
  const { window, app, state, render } = fixture();
  const values = new Map();
  const storage = { getItem:key => values.get(key), setItem:(key, value) => values.set(key, value) };
  const panel = {
    element:null,
    open(html) { const template = app.ownerDocument.createElement('template'); template.innerHTML = html; this.element = template.content.firstElementChild; },
  };
  try {
    createAboutSettings({ root:app, state, storage, panel });
    state.language = setLanguage('en', storage);
    assert.equal(loadLanguage(storage), 'en');
    render();
    assert.equal(app.querySelector('#languageOptions option[selected]').value, 'en');
    assert.equal(app.querySelector('#languageLabel').textContent, 'Language');
    app.querySelector('#openAppChangelog').dispatchEvent(new window.Event('click', { bubbles:true }));
    assert.equal(panel.element.querySelector('#changelogTitle').textContent, 'What’s New');
    assert.deepEqual([...panel.element.querySelectorAll('.changelog-entries h3')].map(node => node.textContent), ['0.9.3', '0.9.2', '0.9.1', '0.9.0', '0.5.0']);
    assert.deepEqual([...panel.element.querySelectorAll('.changelog-entries time')].map(node => node.getAttribute('datetime')), ['2026-12-20', '2026-12-09', '2026-12-09', '2026-12-08', '2026-11-28']);
    assert.match(panel.element.querySelector('.changelog-entries').textContent, /Improved Weibo short-link resolution/);
    assert.equal(state.changelogUnread, false);
    state.language = setLanguage('zh-Hant', storage);
    render();
    assert.equal(app.querySelector('#languageLabel').textContent, '語言');
    assert.equal(app.querySelector('#openAppChangelog').textContent.trim(), '更新了什麼');
  } finally {
    setLanguage('zh-Hans');
  }
});

test('跟随系统记住选择并匹配系统语言，显式语言优先', async () => {
  const { currentLanguage, loadLanguage, setLanguage } = await import('../src/services/language.js');
  const values = new Map();
  const storage = { getItem:key => values.get(key), setItem:(key, value) => values.set(key, value) };
  try {
    assert.equal(setLanguage('system', storage, ['ja-JP', 'zh-TW']), 'system');
    assert.equal(currentLanguage(), 'zh-Hant');
    assert.equal(loadLanguage(storage, ['en-US']), 'system');
    assert.equal(currentLanguage(), 'en');
    assert.equal(loadLanguage(storage, ['fr-FR']), 'system');
    assert.equal(currentLanguage(), 'zh-Hans');
    assert.equal(setLanguage('zh-Hans', storage, ['en-US']), 'zh-Hans');
    assert.equal(loadLanguage(storage, ['en-US']), 'zh-Hans');
    assert.equal(currentLanguage(), 'zh-Hans');
  } finally {
    setLanguage('zh-Hans');
  }
});

test('首次同步后才邀请开启通知，拒绝和打开系统设置后可继续', async () => {
  const { createNotificationPreferences } = await import('../src/services/notification-preferences.js');
  const { notificationOnboarding } = await import('../src/components/notification-settings.js');
  const values = new Map();
  const state = { route:'feed', posts:[] };
  const calls = [];
  let permission = 'prompt';
  const preferences = createNotificationPreferences({
    state,
    storage:{ getItem:key => values.get(key), setItem:(key, value) => values.set(key, value) },
    invoke:async (command, args) => {
      calls.push(command);
      if (args?.request && permission === 'prompt') permission = 'denied';
      return permission;
    },
    render() {}, notify() {},
  });
  preferences.initialize({ posts:[] });
  assert.equal(state.notificationMode, 'off');
  assert.equal(notificationOnboarding(state, false), '');
  state.posts = [{ id:'first' }];
  state.lastRefreshAt = '2026-12-08';
  await preferences.syncPermission();
  assert.match(notificationOnboarding(state, true), /开启更新通知/);
  await preferences.enable();
  assert.equal(state.notificationMode, 'off');
  assert.equal(state.notificationPermission, 'denied');
  assert.doesNotMatch(calls.join(), /open_notification_settings/);
  await preferences.changeMode('favorites');
  assert.equal(calls.at(-1), 'open_notification_settings');
  permission = 'granted';
  await preferences.syncPermission();
  assert.equal(state.notificationMode, 'favorites');
  assert.equal(state.notificationOffer, false);
  assert.equal(notificationOnboarding(state, true), '');

  const existing = { posts:[{ id:'existing' }] };
  const restored = createNotificationPreferences({
    state:existing, storage:{ getItem:key => values.get(key) }, invoke() {}, render() {}, notify() {},
  });
  restored.initialize(existing);
  assert.equal(existing.notificationMode, 'favorites');
  assert.equal(existing.notificationOffer, false);

  values.clear();
  const newInstall = { route:'feed', posts:[{ id:'first' }], lastRefreshAt:'2026-12-08' };
  const skipped = createNotificationPreferences({
    state:newInstall, storage:{ getItem:key => values.get(key), setItem:(key, value) => values.set(key, value) },
    invoke() { assert.fail('跳过通知引导不应请求系统权限'); }, render() {}, notify() {},
  });
  skipped.initialize({ posts:[] });
  skipped.skip();
  assert.equal(values.get('peeko.notificationMode'), 'off');
  assert.equal(values.get('peeko.notificationOnboarding'), 'done');
});

test('发现新版本后在应用内显示下载进度，完成后才允许安装并重启', async () => {
  const { createAboutSettings } = await import('../src/components/about-settings.js');
  const { app, document, window, state, render } = fixture();
  const events = [];
  let completeDownload;
  const update = {
    version:'0.9.3',
    body:'<script>不执行</script> 更新内容',
    download(onEvent) {
      events.push('download');
      onEvent({ event:'Started', data:{ contentLength:100 } });
      onEvent({ event:'Progress', data:{ chunkLength:35 } });
      return new Promise(resolve => { completeDownload = resolve; });
    },
    async install() { events.push('install'); },
  };
  const panel = {
    element:null,
    open(html) {
      const template = document.createElement('template');
      template.innerHTML = html;
      this.element = template.content.firstElementChild;
      app.querySelector('#panelLayer').append(this.element);
    },
    close() { this.element.remove(); this.element = null; },
  };
  createAboutSettings({
    root:app, state, render, panel,
    storage:{ getItem() { return null; } },
    checkUpdate:async () => update,
    relaunch:async () => { events.push('relaunch'); },
    openDownload() { assert.fail('更新流程不应打开网页'); },
  });
  const click = id => app.querySelector(id).dispatchEvent(new window.Event('click', { bubbles:true }));
  const flush = () => new Promise(resolve => setImmediate(resolve));
  click('#checkAppUpdate');
  await flush();
  assert.match(panel.element.querySelector('#appUpdateTitle').textContent, /0.9.3/);
  assert.equal(panel.element.querySelector('script'), null);
  click('#appUpdateAction');
  assert.deepEqual(events, ['download']);
  assert.equal(panel.element.querySelector('#appUpdatePercent').textContent, '35%');
  assert.equal(panel.element.querySelector('#appUpdateAction').disabled, true);
  completeDownload();
  await flush();
  assert.equal(panel.element.querySelector('#appUpdateAction').textContent, '重启并更新');
  click('#appUpdateAction');
  await flush();
  assert.deepEqual(events, ['download', 'install', 'relaunch']);
});
