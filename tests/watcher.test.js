import test from "node:test";
import assert from "node:assert/strict";
import { createWeiboEngine } from "../shared/weibo-engine.js";
import { createDesktopWatcher, migrateLegacyState, toDisplayPosts } from "../src/services/watcher.js";

function fixture(fetchStrategy = 'mobile', onProgress = () => {}, comments = [], qrPayloads = {}, mobileComments = []) {
  let state = { schemaVersion: 1, accounts: [], posts: [], contentRangeDays: 30, refreshIntervalHours: 6, linkedWeiboAccount: { linked: true } };
  let requests = 0;
  const timeline = [];
  const checked = [];
  const scanned = [];
  let rejectRequests = false;
  const transport = async (command, args) => {
    if (command === 'read_watcher_state') return structuredClone(state);
    if (command === 'write_watcher_state') { state = structuredClone(args.value); return; }
    if (command === 'ensure_weibo_session') return;
    if (command === 'scan_comment_qr') {
      scanned.push(args.url);
      return qrPayloads[args.url] || [];
    }
    if (command === 'weibo_cookie') return args.name === 'SUB' ? 'fixture-cookie' : '';
    if (command === 'desktop_fetch' || command === 'weibo_page_fetch') {
      requests++;
      if (rejectRequests) throw new Error('HTTP 403: fixture rejection');
      const url = new URL(args.url);
      let payload = { ok: 1, data: { cards: [] } };
      if (url.hostname === 't.cn') return { status:200, url:'https://pan.quark.cn/s/from-short-qr', text:'', contentType:'text/html' };
      if (url.pathname.endsWith('/buildComments')) {
        checked.push(url.searchParams.get('id'));
        payload.data = comments;
      }
      else if (url.pathname.endsWith('/hotflow')) payload.data = { data:mobileComments };
      else if (url.pathname === '/ajax/profile/info') payload.data.user = { id:'12345', idstr:url.searchParams.has('custom') ? '12345' : undefined, screen_name:'测试账号', avatar_hd:'https://tvax2.sinaimg.cn/avatar.jpg' };
      else if (url.searchParams.get('type') === 'uid') payload.data.userInfo = { id: url.searchParams.get('value'), screen_name: '测试账号' };
      else if ((url.pathname.includes('getIndex') || url.pathname.includes('mymblog')) && (!url.searchParams.has('page') || url.searchParams.get('page') === '1')) {
        const uid = url.searchParams.get('containerid')?.match(/(?:107603|230413|100505)(\d+)/)?.[1] || '12345';
        const post = (id, extra={}) => ({ id, mid:id, created_at: new Date().toISOString(), user: {id:uid,screen_name:'测试账号'}, text:`作品${id} <a href="https://pan.quark.cn/s/${id}">夸克</a>`, pics:[{large:{url:'https://wx1.sinaimg.cn/large/test.jpg'}}], ...extra });
        payload.data.cards = [post('one'), post('repost',{retweeted_status:{id:'original'}}), post('old',{created_at:new Date(Date.now()-100*86400000).toISOString()})].map(mblog=>({card_type:9,mblog}));
        if (url.pathname.includes('mymblog')) payload.data.list = timeline.length ? timeline.map(item => post(item.id, item)) : payload.data.cards.map(card => card.mblog);
      }
      return { status:200,url:args.url,text:JSON.stringify(payload),contentType:'application/json' };
    }
    throw Error(`Unexpected command: ${command}`);
  };
  const watcher = createDesktopWatcher({ call: transport, fetchStrategy, onProgress });
  return { watcher, scanned, timeline, checked, rejectNetwork() { rejectRequests = true; }, get state() { return state; }, get requests() { return requests; } };
}

test('桌面网页接口使用相同原创和日期过滤规则', async () => {
  const f = fixture('web');
  await f.watcher.engine.addAccount('12345');
  assert.equal(f.state.posts.length, 1);
  assert.equal(f.state.posts[0].id, 'one');
  await f.watcher.engine.refreshAllAccounts();
  assert.equal(f.state.posts.length, 1);
  assert.equal(f.state.lastRefreshDiagnostics[0].containerid, 'ajax-mymblog');
  f.watcher.dispose();
});

test('接口拒绝访问时保留历史内容并记录错误', async () => {
  const f = fixture('web');
  await f.watcher.engine.addAccount('12345');
  const ids = f.state.posts.map(post => post.id);
  f.rejectNetwork();
  const result = await f.watcher.engine.refreshAllAccounts();
  assert.deepEqual(f.state.posts.map(post => post.id), ids);
  assert.equal(f.state.accounts.length, 1);
  assert.ok(result.diagnostics[0].error);
  f.watcher.dispose();
});

test('真实添加、去重添加、删除与信息流关联，数据重读不丢失', async () => {
  const f=fixture();
  const result=await f.watcher.engine.addAccount('12345');
  assert.equal(result.account.uid,'12345');
  assert.equal(f.state.accounts.length,1);
  assert.equal(f.state.posts.length,1);
  assert.equal(f.state.posts[0].accountUid,'12345');
  assert.equal(toDisplayPosts(f.state,f.watcher.engine).length,1);
  assert.ok(f.requests>0);
  await f.watcher.engine.addAccount('https://m.weibo.cn/profile/12345');
  assert.equal(f.state.accounts.length,1);
  await f.watcher.engine.removeAccount('12345');
  assert.deepEqual(f.state.accounts,[]);
  assert.deepEqual(f.state.posts,[]);
  assert.deepEqual((await f.watcher.engine.getState()).accounts,[]);
  f.watcher.dispose();
});

test('刷新实际经过网络，时间范围扩大触发回填，周期保存', async () => {
  const f=fixture();await f.watcher.engine.addAccount('12345');const before=f.requests;
  await f.watcher.engine.refreshAllAccounts();assert.ok(f.requests>before);
  await f.watcher.engine.updateContentRange(90);assert.equal(f.state.accounts[0].collectionVersion,0);
  await f.watcher.engine.updateRefreshInterval(12);assert.equal(f.state.refreshIntervalHours,12);
  assert.equal((await f.watcher.engine.getState()).contentRangeDays,90);
  await assert.rejects(f.watcher.engine.updateRefreshInterval(1));
  f.watcher.dispose();
});

test('标题规则与过滤共用插件核心', () => {
  const engine=createWeiboEngine({chrome:{},fetch(){throw Error('Unexpected network');}});
  assert.equal(engine.cleanPostTitleText('「自译#新片推荐#」【疑婴夜生 (Yön lapsi)】(2026) 翻译','7316388300'),'疑婴夜生 (Yön lapsi)(2026)');
  const base={createdAt:new Date().toISOString(),textHtml:'同一个电影 2026',downloadLinks:['https://pan.quark.cn/s/test']};
  const posts=engine.normalizePosts([{...base,id:'h',accountUid:'7316388300'},{...base,id:'y',accountUid:'1732580774'}]);
  assert.equal(posts[0].id,'y');assert.equal(posts.length,1);
  const visible=toDisplayPosts({accounts:[{uid:'1732580774'}],posts:[{...base,id:'no-link',accountUid:'1732580774',downloadLinks:[]}],contentRangeDays:30},engine);
  assert.deepEqual(visible,[]);
});

test('历史数据迁移保留来源，不把未知账号伪造为订阅', () => {
  const state=migrateLegacyState({legacyPosts:[{id:'1',author:'远鉴的小跟班v',date:'11/01 12:00',title:'电影',poster:'https://wx1.sinaimg.cn/p.jpg',downloadLinks:[]},{id:'2',author:'未知来源',date:'11/01 12:00'}]},new Date('2026-11-15T12:00:00'));
  assert.equal(state.accounts.length,1);assert.equal(state.accounts[0].uid,'1732580774');
  assert.equal(state.posts.length,1);assert.match(state.migrationNotice,/1 条/);
});


test('添加账号按实际采集阶段上报进度，保存前完成链接检查', async () => {
  const progress = [];
  const f = fixture('web', event => progress.push(event));
  await f.watcher.engine.addAccount('12345');
  assert.deepEqual(progress.slice(0, 2).map(event => event.stage), ['checking', 'resolving']);
  assert.ok(progress.some(event => event.stage === 'fetching' && event.page === 1));
  const checks = progress.filter(event => event.stage === 'enriching');
  assert.equal(checks[0].completed, 0);
  assert.equal(checks.at(-1).completed, checks.at(-1).total);
  const profile = progress.find(event => event.stage === 'profile');
  assert.equal(profile.avatar, 'https://tvax2.sinaimg.cn/avatar.jpg');
  assert.ok(progress.indexOf(profile) < progress.findIndex(event => event.stage === 'enriching'));
  assert.equal(f.state.accounts[0].avatar, profile.avatar);
  assert.equal(progress.at(-1).stage, 'saving');
  assert.equal(progress.at(-1).completed, f.state.posts.length);
  f.watcher.dispose();
});

test('迅雷和百度分享链接保留并显示网盘名称', () => {
  const engine = createWeiboEngine({ chrome:{}, fetch() {} });
  const post = { id:'cloud', accountUid:'12345', createdAt:new Date().toISOString(), textHtml:'测试作品',
    downloadLinks:['https://pan.xunlei.com/s/cloud', 'https://pan.baidu.com/s/cloud', 'https://example.org/?pan.baidu.com'] };
  const [card] = toDisplayPosts({ accounts:[{ uid:'12345' }], posts:[post], contentRangeDays:30 }, engine);
  assert.equal(card.source, '迅雷云盘、百度网盘');
  assert.deepEqual(card.downloadLinks, post.downloadLinks.slice(0, 2));
});

test('正文已有夸克链接时，仍收集作者评论里的迅雷和百度链接并分别渲染', async () => {
  const { postCard } = await import('../src/components/post-card.js');
  const f = fixture('web', () => {}, [
    { id:'c1', user:{ id:'12345' }, text:'https://pan.xunlei.com/s/test https://pan.baidu.com/s/test' },
    { id:'c2', user:{ id:'98765' }, text:'https://pan.baidu.com/s/unrelated' },
  ]);
  await f.watcher.engine.addAccount('12345');
  const [card] = toDisplayPosts(f.state, f.watcher.engine);
  const html = postCard(card, { favorites:new Set() });
  assert.equal((html.match(/class="download-tag"/g) || []).length, 3);
  assert.match(html, />夸克<\/span>/);
  assert.match(html, />迅雷<\/span>/);
  assert.match(html, />百度<\/span>/);
  const downloadLinks = [...card.downloadLinks, 'https://pan.quark.cn/s/another', 'https://example.org/share'].reverse();
  const groupedHtml = postCard({ ...card, downloadLinks }, { favorites:new Set() });
  assert.deepEqual([...groupedHtml.matchAll(/class="download-tag">([^<]+)<\/span>/g)].map(match => match[1]), ['夸克', '迅雷', '百度', '链接']);
  assert.doesNotMatch(html, /unrelated/);
  f.watcher.dispose();
});

test('只解析帖主评论图片的二维码，合并现有网盘链接并忽略无关地址', async () => {
  const ownImage = 'https://wx1.sinaimg.cn/large/author-qr.jpg';
  const otherImage = 'https://wx1.sinaimg.cn/large/other-qr.jpg';
  const link = 'https://pan.baidu.com/s/from-qr';
  const f = fixture('web', () => {}, [
    { id:'c1', user:{ id:'12345' }, pic:{ large:{ url:ownImage } }, text:link },
    { id:'c2', user:{ id:'98765' }, pic:{ large:{ url:otherImage } } },
  ], { [ownImage]:[link, 'https://pan.xunlei.com/s/from-qr', 'https://example.com/other'] });
  await f.watcher.engine.addAccount('12345');
  assert.deepEqual(f.scanned, [ownImage]);
  assert.deepEqual(f.state.posts[0].downloadLinks, [
    'https://pan.quark.cn/s/one', link, 'https://pan.xunlei.com/s/from-qr',
  ]);
  f.watcher.dispose();
});

test('桌面评论缺图时读取移动评论中的图片 ID，并解析二维码短链', async () => {
  const id = 'abcdef1234567890';
  const image = `https://wx1.sinaimg.cn/large/${id}.jpg`;
  const f = fixture('web', () => {}, [], { [image]:['https://t.cn/qr-test'] }, [
    { id:'mobile-c1', user:{ idstr:'12345' }, pic:{ pic_id:id } },
  ]);
  await f.watcher.engine.addAccount('12345');
  assert.deepEqual(f.scanned, [image]);
  assert.ok(f.state.posts[0].downloadLinks.includes('https://pan.quark.cn/s/from-short-qr'));
  f.watcher.dispose();
});

test('隐藏归到已订阅主页的其他作者微博，保留没有作者 UID 的历史条目', () => {
  const base = { accountUid:'7798368637', createdAt:new Date().toISOString(), downloadLinks:['https://pan.quark.cn/s/example'] };
  const posts = [
    { ...base, id:'5371749401101521', textHtml:'其他作者的作品', user:{ uid:'9032179676', screenName:'追剧阿亮' } },
    { ...base, id:'legacy', textHtml:'历史作品', user:{ screenName:'踏雪寻梦km' } },
  ];
  const engine = { getDownloadLinks:post => post.downloadLinks, cleanPostTitleText:text => text };
  const visible = toDisplayPosts({ accounts:[{ uid:base.accountUid }], posts, contentRangeDays:30 }, engine);
  assert.deepEqual(visible.map(post => post.id), ['legacy']);
});

test('微博短地址自动解析 UID，并用数字地址去重订阅', async () => {
  const f = fixture('web');
  const result = await f.watcher.engine.addAccount('https://weibo.com/example-alias');
  assert.equal(result.account.uid, '12345');
  assert.equal(result.account.profileUrl, 'https://weibo.com/u/12345');
  assert.equal(f.state.posts[0].accountUid, '12345');
  await f.watcher.engine.addAccount('https://weibo.com/u/12345');
  assert.equal(f.state.accounts.length, 1);
  f.watcher.dispose();
});

test('解除微博关联保留订阅与采集记录', async () => {
  const f = fixture('web');
  await f.watcher.engine.addAccount('12345');
  const before = f.state;
  await f.watcher.engine.unlinkWeibo();
  assert.equal(f.state.linkedWeiboAccount, null);
  assert.deepEqual(f.state.accounts, before.accounts);
  assert.deepEqual(f.state.posts, before.posts);
  f.watcher.dispose();
});

test('首次绑定时，访客 Cookie 和可打开微博首页不足以证明登录成功', async () => {
  let state = { schemaVersion:1, accounts:[], posts:[], contentRangeDays:60, refreshIntervalHours:6 };
  const reads = [];
  const watcher = createDesktopWatcher({ call:async (command, args) => {
    if (command === 'read_watcher_state') return structuredClone(state);
    if (command === 'write_watcher_state') { state = structuredClone(args.value); return; }
    if (command === 'weibo_cookie') return args.name === 'SUB' ? 'guest-cookie' : '';
    if (command === 'weibo_signed_in_profile') return null;
    if (command === 'weibo_page_fetch' || command === 'desktop_fetch') {
      reads.push(new URL(args.url).pathname);
      return { status:200, url:args.url, contentType:'application/json', text:'{"ok":1,"data":{}}' };
    }
    assert.fail(command);
  } });
  const account = await watcher.engine.checkWeiboLink();
  assert.equal(account.accessReady, false);
  assert.match(account.accessError, /尚未验证微博登录/);
  assert.ok(reads.includes('/ajax/config/get_config'));
  assert.ok(!reads.includes('/'));
});

test('刷新进度按账号结束更新计数，并轮流显示仍在采集中的账号', async () => {
  const { createRefreshProgress } = await import('../src/services/collection-progress.js');
  const progress = createRefreshProgress();
  progress.update({ stage:'refresh-start', totalAccounts:2 });
  progress.update({ uid:'1', screenName:'账号甲' });
  progress.update({ uid:'2', screenName:'账号乙' });
  progress.update({ stage:'fetching', uid:'1', page:2 });
  progress.update({ stage:'enriching', uid:'2', page:1, completed:3, total:5 });
  assert.equal(progress.text(0), '已检测 0/2 个订阅 · 账号甲 · 正在读取第 2 页微博');
  assert.equal(progress.text(1), '已检测 0/2 个订阅 · 账号乙 · 正在检查第 1 页下载链接 · 3/5 条');
  progress.update({ stage:'account-complete', uid:'2', completedAccounts:1 });
  assert.match(progress.text(1), /已检测 1\/2 个订阅 · 账号甲/);
  progress.update({ stage:'account-complete', uid:'1', completedAccounts:2 });
  assert.equal(progress.text(), '已检测 2/2 个订阅 · 正在整理同步结果');
});

test('订阅账号在他人微博楼中楼补链，刷新回填、去重并按 UID 解除关联', async t => {
  const image = 'https://wx1.sinaimg.cn/large/subscribed.jpg';
  const link = 'https://pan.baidu.com/s/subscribed';
  const f = fixture('web', () => {}, [
    { id:'root', user:{ id:'77777', screen_name:'测试账号' }, text:'https://pan.baidu.com/s/unrelated',
      comments:[{ id:'reply', user:{ idstr:'98765' }, text:link, pic_url:image }] },
    { id:'same', user:{ id:98765 }, text:link },
  ], { [image]:['https://t.cn/short'] });
  const { engine } = f.watcher;
  t.after(() => f.watcher.dispose());
  await engine.addAccount('12345');
  const links = () => engine.getDownloadLinks(f.state.posts[0]);
  assert.deepEqual(links(), ['https://pan.quark.cn/s/one']);
  assert.deepEqual(f.scanned, []);
  f.state.accounts.push({ uid:'98765', screenName:'测试账号' });
  await engine.refreshAllAccounts();
  assert.deepEqual(links(), ['https://pan.quark.cn/s/one', link, 'https://pan.quark.cn/s/from-short-qr']);
  assert.equal(f.state.posts[0].accountUid, '12345');
  await engine.removeAccount('98765');
  assert.deepEqual(links(), ['https://pan.quark.cn/s/one']);
});

test('评论规则升级只分批检查缓存，新增微博和新增评论不受限，零评论跳过', async t => {
  const f = fixture('web');
  t.after(() => f.watcher.dispose());
  const { engine } = f.watcher;
  f.timeline.push(...Array.from({length:20}, (_, i) => ({ id:String(i+1), comments_count:1 })));
  await engine.addAccount('12345');
  f.state.accounts[0].collectionVersion = 3;
  for (const post of f.state.posts) {
    post.quarkCheckVersion = 12;
    delete post.subscriptionKey;
    delete post.commentCount;
  }
  f.checked.length = 0;
  await engine.refreshAllAccounts();
  assert.equal(f.checked.length, 2);
  const first = [...f.checked];
  f.checked.length = 0;
  f.timeline.find(item => item.id === first[0]).comments_count++;
  f.timeline.push({ id:'new', comments_count:1 }, { id:'empty', comments_count:0 });
  await engine.refreshAllAccounts();
  assert.equal(f.checked.length, 4);
  assert.ok(f.checked.includes(first[0]) && f.checked.includes('new'));
  assert.ok(!f.checked.includes(first[1]) && !f.checked.includes('empty'));
});
