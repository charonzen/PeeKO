import { favoriteButton } from './favorite-button.js';
import { localDetails } from '../services/work-display.js';
import { downloadSource, isFavorite } from "../services/works.js";
import { sourceControl, sourceEntries } from './source-menu.js';
import { escapeHtml } from "./html.js";
import { workNotice } from '../services/work-updates.js';
import { workUpdateBadge } from './work-update-badge.js';

const coverLabels = [
  ['夸克网盘', '夸克'],
  ['迅雷云盘', '迅雷'],
  ['百度网盘', '度盘'],
  ['下载链接', '链接']
];

export function postCard(post, state) {
  const { title, cardInfo: info } = localDetails(post);
  const saved = isFavorite(post, state.favorites);
  const notice = workNotice(post, state.workUpdates);
  const sources = sourceEntries(post);
  const renderKey = escapeHtml(JSON.stringify([post.id, title, info, post.poster, post.tone, post.downloadLinks, saved, notice, sources]));
  const providers = new Set((post.downloadLinks || []).map(url => downloadSource([url])));
  const downloadTags = coverLabels.filter(([provider]) => providers.has(provider))
    .map(([, label]) => `<span class="download-tag">${escapeHtml(label)}</span>`)
    .join("");
  return `<article class="poster-card" data-post-id="${escapeHtml(post.id)}" data-render-key="${renderKey}" style="--poster-tone:${post.tone || "#222"}" tabindex="0"><div class="poster-media"><img class="poster-image" decoding="async" data-poster-url="${escapeHtml(post.poster)}" alt="${escapeHtml(title)} 海报" /><div class="poster-scrim"></div><div class="card-actions">${favoriteButton(post.id, saved, "card-icon")}${sourceControl(sources, "card-icon open-post")}</div><div class="poster-copy">${workUpdateBadge(notice)}<h2>${escapeHtml(title)}</h2>${info ? `<p class="poster-meta">${escapeHtml(info)}</p>` : ""}${downloadTags ? `<div class="download-tags">${downloadTags}<span class="download-overflow" data-tag-hidden role="img" aria-label="还有更多网盘">…</span></div>` : ""}</div></div></article>`;
}

