import { localDetails } from './work-display.js';

const regions = {
  CN: ['中国大陆', /中国大陆|内地|大陆剧|国产[剧片]|国剧/u],
  HK: ['香港', /香港|港剧|港片/u],
  TW: ['台湾', /台湾|台剧|台片/u],
  KR: ['韩国', /韩国|南韩|韩剧|韩影|韩片|韩语|中韩双字/u],
  JP: ['日本', /日本|日剧|日影|日片|日语(?!字幕)/u],
  US: ['美国', /美国|美剧|美片/u],
  GB: ['英国', /英国|英剧|英片/u],
  FR: ['法国', /法国|法剧|法片/u],
  DE: ['德国', /德国|德剧|德片/u],
  TH: ['泰国', /泰国|泰剧|泰片|泰语(?!字幕)/u],
  IN: ['印度', /印度|印剧|印片/u],
  CA: ['加拿大', /加拿大/u],
  AU: ['澳大利亚', /澳大利亚|澳洲|澳剧/u]
};
const genres = ['悬疑', '犯罪', '剧情', '喜剧', '爱情', '动作', '冒险', '科幻', '奇幻', '惊悚', '恐怖', '历史', '战争', '动画', '纪录片', '家庭', '律政'];
const kindLabels = { movie:'电影', series:'剧集' };
const titleKey = value => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const year = value => Number.isInteger(value) && value >= 1900 && value <= 2100 ? value : null;

export function normalizeWorkSearch(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const title = typeof value.title === 'string' && titleKey(value.title) ? value.title.trim().slice(0, 160) : '';
  const kind = typeof value.kind === 'string' && Object.hasOwn(kindLabels, value.kind) ? value.kind : null;
  const startYear = year(value.startYear);
  const endYear = year(value.endYear);
  const regionCodes = Array.isArray(value.regions) ? [...new Set(value.regions.filter(code => typeof code === 'string' && Object.hasOwn(regions, code)))] : [];
  const genreNames = Array.isArray(value.genres) ? [...new Set(value.genres.filter(name => genres.includes(name)))] : [];
  if (startYear && endYear && startYear > endYear) return null;
  if (!title && !kind && !startYear && !endYear && !regionCodes.length && !genreNames.length) return null;
  return { title, kind, startYear, endYear, regions:regionCodes, genres:genreNames };
}

const metadata = new WeakMap();
function workMetadata(post) {
  if (!metadata.has(post)) {
    const details = localDetails(post);
    const header = [details, ...(post.sources || []).map(source => localDetails(source))]
      .map(source => source.releaseHeader).join('\n');
    const knownRegions = Object.keys(regions).filter(code => regions[code][1].test(header));
    const originalTitles = [details.subtitle, ...(post.sources || []).map(source => localDetails(source).subtitle)];
    if (!knownRegions.length && originalTitles.some(title => /\p{Script=Hangul}/u.test(title))) knownRegions.push('KR');
    const releaseYear = Number(details.year);
    const series = details.series || /[韩美英日港台泰澳国]剧/u.test(header);
    metadata.set(post, { header, knownRegions, releaseYear, kind:series ? 'series' : 'movie', titles:[details.title, details.lookupTitle, details.subtitle].map(titleKey) });
  }
  return metadata.get(post);
}

export function weiboWorkMetadata(post) {
  const { knownRegions, kind } = workMetadata(post);
  const metadataText = [post, ...(post.sources || [])].map(source => {
    const { title, lookupTitle, subtitle, releaseHeader } = localDetails(source);
    const names = [title, lookupTitle, subtitle].filter(Boolean).sort((a, b) => b.length - a.length);
    return names.reduce((text, name) => text.replaceAll(name, ''), `${source.title || ''} ${releaseHeader}`.normalize('NFKC'));
  }).join(' ');
  return {
    regions: knownRegions.map(code => regions[code][0]),
    kind: kind === 'series' ? 'series' : /电影|[美英日韩港台泰]片/u.test(metadataText) ? 'movie' : null,
    genres: genres.filter(genre => metadataText.includes(genre)),
  };
}

export function matchesWorkSearch(post, filters, regionMatches) {
  const { header, knownRegions, releaseYear, kind, titles } = workMetadata(post);
  const title = titleKey(filters.title);
  return (!title || titles.some(name => name.includes(title)))
    && (!filters.kind || kind === filters.kind)
    && (!filters.startYear || releaseYear >= filters.startYear)
    && (!filters.endYear || releaseYear <= filters.endYear)
    && (!filters.regions.length || filters.regions.some(code => knownRegions.includes(code)) || (!knownRegions.length && regionMatches?.has(post.id)))
    && filters.genres.every(genre => header.includes(genre));
}

export function needsWorkRegion(post, filters) {
  return !workMetadata(post).knownRegions.length && matchesWorkSearch(post, { ...filters, regions:[] });
}

export function workSearchDescription(filters) {
  const { title, kind, startYear, endYear } = filters;
  const years = startYear && endYear ? (startYear === endYear ? `${startYear} 年` : `${startYear}–${endYear} 年`)
    : startYear ? `${startYear} 年起` : endYear ? `${endYear} 年及以前` : '';
  return [title, years, filters.regions.map(code => regions[code][0]).join(' / '), kindLabels[kind], ...filters.genres].filter(Boolean).join(' · ');
}
