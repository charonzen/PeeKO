import { createPanelDialog } from "../src/ui/panel-dialog.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeWorks, workKey, isFavorite } from '../src/services/works.js';
import { localDetails } from '../src/services/work-display.js';
import { resourceOptions, createResourcePicker } from '../src/components/resource-picker.js';
import { postCard } from '../src/components/post-card.js';
import { createWeiboEngine } from '../shared/weibo-engine.js';
import { toDisplayPosts } from '../src/services/watcher.js';
import { parseHTML } from 'linkedom';
const post = (id, title, extra = {}) => ({ id, title, author: id, date: '2026-11-15', poster: id, originalUrl: `https://weibo.com/12345/${id}`, downloadLinks: [`https://pan.quark.cn/s/${id}`], ...extra });

test('截图中的不可见字符、集数后缀及不同海报合并，完整集数优先', () => {
  const input = [post('a', 'Doctor X：白色黑手党时代 ​​​​ 全12集 ​​​'), post('b', 'Doctor X：白色黑手党时代')];
  const snapshot = structuredClone(input);
  const works = mergeWorks(input);
  assert.equal(works.length, 1);
  assert.match(works[0].title, /全12集/);
  assert.equal(works[0].poster, 'a');
  assert.deepEqual(works[0].downloadLinks, input.flatMap(p => p.downloadLinks));
  assert.deepEqual(input, snapshot);
  assert.equal(works[0].sources.length, 2);
});

test('年份、季数、续集数字与相同标题前缀均不误合并', () => {
  const titles = ['同名电影 (2025)', '同名电影 (2026)', '同名电影', '同名电影 第二季', '同名电影 第三季', '同名电影2', '同名电影 完全不同'];
  assert.equal(mergeWorks(titles.map((title, i) => post(String(i), title))).length, titles.length);
  assert.equal(workKey('故事 更新至第12集'), workKey('故事'));
  assert.equal(workKey('故事（全12集）'), workKey('故事'));
});

test('链接去重保留各来源，旧收藏在分组和新增成员后仍有效', () => {
  const works = mergeWorks([post('a', '故事'), post('b', '故事 全12集', { downloadLinks: ['https://pan.quark.cn/s/a'] })]);
  assert.equal(works[0].downloadLinks.length, 1);
  assert.equal(resourceOptions(works[0])[0].labels.length, 2);
  assert.equal(resourceOptions(works[0], true).length, 2);
  assert.equal(isFavorite(works[0], new Set(['b'])), true);
  assert.equal(isFavorite(works[0], new Set()), false);
  assert.match(postCard(works[0], { favorites: new Set(['b']) }), /favorite-button is-active/);
  const updated = mergeWorks([...works[0].sources, post('c', '故事 更新至12集')]);
  assert.equal(isFavorite(updated[0], new Set(['b'])), true);
  assert.equal(updated[0].id, works[0].id);
  assert.doesNotMatch(postCard(updated[0], { favorites: new Set() }), /data-resource-id=|data-download-url=/);
});

test('桌面采集持久化保留同名不同微博，显示层合并且只包含有效订阅', () => {
  const engine = createWeiboEngine({ chrome: {}, fetch() {}, preserveDistinctPosts: true });
  const rawPosts = ['a', 'b', 'c'].map((id, i) => ({ id, accountUid: i === 2 ? '99999' : '12345', createdAt: new Date().toISOString(), textHtml: i ? '作品' : '作品 全12集', downloadLinks: [`https://pan.quark.cn/s/${id}`] }));
  assert.equal(engine.normalizePosts([...rawPosts, rawPosts[0]]).length, 3);
  const works = toDisplayPosts({ accounts: [{ uid: '12345' }], posts: rawPosts, contentRangeDays: 60 }, engine);
  assert.equal(works.length, 1);
  assert.equal(works[0].sources.length, 2);
  assert.equal(works[0].downloadLinks.length, 2);
});

test('资源选择器复用通用面板与遮罩，选中打开对应地址，单链接直接打开', async () => {
  const { document, window } = parseHTML('<html><body><div id="panelLayer"></div></body></html>');
  let opened;
  const panel = createPanelDialog({ root:document.body, doc:document, requestFrame:() => 0, cancelFrame() {}, reducedMotion:() => true });
  const pick = createResourcePicker({ doc:document, panel, open:url => opened = url });
  const work = mergeWorks([post('a', '<故事>'), post('b', '<故事> 全12集')])[0];
  pick(work);
  assert.equal(document.querySelectorAll('[data-option]').length, 2);
  assert.ok(document.querySelector('.ui-mask-layer'));
  assert.ok(document.querySelector('.ui-panel-card.resource-picker'));
  const scroller = document.querySelector('.resource-options');
  let scrollHeight = 100;
  Object.defineProperties(scroller, {
    clientHeight: { value: 100 },
    scrollHeight: { get: () => scrollHeight },
    scrollTop: { value: 0, writable: true }
  });
  const checkFades = (top, before, after) => {
    scroller.scrollTop = top;
    scroller.dispatchEvent(new window.Event('scroll'));
    assert.equal(scroller.classList.contains('has-scroll-before'), before);
    assert.equal(scroller.classList.contains('has-scroll-after'), after);
  };
  checkFades(0, false, false);
  scrollHeight = 200;
  checkFades(0, false, true);
  checkFades(50, true, true);
  checkFades(100, true, false);
  assert.equal(document.querySelector('故事'), null);
  document.querySelector('[data-option="1"] strong').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(opened, work.downloadLinks[1]);
  assert.equal(document.querySelector('[aria-label="关闭"]'), null);
  assert.ok(document.querySelector('.ui-dialog-hint'));
  const escape = new window.Event('keydown'); escape.key = 'Escape'; document.dispatchEvent(escape);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.querySelector('.panel-overlay'), null);
  pick(post('c', '作品'));
  assert.equal(opened, 'https://pan.quark.cn/s/c');
});

test('截图中的类型、集数区间、清晰度和字幕差异不拆分同一作品', () => {
  const pairs = [
    ['律界战争 第一季 War Season 1（2026）[剧情][律政]第01-07集1080p／内嵌中英双语字幕 → ​​​', '律界战争 第一季 War Season 1（2026）第01-07集 ​​​'],
    ['夜曲 第一季 Nocturne Season 1（2026）[犯罪][剧情][悬疑]第01-04集1080p／4K／内嵌中英双语字幕 → ​​​', '夜曲 第一季 Nocturne Season 1（2026）第01-04集 ​​​']
  ];
  for (const [left, right] of pairs) {
    assert.equal(workKey(left), workKey(right));
    const input = [post('a', left), post('b', right)];
    const merged = mergeWorks(input);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].sources.length, 2);
    assert.equal(merged[0].downloadLinks.length, 2);
    assert.equal(isFavorite(merged[0], new Set(['b'])), true);
  }
  assert.notEqual(workKey(pairs[0][0]), workKey(pairs[1][0]));
  assert.notEqual(workKey(pairs[0][0]), workKey(pairs[0][1].replace('2026', '2025')));
  assert.notEqual(workKey(pairs[0][0]), workKey(pairs[0][1].replace('第一季', '第二季').replace('Season 1', 'Season 2')));
  assert.notEqual(workKey('故事 [特别篇]'), workKey('故事'));
  assert.notEqual(workKey('故事2'), workKey('故事'));
});

test('微博话题同名同年时合并省略季数的发布，并保留网盘来源', () => {
  const works = mergeWorks([
    post('topic', '（Percy Jackson and the Olympians） 2026动作冒险', {
      textHtml: '<a>#波西·杰克逊#</a>（Percy Jackson and the Olympians）2026',
      downloadLinks: ['https://pan.baidu.com/s/example']
    }),
    post('season', '波西·杰克逊 第三季Percy Jackson and the Olympians Season 3（2026） 第01-02集', {
      downloadLinks:['https://pan.quark.cn/s/example']
    }),
    post('different-year', '波西·杰克逊（2025）')
  ]);
  assert.equal(works.length, 2);
  const merged = works.find(work => work.memberIds.includes('topic'));
  assert.equal(merged.memberIds.length, 2);
  assert.equal(merged.downloadLinks.length, 2);
  assert.match(merged.title, /第三季/);
});

test('缺少年份的同名来源在归属明确时合并，保留冲突年份、季数和特别篇', () => {
  const dated = post('dated', '独家黑幕 第二季 The Secret Season 2（2026）第01-05集');
  const undated = post('undated', '独家黑幕 第二季 The Secret Season 2 第01-07集', { date:'2026-11-18' });
  const special = post('special', '独家黑幕 第二季 The Secret Season 2（2026）[特别篇]');
  const season3 = post('season3', '独家黑幕 第三季 The Secret Season 3（2026）');
  const works = mergeWorks([undated, dated, special, season3]);
  const merged = works.find(work => work.memberIds.includes('dated'));
  assert.equal(works.length, 3);
  assert.deepEqual(merged.memberIds, ['undated', 'dated']);
  assert.equal(localDetails(merged).info, '2026 · 第 2 季 · 第01-07集');

  const otherYear = post('other', '独家黑幕 第二季 The Secret Season 2（2025）');
  assert.equal(mergeWorks([undated, dated, otherYear]).length, 3);

  const titleOnly = post('topic', '百日谎言', { textHtml:'<a>#百日谎言#</a>' });
  const bilingual = post('bilingual', '百日谎言 A Hundred Days of Lies（2026）');
  assert.equal(mergeWorks([titleOnly, bilingual]).length, 1);
  assert.equal(mergeWorks([titleOnly, { ...bilingual, date:'2026-08-01' }]).length, 2);
});

test('编号话题确认分集，同一剧的分集贴合并并显示最新集数', () => {
  const posts = [
    post('09', '09', { textHtml:'<a>#泰剧你却爱着一个他#</a><a>#泰剧foolinlove#</a> 09' }),
    post('12', '你却爱着一个他 12', { date:'2026-11-18' }),
    post('13', '你却爱着一个他 13', { date:'2026-11-19' }),
    post('sequel', '相遇骤雨中 2'),
    post('original', '相遇骤雨中')
  ];
  const works = mergeWorks(posts);
  assert.equal(works.length, 3);
  assert.deepEqual(works[0].memberIds, ['13', '12', '09']);
  assert.equal(localDetails(works[0]).title, '你却爱着一个他');
  assert.equal(localDetails(works[0]).cardInfo, '第13集');
  assert.deepEqual(works[0].sources.map(source => localDetails(source).sourceEpisode), ['第13集', '第12集', '第09集']);
});

test('合并近期开播的数字片名和带句末标点的双语标题', () => {
  assert.equal(mergeWorks([
    post('a', '12 12 12'),
    post('b', '12 12 12 第一季 12 12 12 Season 1（2026）第01-02集')
  ]).length, 1);
  assert.equal(mergeWorks([
    post('a', '旺达在哪里？第二季 Where Is Wanda? Season 2（2026）第01-05集'),
    post('b', '旺达在哪里 第2季 Where Is Wanda Season 2（2026）第01-04集')
  ]).length, 1);
});

test('原微博抽屉可以覆盖详情，关闭后详情继续保持打开', () => {
  const { document } = parseHTML('<html><body><main class="workspace"></main><div id="panelLayer"></div><div id="drawerLayer"></div></body></html>');
  const root = document.body;
  const options = { root, doc:document, requestFrame:() => 0, cancelFrame() {} };
  const detail = createPanelDialog(options);
  const drawer = createPanelDialog({ ...options, layerSelector:'#drawerLayer' });
  const markup = '<div class="panel-overlay"><div class="ui-mask-layer"></div></div>';
  detail.open(markup);
  drawer.open(markup);
  assert.equal(detail.element.hasAttribute('inert'), true);
  assert.equal(drawer.element.hasAttribute('inert'), false);
  drawer.destroy({ focus:false });
  assert.equal(detail.element.hasAttribute('inert'), false);
  assert.equal(root.querySelector('.workspace').hasAttribute('inert'), true);
  detail.destroy({ focus:false });
  assert.equal(root.querySelector('.workspace').hasAttribute('inert'), false);
});
