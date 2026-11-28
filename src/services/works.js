import { groupWorkSources } from './work-identity.js';
export { workKey } from './work-title.js';

export function isFavorite(post, favorites) {
  return (post.memberIds || [post.id]).some(id => favorites.has(id));
}

export function downloadSource(links) {
  const names = new Set();
  for (const link of links) {
    try {
      const host = new URL(link).hostname;
      if (host === 'pan.quark.cn') names.add('夸克网盘');
      if (host === 'pan.xunlei.com') names.add('迅雷云盘');
      if (host === 'pan.baidu.com') names.add('百度网盘');
    } catch { /* Unknown links use the default label. */ }
  }
  return [...names].join('、') || '下载链接';
}

// Group display records only. Stored posts and their provenance remain independent.
export function mergeWorks(posts) {
  return groupWorkSources(posts).map(({ records, year, season }) => {
    const members = records.map(record => record.post);
    members.sort((a, b) => new Date(b.date) - new Date(a.date) || String(a.id).localeCompare(String(b.id)));
    const latest = members[0];
    const numberedSources = new Map(records.filter(record => record.episode).map(record => [record.post.id, record]));
    const numbered = numberedSources.get(latest.id);
    // Prefer a complete-series label, then the latest update. Posters follow that record.
    const display = members.find(post => /全\s*\d+\s*[集话話期]|完[结結]|全集/u.test(post.title))
      || members.find(post => /第\s*[一二三四五六七八九十两\d]+\s*季|\bseason\s*\d+/iu.test(post.title))
      || latest;
    const downloadLinks = [...new Set(members.flatMap(post => post.downloadLinks))];
    return { ...display, workYear:year, workSeason:season,
      ...(numbered ? { workTitle:numbered.title, workEpisode:`第${numbered.episode}集` } : {}),
      source:downloadSource(downloadLinks), id: [...members].map(post => post.id).sort()[0], date: latest.date,
      memberIds: members.map(post => post.id), sources: members.map(post => {
        const record = numberedSources.get(post.id);
        return record ? { ...post, workEpisode:`第${record.episode}集` } : post;
      }),
      author: [...new Set(members.map(post => post.author))].join('、'),
      downloadLinks };
  }).sort((a, b) => new Date(b.date) - new Date(a.date));
}
