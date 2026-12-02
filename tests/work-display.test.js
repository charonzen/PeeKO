import test from 'node:test';
import assert from 'node:assert/strict';

test('微博话题里的中文片名优先，原语言片名作为副标题', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const english = 'Percy Jackson and the Olympians';
  const bilingual = localDetails({ title:`(${english}) 2026` }, `#波西·杰克逊#（${english}）2026`);
  assert.equal(bilingual.title, '波西·杰克逊');
  assert.equal(bilingual.subtitle, english);
  assert.equal(bilingual.search, '波西·杰克逊 2026');
  const korean = localDetails({ title:'（뜨거운 안녕）2026' }, '#炙热的告别#（뜨거운 안녕）2026');
  assert.equal(korean.title, '炙热的告别');
  assert.equal(korean.subtitle, '뜨거운 안녕');
  const inline = localDetails({ title:'律界战争 第一季 War Season 1（2026）全8集' });
  assert.equal(inline.title, '律界战争');
  assert.equal(inline.subtitle, 'War');
});

test('电影封面展示年份，剧集封面只显示季集信息', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  assert.equal(localDetails({ title:'（뜨거운 안녕）2026喜剧', textHtml:'#炙热的告别#（뜨거운 안녕）2026' }).cardInfo, '2026');
  assert.equal(localDetails({ title:'律界战争 第一季 War Season 1（2026）全8集' }).cardInfo, '第 1 季 · 全8集');
  assert.equal(localDetails({ title:'示例作品（2026）', textHtml:'#示例作品# 2026<br>剧集 · 悬疑' }).cardInfo, '');
});

test('年份后紧贴换行的 4K 说明时，中阿双语片名与正文分开', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const { toDisplayPosts } = await import('../src/services/watcher.js');
  const { createWeiboEngine } = await import('../shared/weibo-engine.js');
  const textHtml = '总统的蛋糕 مملكة القصب 2025<br />4K自压官中 第78届<a href="https://s.weibo.com/">#戛纳电影节#</a> 金摄影机奖<br /><br />90年代的伊拉克，九岁的拉米娅想尽办法准备蛋糕。';
  const engine = createWeiboEngine({ chrome:{}, fetch() {} });
  const source = { id:'1', accountUid:'7508181784', createdAt:new Date().toISOString(), textHtml,
    downloadLinks:['https://pan.quark.cn/s/example'] };
  const [post] = toDisplayPosts({ accounts:[{ uid:source.accountUid }], posts:[source] }, engine);
  const assertDetails = details => {
    assert.equal(details.title, '总统的蛋糕');
    assert.equal(details.subtitle, 'مملكة القصب');
    assert.equal(details.year, '2025');
    assert.equal(details.search, '总统的蛋糕 2025');
  };
  assertDetails(localDetails(post));
  assertDetails(localDetails({ title:'总统的蛋糕 مملكة القصب 20254K自压官中 第78届金摄影机奖', textHtml }));
  assertDetails(localDetails({ title:'总统的蛋糕 مملكة القصب 20254K自压官中 第78届金摄影机奖' }));
  assertDetails(localDetails({ title:'总统的蛋糕（مملكة القصب）2025' }));
});

test('优先读取标题行与有效话题，正文中的旧年份不作为该季的发行年份', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const lost = localDetails({ title:'2026 悬疑｜日语中字 正文', textHtml:'#LOST10# 2026<br>悬疑｜日语中字' });
  assert.equal(lost.lookupTitle, 'LOST10');
  assert.equal(lost.year, '2026');
  const questionnaire = localDetails({ title:'禁忌问卷 口に関するアンケート 清水崇 × 背筋', textHtml:'禁忌问卷 口に関するアンケート<br>清水崇 × 背筋' });
  assert.equal(questionnaire.title, '禁忌问卷');
  assert.equal(questionnaire.subtitle, '口に関するアンケート');
  const headline = '《赛博朋克：边缘行者》第二季在 IMDb 评分上超越第一季';
  const animated = localDetails({ title:`${headline} 第一季于 2022 年发布`, textHtml:`${headline}<br>第一季于 2022 年发布` });
  assert.equal(animated.lookupTitle, '赛博朋克:边缘行者');
  assert.equal(animated.season, 2);
  assert.equal(animated.year, undefined);
  assert.equal(localDetails({ title:'1917（2019）' }).lookupTitle, '1917');
  assert.equal(localDetails({ title:'1917（2019）' }).year, '2019');
  assert.equal(localDetails({ title:'1917' }).year, undefined);
  assert.equal(localDetails({ title:'2026', textHtml:'#爱的烙印#（รักนี้ตีตรา）2026' }).subtitle, 'รักนี้ตีตรา');
});

test('双语标题保留英文名中的逗号和撇号', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  for (const apostrophe of ["'", '’']) {
    const english = `Trust Me, I${apostrophe}m a Doctor`;
    const title = `相信我，我是医生 ${english} 2026`;
    const details = localDetails({ title }, title);
    assert.equal(details.title, '相信我，我是医生');
    assert.equal(details.lookupTitle, '相信我，我是医生');
    assert.equal(details.subtitle, english);
    assert.equal(details.year, '2026');
  }
});
