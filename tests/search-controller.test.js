import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createSearchView } from '../src/components/search-view.js';
import { renderInto } from '../src/ui/reconcile.js';
import { createSearchController } from '../src/ui/search-controller.js';

test('搜索打开、中文输入、清除与退出不替换底层卡片，重复绑定不重复响应', async () => {
  const { document, window } = parseHTML('<div class="desktop-shell"><main class="workspace"><button id="searchToggle"></button><article class="poster-card" id="background"></article></main></div>');
  const original = Object.fromEntries(['document','window','requestAnimationFrame','cancelAnimationFrame'].map(key => [key, globalThis[key]]));
  let frame = 0; const callbacks = new Map();
  globalThis.document = document;
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  globalThis.requestAnimationFrame = fn => { callbacks.set(++frame, fn); return frame; };
  globalThis.cancelAnimationFrame = id => callbacks.delete(id);
  const flush = () => { while (callbacks.size) { const work = [...callbacks.values()]; callbacks.clear(); work.forEach(fn => fn()); } };
  try {
    const state = { searchOpen:false, query:'', columns:5, deepSeekStatus:'bound', favorites:new Set(), posts:[
      { id:'one', title:'电影', author:'作者', poster:'https://example.com/1' },
      { id:'two', title:'风之谜（2024） 第一季', textHtml:'#风之谜# 2024<br>悬疑／韩语中字', author:'作者' }
    ] };
    const views = createSearchView(state); let hydrated = 0;
    let calls = 0, finish;
    const controller = createSearchController({ state, ...views, hydratePosters: () => hydrated++, openPost() {}, openDownload() {}, toggleFavorite() {},
      interpretQuery() { calls++; return new Promise(resolve => { finish = resolve; }); } });
    const background = document.getElementById('background');
    controller.open(); controller.bind();
    assert.equal(document.querySelector('#searchOverlay').classList.contains('is-open'), false);
    flush();
    assert.equal(document.querySelector('#searchOverlay').classList.contains('is-open'), true);
    const overlay = document.querySelector('#searchOverlay');
    const placeholder = overlay.querySelector('input').getAttribute('placeholder');
    assert.match(placeholder, /^搜片名，或问 AI「.+」$/);
    const container = document.createElement('div');
    document.body.append(container);
    container.append(overlay);
    renderInto(container, views.searchOverlay());
    assert.equal(document.querySelector('#searchOverlay'), overlay);
    assert.equal(overlay.querySelector('input').getAttribute('placeholder'), placeholder);
    assert.equal(overlay.classList.contains('is-open'), true);
    document.querySelector('.desktop-shell').append(overlay);
    assert.equal(document.querySelectorAll('#searchOverlay').length, 1);
    assert.ok(document.querySelector('.workspace').hasAttribute('inert'));
    const input = document.getElementById('searchInput'); input.value = '电影';
    input.dispatchEvent(new window.Event('compositionend', { bubbles: true })); flush();
    assert.equal(document.querySelectorAll('.search-results .poster-card').length, 1);
    assert.equal(hydrated, 1);
    const submit = () => document.getElementById('searchForm').dispatchEvent(new window.Event('submit', { cancelable:true }));
    const enterQuery = value => { input.value = value; input.dispatchEvent(new window.Event('input')); flush(); };
    submit();
    assert.equal(calls, 0);
    enterQuery('2024 年的韩国悬疑剧');
    assert.equal(calls, 0);
    assert.match(document.querySelector('.search-empty').textContent, /按回车用 AI 搜索/);
    submit();
    assert.equal(calls, 1);
    assert.match(document.getElementById('searchStatus').textContent, /正在理解/);
    assert.equal(document.querySelector('.search-empty'), null);
    const conditions = { startYear:2024, endYear:2024, kind:'series', regions:['KR'], genres:['悬疑'] };
    finish(conditions);
    await Promise.resolve();
    assert.equal(document.querySelector('.search-results .poster-card').dataset.postId, 'two');
    assert.match(document.getElementById('searchStatus').textContent, /2024 年 · 韩国 · 剧集 · 悬疑/);
    enterQuery('找韩国剧');
    submit();
    enterQuery('电影');
    finish(conditions);
    await Promise.resolve();
    assert.equal(document.querySelector('.search-results .poster-card').dataset.postId, 'one');
    document.getElementById('searchClear').click();
    assert.equal(input.value, ''); assert.equal(document.querySelectorAll('.search-results .poster-card').length, 0);
    const escape = new window.Event('keydown', { bubbles: true }); escape.key = 'Escape'; input.dispatchEvent(escape);
    await Promise.resolve();
    assert.equal(document.getElementById('searchOverlay'), null);
    assert.equal(document.getElementById('background'), background);
    assert.ok(!document.querySelector('.workspace').hasAttribute('inert'));
    controller.open(); flush(); assert.equal(document.querySelectorAll('#searchOverlay').length, 1);
    assert.notEqual(document.getElementById('searchInput').getAttribute('placeholder'), placeholder);
    const reopenedInput = document.getElementById('searchInput');
    reopenedInput.value = '完全没有匹配的条目';
    reopenedInput.dispatchEvent(new window.Event('input'));
    flush();
    document.querySelector('.search-empty strong').dispatchEvent(new window.Event('click', { bubbles:true }));
    assert.equal(document.getElementById('searchOverlay'), null);
    controller.open(); flush();
    state.query = '临时搜索'; controller.reset(); flush();
    assert.equal(state.query, ''); assert.equal(state.searchOpen, false);
    assert.equal(document.querySelector('#searchOverlay'), null);
  } finally {
    for (const [key, value] of Object.entries(original)) if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
});

test('收藏页搜索只匹配已收藏作品，包括合并前成员的收藏', () => {
  const state = { route: 'starred', searchOpen: true, query: '电影', favorites: new Set(['old']), posts: [
    { id: 'merged', memberIds: ['old', 'new'], title: '电影 A', author: '作者' },
    { id: 'other', title: '电影 B', author: '作者' }
  ] };
  const view = createSearchView(state);
  assert.match(view.searchOverlay(), /搜索已收藏的标题或订阅账号/);
  assert.match(view.searchResults(), /电影 A/);
  assert.doesNotMatch(view.searchResults(), /电影 B/);
  state.favorites.clear();
  assert.match(view.searchResults(), /没有找到相关内容/);
  assert.doesNotMatch(view.searchResults(), /按回车用 AI 搜索/);
  state.route = 'feed';
  assert.match(view.searchResults(), /电影 B/);
});

test('自然语言搜索使用作品地区、类型、年份，并遵守收藏范围', () => {
  const state = { route:'starred', searchOpen:true, query:'找 2024 年的美国悬疑剧', favorites:new Set(['us', 'other-year', 'no-region']), posts:[
    { id:'us', title:'美国之夜（2024） 第1季', textHtml:'美剧 · 悬疑' },
    { id:'not-saved', title:'隔壁镇（2024） 第1季', textHtml:'美国 / 悬疑' },
    { id:'other-year', title:'远山（2023） 第1季', textHtml:'美国 / 悬疑' },
    { id:'no-region', title:'画廊（2024） 第1季', textHtml:'英语中字 / 悬疑' }
  ], searchFilters:{ title:'', kind:'series', startYear:2024, endYear:2024, regions:['US'], genres:['悬疑'] } };
  const results = createSearchView(state).searchResults();
  assert.match(results, /data-post-id="us"/);
  assert.doesNotMatch(results, /data-post-id="(?:not-saved|other-year|no-region)"/);
});

test('搜索可使用卡片显示的中文话题片名与原文名', () => {
  const state = { route:'feed', searchOpen:true, favorites:new Set(), posts:[
    { id:'romance', title:'（로맨스의 절댓값）2026 喜剧', textHtml:'#浪漫的绝对值#（로맨스의 절댓값）2026' }
  ] };
  const view = createSearchView(state);
  for (const query of ['浪漫的绝对值', '로맨스의 절댓값']) {
    state.query = query;
    assert.match(view.searchResults(), /data-post-id="romance"/);
  }
});

test('地区筛选读取合并来源的韩文原名，排除地区未确认和其他地区作品', () => {
  const american = { id:'dexter', title:'嗜血法医 第二季', textHtml:'嗜血法医 第二季<br>[悬疑][犯罪]' };
  const german = { id:'wanda', title:'旺达在哪里 第二季', textHtml:'旺达在哪里 第二季<br>[德剧][悬疑]' };
  const korean = { id:'korean', title:'示例剧 第一季', sources:[
    { title:'示例剧 第一季', textHtml:'#示例剧#（한국어）<br>[悬疑]' }
  ] };
  const state = {
    route:'feed', query:'悬疑韩剧', posts:[american, german, korean], favorites:new Set(),
    searchFilters:{ title:'', kind:'series', regions:['KR'], genres:['悬疑'] }
  };
  const views = createSearchView(state);
  assert.match(views.searchResults(), /data-post-id="korean"/);
  assert.doesNotMatch(views.searchResults(), /data-post-id="(?:dexter|wanda)"/);
  state.posts = [american, german];
  assert.match(views.searchResults(), /没有找到相关内容/);
  state.searchFilters.regions = ['US'];
  state.searchRegionMatches = new Set(['dexter', 'wanda']);
  assert.match(views.searchResults(), /data-post-id="dexter"/);
  assert.doesNotMatch(views.searchResults(), /data-post-id="wanda"/);
});
