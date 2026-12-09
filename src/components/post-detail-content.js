import { t } from '../services/language.js';
import { favoriteButton } from './favorite-button.js';
import { sourceControl, sourceEntries } from './source-menu.js';
import { iconButton } from './icon-button.js';
import { resourceTimeline } from './resource-timeline.js';
import { escapeHtml } from './html.js';

export function postDetailContent(post, local, { saved, hasUpdate, metadata }) {
  const douban = `https://www.douban.com/search?cat=1002&q=${encodeURIComponent(local.search)}`;
  const imdbQuery = [local.subtitle || local.lookupTitle, local.season ? '' : local.year].filter(Boolean).join(' ');
  const imdbSearch = `https://www.imdb.com/find/?q=${encodeURIComponent(imdbQuery)}&s=tt`;
  const poster = post.poster ? `<img class="poster-image post-detail-poster" data-poster-url="${escapeHtml(post.poster)}" alt="" decoding="async" />` : '';
  return `<div class="ui-panel-card ui-dialog-content post-detail" tabindex="-1">
        <div class="post-detail-actions">
          ${favoriteButton(post.id, saved, "icon-button toolbar-circle post-detail-favorite")}
          ${sourceControl(sourceEntries(post), "icon-button toolbar-circle post-detail-sources")}
          ${iconButton({ label:t('更多'), glyph:'more', className:'icon-button toolbar-circle post-detail-more',
            attributes:{ 'aria-expanded':'false', 'data-source-entries':JSON.stringify([[douban, '豆瓣', '', 'douban'], [imdbSearch, 'IMDb', '', 'imdb']]), 'data-link-menu-label':t('影视资料') } })}
        </div>
        <header class="post-detail-hero">
            ${poster}
            <div class="post-detail-heading">
              <h2 id="postDetailTitle">${escapeHtml(local.title)}</h2>
              ${local.subtitle ? `<p class="post-detail-subtitle">${escapeHtml(local.subtitle)}</p>` : ''}
              ${local.info ? `<p>${escapeHtml(local.info)}</p>` : ''}
              <div class="post-detail-ratings">
                <span class="post-detail-rating-loading" data-rating-loading="douban" role="status" aria-label="${t('正在获取豆瓣评分')}" hidden>${t('豆瓣评分')}</span>
                <span class="post-detail-rating" hidden><span class="post-detail-rating-stars" aria-hidden="true">★★★★★</span><strong class="post-detail-rating-score"></strong><span class="post-detail-rating-votes"></span></span>
                <span class="post-detail-rating-loading" data-rating-loading="imdb" role="status" aria-label="${t('正在获取 IMDb 评分')}" hidden>${t('IMDb 评分')}</span>
                <span class="post-detail-imdb" hidden></span>
                <span class="post-detail-imdb-empty" hidden>${t('IMDb 暂无评分')}</span>
              </div>
            </div>
        </header>
        <div class="post-detail-scroll ui-scroll-edge-fades">
          <div class="post-detail-body-slot" hidden><p class="post-detail-ai-label">${t('AI 简介')}</p><p class="post-detail-ai-status" role="status"></p><p class="post-detail-body" hidden></p><button class="post-detail-synopsis-source" type="button" hidden></button></div>
          <div class="post-detail-metadata"${metadata ? '' : ' hidden'}>${metadata}</div>
          ${resourceTimeline(post, { hasUpdate })}
        </div>
      </div>`;
}
