import { parseHTML } from 'linkedom';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostDetail } from '../src/components/post-detail.js';
import { createDoubanDetailsLoader } from '../src/services/douban-details.js';

test('打开详情才匹配豆瓣，简介和评分在原有详情内更新', async () => {
  const { document } = parseHTML('<html><body><div id="app"></div></body></html>');
  const root = document.getElementById('app');
  const panel = {
    open(html) { root.innerHTML = html; this.element = root.firstElementChild; },
    destroy() { this.element.remove(); this.element = null; }
  };
  const requests = [];
  const detail = createPostDetail({ root, panel, fetchDoubanDetail(work) {
    return new Promise(resolve => requests.push({ work, resolve }));
  } });
  const work = { id:'1', title:'律界战争 第一季 War Season 1（2026）全8集', textHtml:'微博原文' };
  assert.equal(requests.length, 0);
  assert.ok(detail.open(work));
  assert.equal(root.querySelector('.post-detail-body-slot').hidden, true);
  assert.equal(root.querySelector('.post-detail-body').textContent, '');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests[0].work, { title:'律界战争', originalTitle:'War', year:2026, season:1 });
  const body = root.querySelector('.post-detail-body-slot');
  const synopsis = body.querySelector('.post-detail-body');
  const animations = [];
  Object.defineProperty(body, 'offsetHeight', { get:() => synopsis.hidden ? 18 : 60 });
  body.animate = (frames, options) => { animations.push({ frames, options }); };
  synopsis.animate = (frames, options) => { animations.push({ frames, options }); };
  await new Promise(resolve => setTimeout(resolve, 175));
  assert.match(body.querySelector('.post-detail-ai-label').textContent, /AI 简介/);
  assert.equal(body.hidden, false);
  assert.equal(body.getAttribute('aria-busy'), 'true');
  assert.equal(synopsis.hidden, true);
  const url = 'https://movie.douban.com/subject/37489171/';
  requests[0].resolve({ cached:false, details:{ url, synopsis:'剧情概述', rating:{ score:7.7, stars:4, votes:1066 } } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(animations[0].frames, [{ opacity:0 }, { opacity:1 }]);
  assert.deepEqual(animations[1].frames, [{ height:'18px' }, { height:'60px' }]);
  assert.equal(animations[0].options.duration, 440);
  assert.equal(body.hidden, false);
  assert.equal(body.getAttribute('aria-busy'), 'false');
  assert.equal(root.querySelector('.post-detail-body').textContent, '剧情概述');
  assert.equal(root.querySelector('.post-detail-rating-score').textContent, '豆瓣 7.7 / 10');
  assert.equal(root.querySelector('.post-detail-rating-stars').style.getPropertyValue('--rating-fill'), '80%');
  assert.equal(root.querySelector('.post-detail-douban').dataset.downloadUrl, url);
  detail.close();

  detail.open(work);
  await new Promise(resolve => setImmediate(resolve));
  detail.close();
  detail.open({ ...work, id:'2', textHtml:'另一个弹窗的正文' });
  requests[1].resolve({ cached:false, details:{ url, synopsis:'迟到的结果' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(root.querySelector('.post-detail-body-slot').hidden, true);
  requests[2].resolve(null);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(root.querySelector('.post-detail-body-slot').hidden, false);
  assert.equal(root.querySelector('.post-detail-body-slot').getAttribute('aria-busy'), 'false');
  assert.equal(root.querySelector('.post-detail-ai-status').textContent, '暂未获取到简介');
  assert.equal(root.querySelector('.post-detail-rating').hidden, true);
});

test('同一作品的请求合并，保存结果打开即显示，未命中仍可重试', async () => {
  const identity = { title:'律界战争', year:2026, season:1 };
  const record = { url:'https://movie.douban.com/subject/37489171/', synopsis:'剧情概述' };
  const expiresAt = Date.now() + 60_000;
  let calls = 0;
  const load = createDoubanDetailsLoader(async () => ++calls === 1 ? null : { details:record, cached:false, expiresAt });
  const first = load(identity);
  assert.equal(load(identity), first);
  assert.equal(await first, null);
  await load(identity);
  assert.deepEqual(load(identity), { details:record, cached:true, expiresAt });
  assert.equal(calls, 2);

  const { document } = parseHTML('<html><body><div id="app"></div></body></html>');
  const root = document.getElementById('app');
  let animated = false;
  const panel = { open(html) {
    root.innerHTML = html;
    this.element = root.firstElementChild;
    this.element.querySelector('.post-detail-body-slot').animate = () => { animated = true; };
  } };
  const detail = createPostDetail({ root, panel, fetchDoubanDetail:load });
  detail.open({ id:'1', title:'律界战争 第一季 War Season 1（2026）全8集' });
  assert.equal(root.querySelector('.post-detail-body').textContent, '剧情概述');
  assert.equal(root.querySelector('.post-detail-rating').hidden, false);
  assert.equal(root.querySelector('.post-detail-rating-score').textContent, '暂无评分');
  assert.equal(root.querySelector('.post-detail-rating-stars').hidden, true);
  assert.equal(root.querySelector('.post-detail-rating-votes').textContent, '');
  assert.equal(animated, false);
  assert.equal(root.querySelector('.post-detail-body-slot').getAttribute('aria-busy'), 'false');
  assert.equal(calls, 2);
});

test('详情内存缓存到期后重新读取，缩短时间范围时清除旧缓存', async () => {
  const work = { title:'示例作品' };
  let now = 100;
  const requests = [];
  const load = createDoubanDetailsLoader(() => new Promise(resolve => requests.push(resolve)), { now:() => now });
  const first = load(work);
  await Promise.resolve();
  requests[0]({ details:{ synopsis:'第一次结果' }, expiresAt:200 });
  await first;
  assert.equal(load(work).details.synopsis, '第一次结果');

  now = 200;
  const expired = load(work);
  await Promise.resolve();
  assert.equal(requests.length, 2);
  load.clear();
  const current = load(work);
  await Promise.resolve();
  requests[1]({ details:{ synopsis:'旧范围结果' }, expiresAt:500 });
  await expired;
  assert.equal(load(work), current);
  requests[2]({ details:{ synopsis:'当前范围结果' }, expiresAt:300 });
  await current;
  assert.equal(load(work).details.synopsis, '当前范围结果');
});

test('外站简介显示来源，豆瓣评分和搜索入口保持独立', () => {
  const { document } = parseHTML('<html><body><div id="app"></div></body></html>');
  const root = document.getElementById('app');
  const panel = { open(html) { root.innerHTML = html; this.element = root.firstElementChild; } };
  const url = 'https://tvn.cjenm.com/ko/happyanding/';
  const detail = createPostDetail({ root, panel, fetchDoubanDetail:() => ({
    cached:true, details:{ synopsis:'剧情概述', synopsisSource:url, seriesSynopsis:true }
  }) });
  detail.open({ id:'1', title:'炙热的告别' });
  assert.equal(root.querySelector('.post-detail-body').textContent, '剧情概述');
  assert.equal(root.querySelector('.post-detail-ai-label').textContent, '系列简介');
  assert.equal(root.querySelector('.post-detail-synopsis-source').dataset.downloadUrl, url);
  assert.equal(root.querySelector('.post-detail-synopsis-source').hidden, false);
  assert.equal(root.querySelector('.post-detail-rating').hidden, true);
  assert.match(root.querySelector('.post-detail-douban').dataset.downloadUrl, /^https:\/\/www\.douban\.com\/search/);
});
