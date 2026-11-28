import test from 'node:test';
import assert from 'node:assert/strict';
import { createViews } from '../src/components/views.js';

test('发现页数量胶囊在未滚动和零条内容时仍然存在', () => {
  const views = createViews({ route: 'feed', sidebarOpen: true, query: '', posts: [], accounts: [], favorites: new Set(), columns: 5 });
  const html = views.feedView();
  assert.match(html, /class="window-title"><div class="title-viewport"[^>]*><div class="title-line"><strong>发现<\/strong><span class="title-count">0<\/span>/);
  assert.doesNotMatch(html, /window-title is-scrolled/);
});

test('订阅页使用设置卡片，添加账号位于右上工具栏，隐藏列表标题、搜索与刷新', () => {
  const state = { route: 'subscriptions', sidebarOpen: true, query: '', posts: [], accounts: [{ uid: '12345', screenName: '测试账号' }], favorites: new Set(), addingAccount: false };
  const views = createViews(state);
  const html = views.simpleView('subscriptions');
  assert.doesNotMatch(html, /订阅列表|id="searchToggle"|id="refreshButton"/);
  assert.match(html, /class="toolbar-actions"><button id="addAccountButton"[^]*?<button id="subscriptionMore"/);
  assert.match(html, /id="subscriptionMenu"[^>]* hidden>/);
  assert.match(html, /id="importSubscriptions"/);
  assert.match(html, /id="exportSubscriptions"/);
  assert.match(html, /settings-content settings-page subscriptions-page/);
  assert.match(html, /<strong>订阅<\/strong><span class="title-count">1<\/span>/);
  assert.match(html, /settings-section subscription-accounts/);
  assert.match(html, /data-remove-account="12345"/);
  assert.match(html, /data-open-profile="https:\/\/weibo.com\/u\/12345"/);
  state.addingAccount = true;
  const adding = views.simpleView('subscriptions');
  assert.match(adding, /aria-expanded="true" aria-controls="addAccountOverlay"/);
  assert.doesNotMatch(adding, /id="accountInput"|id="confirmAccountButton"/);
  assert.match(adding, /id="panelLayer"/);
  assert.match(views.feedView(), /id="searchToggle"/);
  state.accounts = [];
  assert.match(views.simpleView('subscriptions'), /暂无订阅/);
  assert.match(views.simpleView('subscriptions'), /<strong>订阅<\/strong><span class="title-count">0<\/span>/);
});

test('设置页隐藏右侧操作，收藏页仅保留搜索，发现页保留搜索和刷新', () => {
  const state = { sidebarOpen: true, posts: [], accounts: [], favorites: new Set(), query: '', updateRange: 60, refreshHours: 6 };
  const views = createViews(state);
  assert.doesNotMatch(views.simpleView('settings'), /id="(?:searchToggle|refreshButton)"/);
  const starred = views.simpleView('starred');
  assert.match(starred, /id="searchToggle"/);
  assert.doesNotMatch(starred, /id="refreshButton"/);
  assert.match(views.feedView(), /id="refreshButton"/);
});


test('收藏保存不在网格前插入进度提示，避免卡片上下跳动', () => {
  const state = { route:'feed', sidebarOpen:true, query:'', posts:[], accounts:[], favorites:new Set(), busy:'favorite' };
  const views = createViews(state);
  assert.doesNotMatch(views.feedView(), /id="progressStatus"|正在保存/);
  state.busy = 'add';
  assert.doesNotMatch(views.feedView(), /id="progressStatus"/);
  assert.match(views.feedView(), /正在添加账号/);
});


test('普通和错误通知只出现在标题胶囊，所有后台进度不再插入 toast', () => {
  const state = { sidebarOpen:true, posts:[], accounts:[], favorites:new Set(), query:'', titleNotice:'时间范围已更新', titleNoticeError:false };
  const views = createViews(state);
  assert.match(views.simpleView('settings'), /aria-label="时间范围已更新"/);
  state.titleNotice = '网络失败'; state.titleNoticeError = true;
  assert.match(views.feedView(), /role="alert"/);
  for (const busy of ['refresh', 'connection', 'remove', 'range', 'interval', 'add']) {
    state.busy = busy; state.titleNotice = ''; state.titleNoticeError = false;
    const html = views.feedView();
    assert.doesNotMatch(html, /id="(?:messageStatus|progressStatus)"/);
    assert.match(html, /window-title has-status/);
  }
});


test('发现标题显示数量，刷新按钮用单行提示显示上次刷新时间', () => {
  const state = { sidebarOpen:true, query:'', posts:[], accounts:[], favorites:new Set(), lastRefreshAt:new Date(2026,10,16,19,8).getTime() };
  const html = createViews(state).feedView();
  assert.match(html, /data-tooltip="上次刷新 11\/16 19:08" aria-label="刷新"/);
  assert.match(html, /title-count">0</);
});
