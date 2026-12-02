import { editionPattern, seasonNumber, workKey } from './work-title.js';

const yearPattern = /\b(?:19|20)\d{2}(?=\b|(?:[248]k|(?:480|720|1080|2160)p)\b)/giu;
const episodePattern = /(?:第\s*\d+(?:\s*[-—~至到]\s*\d+)?\s*集|(?:更新|更)\s*至\s*\d+\s*集|全\s*\d+\s*集)/u;
const han = /\p{Script=Han}/u;
const originalScript = /[\p{Script=Latin}\p{Script=Arabic}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const genericTopic = /^(?:我在微博聊电影|电影推荐|新片推荐|电视剧推荐|超话)$/u;
const normalized = text => String(text || '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu, '').trim();
const unwrapped = name => name.replace(/^[《(「【]+|[》)」】]+$/gu, '').trim();

export function weiboBodyText(html) {
  return String(html || '')
    .replace(/<(script|style|iframe|object)\b[^>]*>[\s\S]*?<\/\1\s*>/giu, '')
    .replace(/<br\b[^>]*>|<\/(?:p|div)>/giu, '\n')
    .replace(/<[^>]*>/gu, '')
    .replace(/&(nbsp|amp|quot|#39);/giu, (_, entity) => ({ nbsp:' ', amp:'&', quot:'"', '#39':"'" })[entity.toLowerCase()]);
}

function titleClues(title) {
  const text = normalized(title);
  const years = [...text.matchAll(yearPattern)];
  const foundYear = years[0]?.index === 0 && (years[1] || /^\d{4}$/u.test(text)) ? years[1] : years[0];
  const year = foundYear?.[0];
  const seasonText = text.match(/第\s*([一二三四五六七八九十两兩\d]+)\s*季/u)?.[1]
    || text.match(/\bseason\s*(\d+)/i)?.[1];
  const season = seasonNumber(seasonText);
  const cleaned = (foundYear ? text.slice(0, foundYear.index).replace(/\(\s*$/u, '') : text)
    .replace(/第\s*[一二三四五六七八九十两兩\d]+\s*季|\bseason\s*\d+/giu, ' ')
    .split(/(?:\[|第\s*\d+\s*[-—~至]?\s*\d*\s*集|全\s*\d+\s*集|(?:导演|主演|编剧|简介)\s*[:：])/iu)[0].trim()
    .replace(/^(\d+(?:\s+\d+)+)\s{2,}\1$/u, '$1');
  const parenthesized = cleaned.match(/\(([^()]+)\)$/u);
  const foreign = parenthesized && originalScript.test(parenthesized[1]) ? parenthesized :
    cleaned.match(/(?:^|\s)([\p{Script=Arabic}][\p{Script=Arabic}\p{M}\p{Zs}،؟.!-]*)$/u)
    || cleaned.match(/\s+(\S*[\p{Script=Hiragana}\p{Script=Katakana}].*)$/u)
    || cleaned.match(/[\p{Script=Latin}][\p{Script=Latin}\p{M}\d ,:;&'’‘!?.–—-]+$/u);
  const prefix = foreign && cleaned.slice(0, foreign.index).trim();
  const subtitle = prefix && han.test(prefix) ? (foreign[1] || foreign[0]).trim() : '';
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
  const headline = firstLine.match(/^《([^》]+)》\s*(第\s*[一二三四五六七八九十两兩\d]+\s*季)?\s*(?=[在于获将])/u);
  const labeledTitle = firstLine.match(/^[^《》]{1,9}[剧片]《([^》]+)》$/u);
  const readableHeading = firstLine && firstLine.length <= 90 && !firstLine.startsWith('#')
    && !/超话$|^「自译/u.test(firstLine) && title.startsWith(firstLine) && firstLine !== title;
  const titleClue = titleClues(title);
  const heading = headline ? titleClues([headline[1], headline[2]].filter(Boolean).join(' '))
    : labeledTitle ? titleClues(labeledTitle[1])
    : readableHeading && (!editionPattern.test(lines[1] || '') || editionPattern.test(firstLine)) ? titleClues(firstLine) : null;
  const clues = heading?.title ? heading : titleClue;
  const episodes = post.workEpisode || title.match(episodePattern)?.[0];
  const sourceEpisode = episodes || title.match(/(?:^|\s)(全集)(?=$|\s)/u)?.[1]
    || lines.slice(0, 4).map(line => line.match(episodePattern) || line.match(/^全集(?=$|\s)/u))
      .find(match => match?.index === 0)?.[0] || '';
  const topic = firstLine.match(/^#([^#\n]+)#([^\n]*)/u);
  const topicName = topic?.[1].trim();
  const topicTitle = topicName && !genericTopic.test(topicName) ? topicName : '';
  const topicClue = topicTitle ? titleClues(topicTitle) : null;
  const topicOriginal = topic?.[2].match(/^\s*\(([^)]+)\)/u)?.[1]?.trim();
  const primary = post.workTitle || topicTitle || clues.title || title;
  const lookupTitle = post.workTitle || topicClue?.title || clues.title || title;
  const year = post.workYear || clues.year || (!headline ? titleClue.year : undefined);
  const season = post.workSeason || topicClue?.season || clues.season || (!headline ? titleClue.season : undefined);
  const episodeInfo = [season ? `第 ${season} 季` : '', episodes].filter(Boolean).join(' · ');
  const releaseHeader = lines.slice(0, 3).join(' ');
  const series = Boolean(episodeInfo) || /电视剧|剧集|连载|全\s*\d+\s*[集话話]|第\s*[一二三四五六七八九十两\d]+\s*[季集话話]|\b(?:season\s*\d+|s\d+e\d+)\b/iu.test(`${title} ${releaseHeader}`);
  const original = topicOriginal && /\p{L}/u.test(topicOriginal) ? topicOriginal : clues.subtitle || titleClue.subtitle;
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

