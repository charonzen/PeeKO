import { localDetails } from './work-display.js';
import { editionPattern, workKey } from './work-title.js';

const day = 86400000;
const yearlessWindow = 45 * day;
const cleanText = text => String(text || '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu, '').trim();
const titleKey = title => workKey(title).replace(/[^\p{L}\p{N}]/gu, '');
const editionKey = title => (title.match(editionPattern)?.[0] || '')
  .replace(/[別編總劇場電製導輯]/gu, char => ({ 別:'别', 編:'篇', 總:'总', 劇:'剧', 場:'场', 電:'电', 製:'制', 導:'导', 輯:'辑' })[char]);

function identify(post) {
  const title = cleanText(post.title);
  const details = localDetails(post);
  const numeric = title.match(/^\d{1,3}$/u)?.[0];
  const numberedTopic = numeric && details.topicTitle ? details.topicTitle.replace(/^(?:泰|韩|日|美|英|台|港|中)剧\s*/u, '') : '';
  return { post, title:numberedTopic || details.lookupTitle, aliases:[details.subtitle], year:details.year, season:details.season,
    episode:numberedTopic ? numeric : '', series:Boolean(numberedTopic || details.series),
    edition:editionKey(title), date:Date.parse(post.date), links:post.downloadLinks || [] };
}

function compatible(group, record, relatedLink) {
  if (group.edition !== record.edition || (group.year && record.year && group.year !== record.year)
    || (group.season && record.season && group.season !== record.season)) return false;

  const sameYear = group.year && group.year === record.year;
  const sameSeason = group.season && group.season === record.season;
  if (!sameYear && !relatedLink && Boolean(group.season) !== Boolean(record.season)) {
    const near = group.records.some(candidate => Math.abs(candidate.date - record.date) <= 7 * day);
    const bilingual = record.aliases.some(alias => alias && group.aliasKeys.has(titleKey(alias)));
    const season = group.season || record.season;
    if (!(group.season ? record.series : group.series)
      && !(near && group.primaryKeys.has(record.key) && (season === 1 || bilingual))) return false;
  }
  if (!sameYear && !sameSeason && !relatedLink && !group.primaryKeys.has(record.key)) return false;
  return Boolean(group.year) === Boolean(record.year) || Boolean(sameSeason || relatedLink)
    || group.records.some(candidate => Math.abs(candidate.date - record.date) <= yearlessWindow);
}

export function groupWorkSources(posts) {
  const seen = new Set();
  const records = posts.filter(post => !seen.has(post.id) && seen.add(post.id)).map(identify);
  const numberedTitles = new Set(records.filter(record => record.episode).map(record => titleKey(record.title)));
  for (const record of records) {
    const numbered = record.title.match(/^(.+?)\s+(\d{1,3})$/u);
    if (numbered && numberedTitles.has(titleKey(numbered[1]))) {
      [, record.title, record.episode] = numbered;
      record.series = true;
    }
    record.key = titleKey(record.title);
    record.keys = /^\d{1,3}$/u.test(record.title) ? [] : [...new Set([record.key, ...record.aliases.map(titleKey)].filter(Boolean))];
  }

  // Index explicit seasons before undated or incomplete titles can join a group.
  const evidence = record => Number(Boolean(record.year)) + 2 * Number(Boolean(record.season));
  records.sort((a, b) => evidence(b) - evidence(a) || b.date - a.date);
  const groups = [];
  const index = new Map();
  for (const record of records) {
    const candidates = new Set(record.keys.flatMap(key => [...(index.get(key) || [])]));
    const matches = [];
    const sharedLinks = [];
    for (const candidate of candidates) {
      const relatedLink = record.links.some(link => candidate.links.has(link));
      if (!compatible(candidate, record, relatedLink)) continue;
      matches.push(candidate);
      if (relatedLink) sharedLinks.push(candidate);
    }
    const equallySpecific = matches.filter(candidate => candidate.year === record.year && candidate.season === record.season);
    let group = sharedLinks.length === 1 ? sharedLinks[0] : matches.length === 1 ? matches[0]
      : equallySpecific.length === 1 ? equallySpecific[0] : null;
    if (!group) {
      group = { records:[], year:record.year, season:record.season, edition:record.edition, series:record.series,
        links:new Set(), primaryKeys:new Set(), aliasKeys:new Set() };
      groups.push(group);
    }
    group.records.push(record);
    group.year ||= record.year;
    group.season ||= record.season;
    group.series ||= record.series;
    group.primaryKeys.add(record.key);
    for (const alias of record.aliases) if (alias) group.aliasKeys.add(titleKey(alias));
    for (const link of record.links) group.links.add(link);
    for (const key of record.keys) {
      if (!index.has(key)) index.set(key, new Set());
      index.get(key).add(group);
    }
  }
  return groups;
}
