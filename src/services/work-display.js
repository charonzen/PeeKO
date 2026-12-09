import { editionPattern, seasonNumber, workKey } from './work-title.js';

const yearPattern = /\b(?:19|20)\d{2}(?=\b|(?:[248]k|(?:480|720|1080|2160)p)\b)/giu;
const episodePattern = /(?:第\s*\d+(?:\s*[-—~至到]\s*\d+)?\s*集|(?:已\s*更(?:\s*新)?|更\s*新|更(?=\s*(?:[至到]|第?\s*\d+\s*集)))\s*(?:至|到)?\s*(?:第\s*)?\d+\s*集|(?<!\d)\d{1,3}\s*集\s*全|全\s*\d+\s*(?:集|完(?=$|\s|[，。!！]))|(?<![\p{L}\p{N}])ep\.?\s*\d{1,3}\b|(?<!\d)\d{1,3}\s*[-—~至到]\s*\d{1,3}\s*集)/iu;
const han = /\p{Script=Han}/u;
const originalScript = /[\p{Script=Latin}\p{Script=Arabic}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const genericTopic = /^(?:我在微博聊电影|电影推荐|新片推荐|电视剧推荐|超话)$/u;
const normalized = text => String(text || '').normalize('NFKC')
  .replace(/(?:[#*0-9]\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F]|[\u200b-\u200f\ufeff])/gu, '')
  .replace(/[^\S\r\n]+/gu, ' ').trim();
const unwrapped = name => name.replace(/^[《(「【]+|[》)」】]+$/gu, '').trim();

export function weiboBodyText(html) {
  return String(html || '')
    .replace(/<(script|style|iframe|object)\b[^>]*>[\s\S]*?<\/\1\s*>/giu, '')
    .replace(/<br\b[^>]*>|<\/(?:p|div)>/giu, '\n')
    // Weibo expressions can separate two complete titles in the same bracket.
    .replace(/(【\p{Script=Han}{4,})\s*<img\b[^>]*\balt=["']\[[^\]]+\]["'][^>]*>\s*(?=\p{Script=Han}{4,}\s*】)/giu, '$1 / ')
    .replace(/<[^>]*>/gu, '')
    .replace(/&(nbsp|amp|quot|#39);/giu, (_, entity) => ({ nbsp:' ', amp:'&', quot:'"', '#39':"'" })[entity.toLowerCase()]);
}

function titleClues(title, { enclosed = false } = {}) {
  const text = normalized(title).replace(/^(?:\[[^\[\]\n]+\]\s*)+/u, brackets =>
    brackets.replace(/\[([^\[\]\n]+)\]/gu, (bracket, name) =>
      workKey(bracket) ? `《${name.trim()}》` : '').trimStart());
  const years = [...text.matchAll(yearPattern)].filter(year =>
    !enclosed || (text.slice(0, year.index).trimEnd().endsWith('(') && /^\s*\)/u.test(text.slice(year.index + 4))));
  const foundYear = years[0]?.index === 0 && (years[1] || /^\d{4}$/u.test(text)) ? years[1] : years[0];
  const year = foundYear?.[0];
  const seasonText = text.match(/第\s*([一二三四五六七八九十两兩\d]+)\s*季/u)?.[1]
    || text.match(/\bseason\s*(\d+)/i)?.[1];
  const season = seasonNumber(seasonText);
  const end = Math.min(foundYear?.index ?? text.length, text.match(episodePattern)?.index ?? text.length);
  const cleaned = text.slice(0, end).replace(/\(\s*$/u, '')
    .replace(/第\s*[一二三四五六七八九十两兩\d]+\s*季|\bseason\s*\d+/giu, ' ')
    .split(/(?:\[|(?:导演|主演|编剧|简介)\s*[:：])/iu)[0].trim()
    .replace(/^(\d+(?:\s+\d+)+)\s{2,}\1$/u, '$1');
  const parenthesized = cleaned.match(/\(([^()]+)\)$/u);
  const foreign = parenthesized && originalScript.test(parenthesized[1]) ? parenthesized :
    cleaned.match(/(?:^|\s)([\p{Script=Arabic}][\p{Script=Arabic}\p{M}\p{Zs}،؟.!-]*)$/u)
    || cleaned.match(/\s+(\S*[\p{Script=Hiragana}\p{Script=Katakana}].*)$/u)
    || cleaned.match(/[\p{Script=Thai}][\p{Script=Thai}\p{Script=Latin}\p{M}\d ,:;&'’!?.–—-]*$/u)
    || cleaned.match(/[\p{Script=Latin}][\p{Script=Latin}\p{M}\d ,:;&'’‘!?.–—-]+$/u);
  const prefix = foreign && cleaned.slice(0, foreign.index).trim();
  const subtitle = prefix && han.test(prefix) ? (foreign[1] || foreign[0]).trim()
    .replace(/^[A-Za-z]+$/u, name => name
      .replace(/(?<=[a-z])TheSeries$/u, '')
      .replace(/(?<=[a-z])(?=[A-Z][a-z])/gu, ' ')
      .replace(/ (On|Of|In|And|The) (?=\S)/gu, (_, word) => ` ${word.toLowerCase()} `)) : '';
  const titleName = unwrapped(subtitle ? prefix : cleaned).replace(/(?<=\p{Script=Han}),(?=\p{Script=Han})/gu, '，');
  return { title:titleName && workKey(titleName) ? titleName : '', subtitle, year, season };
}

const parsedDetails = new WeakMap();

export function localDetails(post, body) {
  if (body !== undefined) return parseDetails(post, body);
  if (!parsedDetails.has(post)) parsedDetails.set(post, parseDetails(post, weiboBodyText(post.textHtml)));
  return parsedDetails.get(post);
}

function parseDetails(post, body) {
  const title = normalized(post.title);
  const lines = normalized(body).split('\n').map(line => line.trim()).filter(Boolean);
  const firstLine = lines[0] || '';
  const bookTitlePattern = /《([^《》]+)》\s*(.*)$/u;
  const headingLine = lines.slice(0, 3).map(line => line
    .replace(/^(?:\s*(?:[^《【#]{1,35}?超话|#[^#]+#))+/u, '')
    .trim()).find(Boolean) || title;
  const firstBookTitle = headingLine.match(bookTitlePattern);
  const announcedBookTitle = headingLine.match(/(?:新作|处女作|执导的?)\s*《([^《》]+)》\s*(.*)$/u);
  const bookTitle = firstBookTitle?.index === 0 ? firstBookTitle : announcedBookTitle || firstBookTitle;
  const headline = firstLine.match(/^《([^》]+)》\s*(第\s*[一二三四五六七八九十两兩\d]+\s*季)?\s*(?=[在于获将])/u);
  const bracketHeading = firstLine.match(/^【([^】]+)】\s*(.*)$/u);
  const bracketYear = bracketHeading?.[2].match(/^(?:\[[^\[\]\n]+\]\s*)*?\[((?:19|20)\d{2})\]/u)?.[1];
  const bracketSuffix = bracketHeading?.[2]
    .replace(/^(?:(?:\[(?:4k|8k|\d{3,4}p)[^\]]*\]|[248]k|\d{3,4}p|无损|中英字幕|中英字|中文字幕|中字)\s*)+/iu, '')
    .replace(/^\(\s*/u, '');
  const bracketTitle = bracketHeading && (bracketYear || episodePattern.test(bracketHeading[1]) || bracketSuffix.match(episodePattern)?.index === 0)
    ? bracketHeading[1].split(/\s+\/\s+/u).at(-1).replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu, '').trim() : '';
  const readableHeading = firstLine && firstLine.length <= 90 && !firstLine.startsWith('#')
    && !/超话$|^「自译/u.test(firstLine) && title.startsWith(firstLine) && firstLine !== title;
  const titleClue = titleClues(title);
  const heading = headline ? titleClues([headline[1], headline[2]].filter(Boolean).join(' '))
    : bookTitle ? titleClues(bookTitle[1], { enclosed:true })
    : bracketTitle ? titleClues(bracketTitle)
    : readableHeading && (!editionPattern.test(lines[1] || '') || editionPattern.test(firstLine)) ? titleClues(firstLine) : null;
  const clues = heading?.title ? heading : titleClue;
  const shortUpdate = bookTitle?.[2].match(/^\(?\s*(?:已\s*)?更\s*(?:新\s*)?(?:至|到)\s*(\d{1,3})(?=\s*(?:\)|$))/u)?.[1];
  const episodeLabel = shortUpdate ? `更新至${shortUpdate}集` : bookTitle?.[2].match(episodePattern)?.[0]
    || (bracketTitle && firstLine.match(episodePattern)?.[0]) || title.match(episodePattern)?.[0];
  const episodes = post.workEpisode || episodeLabel?.replace(/^(\d+)\s*集\s*全$/u, '全$1集').replace(/^(?:已\s*更(?:\s*新)?|更\s*新|更)\s*(?:至|到)?\s*(?:第\s*)?/u, '更新至');
  const sourceEpisode = episodes || title.match(/(?:^|\s)(全集)(?=$|\s)/u)?.[1]
    || lines.slice(0, 4).map(line => line.match(episodePattern) || line.match(/^全集(?=$|\s)/u))
      .find(match => match?.index === 0)?.[0] || '';
  const topic = firstLine.match(/^#([^#\n]+)#([^\n]*)/u);
  const topicName = topic?.[1].trim();
  const topicTitle = topicName && !genericTopic.test(topicName) ? topicName : '';
  const topicClue = topicTitle ? titleClues(topicTitle) : null;
  const topicOriginal = topic?.[2].match(/^\s*\(([^)]+)\)/u)?.[1]?.trim();
  const aliasLine = lines.find(line => /^[◆◇•\s]*(?:又名|别名)\s*[:：]/u.test(line));
  const aliases = aliasLine?.replace(/^[◆◇•\s]*(?:又名|别名)\s*[:：]\s*/u, '').split(/\s*[/、]\s*/u) || [];
  const preferredAlias = aliases.find(alias => han.test(alias) && firstLine.includes(`#${alias}#`))
    || (!clues.title ? aliases.find(alias => han.test(alias)) : '');
  const aliasOriginal = preferredAlias && aliases.find(alias => !han.test(alias) && originalScript.test(alias));
  const primary = post.workTitle || (bookTitle && clues.title) || (episodePattern.test(topicTitle) ? topicClue?.title : topicTitle) || preferredAlias || clues.title || title;
  const lookupTitle = post.workTitle || (bookTitle && clues.title) || topicClue?.title || preferredAlias || clues.title || title;
  const bookYear = bookTitle?.[2].match(/^\(?\s*((?:19|20)\d{2})(?=\b)/u)?.[1];
  const year = post.workYear || clues.year || bracketYear || bookYear || (!headline && !bracketTitle && !bookTitle ? titleClue.year : undefined);
  const bookSeason = seasonNumber(bookTitle?.[2].match(/^第\s*([一二三四五六七八九十两兩\d]+)\s*季/u)?.[1]);
  const season = post.workSeason || topicClue?.season || clues.season || bookSeason || (!headline && !bracketTitle && !bookTitle ? titleClue.season : undefined);
  const episodeInfo = [season ? `第 ${season} 季` : '', episodes].filter(Boolean).join(' · ');
  const releaseHeader = lines.slice(0, 3).join(' ');
  const series = Boolean(episodeInfo) || /电视剧|剧集|连载|[韩日泰美英港台]剧|(?:科幻|魔幻|奇幻|医疗|悬疑|犯罪|古装|爱情)剧|全\s*\d+\s*[集话話]|第\s*[一二三四五六七八九十两\d]+\s*[季集话話]|\b(?:season\s*\d+|s\d+e\d+)\b/iu.test(`${title} ${releaseHeader}`);
  const bracketOriginal = bracketTitle && lines[1]?.match(/^([A-Z][A-Za-z'’.-]*(?: [A-Z][A-Za-z'’.-]*)+)\s*(?=\p{Script=Han}|$)/u)?.[1];
  const original = topicOriginal && /\p{L}/u.test(topicOriginal) ? topicOriginal : clues.subtitle || aliasOriginal || bracketOriginal || (!bracketTitle && titleClue.subtitle) || '';
  return {
    title: primary,
    lookupTitle,
    topicTitle,
    releaseHeader: releaseHeader || title,
    cardInfo: series ? episodeInfo : year || '',
    subtitle: original && workKey(original) !== workKey(primary) ? original : '',
    search: [lookupTitle, season ? `第${season}季` : '', year].filter(Boolean).join(' '),
    info: [year, season ? `第 ${season} 季` : '', episodes].filter(Boolean).join(' · '),
    episodeInfo,
    sourceEpisode,
    series,
    year,
    season
  };
}

