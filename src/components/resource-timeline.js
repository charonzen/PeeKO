import { downloadSource } from '../services/works.js';
import { localDetails } from '../services/work-display.js';
import { escapeHtml } from './html.js';

const providerOrder = ['夸克网盘', '迅雷云盘', '百度网盘', '下载链接'];
const formatDate = new Intl.DateTimeFormat('zh-CN', {
  year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});

export function resourceTimeline(post, { hasUpdate = false } = {}) {
  const entries = (post.sources?.length ? post.sources : [post]).map(source => ({
    author: source.author,
    episode: localDetails(source).sourceEpisode,
    time: source.date ? Date.parse(source.date) : NaN,
    links: [...new Set(source.downloadLinks || [])].filter(url => /^https?:\/\//i.test(url))
      .map(url => ({ url, label:downloadSource([url]) }))
      .sort((a, b) => providerOrder.indexOf(a.label) - providerOrder.indexOf(b.label))
  })).filter(entry => entry.links.length)
    .sort((a, b) => (Number.isFinite(b.time) ? b.time : -Infinity) - (Number.isFinite(a.time) ? a.time : -Infinity));
  if (!entries.length) return '';
  return `<ol class="resource-timeline" aria-label="资源发布时间线">${entries.map((entry, index) => {
    const date = new Date(entry.time);
    const time = Number.isFinite(entry.time)
      ? `<time datetime="${date.toISOString()}">${escapeHtml(formatDate.format(date))}</time>`
      : '<span>发布时间未知</span>';
    const links = entry.links.map(({ url, label }) =>
      `<button class="resource-tag" type="button" data-download-url="${escapeHtml(url)}" aria-label="打开${escapeHtml(label)}">${escapeHtml(label)}</button>`).join('');
    const updated = hasUpdate && index === 0;
    return `<li class="resource-timeline-entry">
      <span class="resource-timeline-dot${updated ? ' has-update' : ''}" ${updated ? 'role="img" aria-label="有更新"' : 'aria-hidden="true"'}></span>
      <div class="resource-timeline-info">${time}${entry.author ? `<strong>${escapeHtml(entry.author)}</strong>` : ''}${entry.episode ? `<span>${escapeHtml(entry.episode)}</span>` : ''}</div>
      <div class="post-detail-links">${links}</div>
    </li>`;
  }).join('')}</ol>`;
}
