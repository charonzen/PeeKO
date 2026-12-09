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

test('已更集数和 4K 资源说明不进入片名', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const details = localDetails({
    title:'多喜一家人 已 更26集 4K资源',
    textHtml:'多喜一家人 已&nbsp;更26集<br>4K资源',
  });
  assert.equal(details.title, '多喜一家人');
  assert.equal(details.lookupTitle, '多喜一家人');
  assert.equal(details.cardInfo, '更新至26集');
  assert.equal(details.series, true);
});

test('方括号片名和紧跟的年份、集数及正文分开', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  for (const title of [
    '[傲慢与偏见](2026)全06集 4K 英语中字 这版没拍那个最有名的场景。1995 版里柯林·菲尔斯从湖里游上来。',
    '［傲慢与偏见］（2026）全06集 4K 英语中字',
    '[剧情][傲慢与偏见](2026)全06集',
  ]) {
    const details = localDetails({ title });
    assert.equal(details.title, '傲慢与偏见');
    assert.equal(details.lookupTitle, '傲慢与偏见');
    assert.equal(details.info, '2026 · 全06集');
    assert.equal(details.series, true);
  }
});

test('从原帖恢复被采集器省略的括号剧名，并识别“更07集”', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const details = localDetails({
    title:'更07集 [4K无损 中字] [惊悚、恐怖] 阳光超市可能没有看上去那么简单，十三条守则，一条都不能破。',
    textHtml:'【午夜法则<img alt="[酷]" title="[酷]" />午夜规则 】更07集 [4K无损 中字]<br />[惊悚、恐怖] <a>#悬疑#</a>',
  });
  assert.equal(details.title, '午夜规则');
  assert.equal(details.lookupTitle, '午夜规则');
  assert.equal(details.info, '更新至07集');
  assert.equal(details.series, true);
});

test('括号内的主季和集数优先于附带的旧季说明', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const details = localDetails({
    title:'4K 中英字 附第一季 The Hunting Wives 玛琳·阿克曼、布里特妮·斯诺主演',
    textHtml:'【狩猎之妻 第二季 全8集】4K 中英字 附第一季<br /><br />The Hunting Wives 玛琳·阿克曼、布里特妮·斯诺主演，上一季的命案还没收尾。',
  });
  assert.equal(details.title, '狩猎之妻');
  assert.equal(details.lookupTitle, '狩猎之妻');
  assert.equal(details.subtitle, 'The Hunting Wives');
  assert.equal(details.info, '第 2 季 · 全8集');
});

test('从原帖分离括号里的电影名和方括号中的画质、字幕、年份', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const details = localDetails({
    title:'[1080P][中英字幕][2026] 第42届圣丹斯评审团大奖',
    textHtml:'【目击者约瑟芬】[1080P][中英字幕][2026]<br /><br />第 42 届圣丹斯评审团大奖',
  });
  assert.equal(details.title, '目击者约瑟芬');
  assert.equal(details.lookupTitle, '目击者约瑟芬');
  assert.equal(details.info, '2026');
  assert.equal(details.series, false);
});

test('从带表情和空格的括号标题恢复片名，跳过画质和字幕后识别全集', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const details = localDetails({
    title:'4K 无损 中英字（全8集）',
    textHtml:'🌟　【指环王：力 量<img alt="[鲜花]" /> 之戒 👩🏽‍💻 】4K　无损 中英字（全8集）<br />[动作、奇幻、冒险]',
  });
  assert.equal(details.title, '指环王:力量之戒');
  assert.equal(details.lookupTitle, '指环王:力量之戒');
  assert.equal(details.info, '全8集');
  assert.equal(details.series, true);
});

test('书名号内的中英文标题优先，书名号外的集数和别名分开', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const details = localDetails({
    title:'《分手代理LoveOnHireTheSeries》1-8集 凤猴~又名《恋爱雇佣》，由',
    textHtml:'<a>亿万泰剧超话</a> 《分手代理LoveOnHireTheSeries》1-8集 凤猴~又名《恋爱雇佣》，由 <a>GinJay超话</a>',
  });
  assert.equal(details.title, '分手代理');
  assert.equal(details.lookupTitle, '分手代理');
  assert.equal(details.subtitle, 'Love on Hire');
  assert.equal(details.info, '1-8集');
  assert.equal(details.series, true);
});

test('未读中的多行超话前缀、双语书名号和集号独立识别', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const cases = [
    ['<a>PuinoonBint超话</a><br>泰百《镇灵》EP7 幕后拍摄花絮', '镇灵', 'EP7'],
    ['<a>亿万泰剧超话</a>#泰剧为爱挥杆#<br>泰百《为爱挥杆》海外鹅译名《爱在球道上》 EP8大结局中字', '为爱挥杆', 'EP8'],
    ['<a>亿万泰剧超话</a>《爱你哦老板ฮักนะMyBoss》官方预告中字', '爱你哦老板', ''],
    ['<a>亿万泰剧超话</a>泰百悬疑剧《第三者ThirdPersonTheSeries》 EP7 一刀未剪', '第三者', 'EP7'],
    ['泰百《UNSEEN》EP1', 'UNSEEN', 'EP1'],
  ];
  for (const [textHtml, title, info] of cases) {
    const details = localDetails({ title:'旧版采集标题', textHtml });
    assert.equal(details.title, title);
    assert.equal(details.lookupTitle, title);
    assert.equal(details.info, info);
  }
});

test('从评分和获奖介绍后的“导演新作”提取书名号中的片名', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const title = '豆瓣8.6，威尼斯电影节评审团大奖，李沧东导演新作《可能的爱情》';
  const details = localDetails({ title, textHtml:title });
  assert.equal(details.title, '可能的爱情');
  assert.equal(details.lookupTitle, '可能的爱情');
  assert.equal(details.series, false);

  const mixed = localDetails({ title:'回顾《旧作》并介绍李沧东导演新作《可能的爱情 Possible Love》', textHtml:'回顾《旧作》并介绍李沧东导演新作《可能的爱情 Possible Love》' });
  assert.equal(mixed.title, '可能的爱情');
  assert.equal(mixed.subtitle, 'Possible Love');
});

test('题材和地区前缀不进入书名号片名，括号内的更新简写识别为集数', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  for (const prefix of ['恐怖泰剧', '悬疑韩剧', '']) {
    const raw = `${prefix}《午夜规则》（更至07）`;
    const details = localDetails({ title:raw, textHtml:raw });
    assert.equal(details.title, '午夜规则');
    assert.equal(details.lookupTitle, '午夜规则');
    assert.equal(details.info, '更新至07集');
    assert.equal(details.sourceEpisode, '更新至07集');
  }
});

test('通用地区、题材和推荐前缀与书名号片名分离', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const examples = [
    ['日本动画《愚者之夜》（12集全）', '愚者之夜', '全12集'],
    ['科幻剧《银翼杀手2099》（8集全）', '银翼杀手2099', '全8集'],
    ['高分犯罪纪录片《一切如你所见》，豆瓣8.7分。', '一切如你所见', ''],
    ['高分电影《峡湾》', '峡湾', ''],
    ['医疗台剧《急诊室的奇迹》（8集全）霍建华 / 杨谨华', '急诊室的奇迹', '全8集'],
    ['魔幻剧《指环王：力量之戒》第三季（内含1-2季）', '指环王:力量之戒', '第 3 季'],
    ['韩影《可能的爱》豆瓣评分8.6。', '可能的爱', ''],
    ['犯罪片《黄金时段》，罗伯特·帕丁森主演', '黄金时段', ''],
  ];
  for (const [raw, title, info] of examples) {
    const details = localDetails({ title:raw, textHtml:raw });
    assert.equal(details.title, title);
    assert.equal(details.lookupTitle, title);
    assert.equal(details.info, info);
  }
});

test('题材前缀叠加、别名和剧情年份都不会混进主片名', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const examples = [
    ['高分治愈英剧《小先知》（6集全）', '小先知', '全6集'],
    ['末日丧尸片《天启Z：新世界》（内含第一部《天启Z：完结的起点》）', '天启Z:新世界', ''],
    ['重口科幻喜剧《异种妊娠》又名《妈，我怀了外星宝宝》', '异种妊娠', ''],
    ['高分bl电影《黑球》，豆瓣8.6分', '黑球', ''],
    ['末日科幻片《末世行者》（雅各布·艾洛蒂 / 玛格丽特·库里）', '末世行者', ''],
  ];
  for (const [header, title, info] of examples) {
    const details = localDetails({
      title:`${header} 故事发生在1932年`,
      textHtml:`${header}<br>故事发生在1932年`,
    });
    assert.equal(details.title, title);
    assert.equal(details.lookupTitle, title);
    assert.equal(details.info, info);
    assert.equal(details.year, undefined);
  }
});

test('有完整书名号时不依赖前缀词表，也优先于泛用话题', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const textHtml = '#今晚推荐#<br>这个周末跟朋友看的《海边来信 Letters from the Coast》（2026）';
  const details = localDetails({ title:'这个周末跟朋友看的《海边来信 Letters from the Coast》（2026）', textHtml });
  assert.equal(details.title, '海边来信');
  assert.equal(details.lookupTitle, '海边来信');
  assert.equal(details.subtitle, 'Letters from the Coast');
  assert.equal(details.year, '2026');
  assert.equal(localDetails({ title:'没想到去年漏了《长夜》这部' }).title, '长夜');
});

test('规格和压制组话题开头的帖子可用又名字段识别作品', async () => {
  const { localDetails } = await import('../src/services/work-display.js');
  const details = localDetails({
    title:'2016 ◆HD1080P.韩语中字 ◆主演:李帝勋 ◆又名: 信号 / 暗号 / 解码追凶(港) / Signal',
    textHtml:'【韩剧】#霸王龙压制组##信号# 2016<br>◆HD1080P.韩语中字<br>◆主演:李帝勋<br>◆又名: 信号 / 暗号 / 解码追凶(港) / Signal<br>◆简介: 剧情',
  });
  assert.equal(details.title, '信号');
  assert.equal(details.lookupTitle, '信号');
  assert.equal(details.subtitle, 'Signal');
  assert.equal(details.year, '2016');
  assert.equal(details.series, true);
});
