import { favoriteButton, syncFavoriteButton } from './favorite-button.js';
import { sourceControl, sourceEntries } from './source-menu.js';
import { icon } from './icons.js';
import { resourceTimeline } from './resource-timeline.js';
import { createPanelDialog } from '../ui/panel-dialog.js';
import { escapeHtml } from './html.js';
import { localDetails } from '../services/work-display.js';
import { setDoubanLoading, showDoubanStatus, updateDoubanDetail } from './douban-detail.js';

export function createPostDetail({ root, isSaved = () => false, hydrate = () => {}, beforeOpen = () => {}, closeSources = () => false, fetchDoubanDetail, canSearchDouban = () => true,
  panel = createPanelDialog({ root }) }) {
  let activePost;
  function syncFavorite() {
    const button = panel.element?.querySelector('.post-detail-favorite');
    if (!button || !activePost) return;
    syncFavoriteButton(button, isSaved(activePost));
  }
  return {
    open(post, returnFocus, { hasUpdate = false } = {}) {
      if (panel.element) return;
      beforeOpen();
      activePost = post;
      const local = localDetails(post);
      const douban = `https://www.douban.com/search?cat=1002&q=${encodeURIComponent(local.search)}`;
      const poster = post.poster ? `<img class="poster-image post-detail-poster" data-poster-url="${escapeHtml(post.poster)}" alt="" decoding="async" />` : '';
      panel.open(`<div class="panel-overlay"><div class="ui-mask-layer" aria-hidden="true"></div>
        <div class="ui-centered-dialog ui-panel-dialog" role="dialog" aria-modal="false" aria-labelledby="postDetailTitle">
          <div class="ui-panel-card ui-dialog-content resource-picker post-detail" tabindex="-1">
            <div class="post-detail-actions">
              ${favoriteButton(post.id, isSaved(post), "icon-button toolbar-circle post-detail-favorite")}
              ${sourceControl(sourceEntries(post), "icon-button toolbar-circle post-detail-sources")}
              <button class="icon-button toolbar-circle post-detail-douban" type="button" data-download-url="${escapeHtml(douban)}" aria-label="去豆瓣搜索" data-tooltip="去豆瓣搜索">${icon('douban')}</button>
            </div>
            <header class="post-detail-hero">
                ${poster}
                <div class="post-detail-heading">
                  <h2 id="postDetailTitle">${escapeHtml(local.title)}</h2>
                  ${local.subtitle ? `<p class="post-detail-subtitle">${escapeHtml(local.subtitle)}</p>` : ''}
                  ${local.info ? `<p>${escapeHtml(local.info)}</p>` : ''}
                  <p class="post-detail-rating" hidden><span class="post-detail-rating-stars" aria-hidden="true">★★★★★</span><strong class="post-detail-rating-score"></strong><span class="post-detail-rating-votes"></span></p>
                </div>
            </header>
            <div class="post-detail-scroll ui-scroll-edge-fades">
              <div class="post-detail-body-slot" hidden><p class="post-detail-ai-label">AI 简介</p><p class="post-detail-ai-status" role="status"></p><p class="post-detail-body" hidden></p><button class="post-detail-synopsis-source" type="button" hidden></button></div>
              ${resourceTimeline(post, { hasUpdate })}
            </div>
          </div>
        </div></div>`, { focus:'.post-detail', returnFocus, onDismiss:() => { if (!closeSources()) panel.close(); } });
      const overlay = panel.element;
      if (!overlay) return;
      syncFavorite();
      hydrate(overlay);
      if (fetchDoubanDetail) {
        const work = { title:local.lookupTitle, originalTitle:local.subtitle,
          year:Number(local.year) || null, season:local.season || null };
        const searchEnabled = canSearchDouban();
        const isCurrent = () => panel.element === overlay && overlay.isConnected && !overlay.classList.contains('is-content-closing');
        const status = message => {
          if (isCurrent() && searchEnabled) showDoubanStatus(overlay, message);
        };
        const show = result => {
          if (!isCurrent()) return;
          if (result?.details) updateDoubanDetail(overlay, result.details, !result.cached);
          if (!result?.details?.synopsis) status('暂未获取到简介');
        };
        const result = fetchDoubanDetail(work);
        if (result?.cached) show(result);
        else {
          const loading = searchEnabled ? setTimeout(() => {
            if (isCurrent()) setDoubanLoading(overlay);
          }, 160) : undefined;
          void Promise.resolve(result).then(show, () => status('简介获取失败，重新打开详情可重试')).finally(() => clearTimeout(loading));
        }
      }
      return true;
    },
    sync() { panel.sync(); syncFavorite(); },
    close() { activePost = null; panel.destroy({ focus:false }); }
  };
}
