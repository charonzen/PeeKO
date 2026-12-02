import { favoriteButton, syncFavoriteButton } from './favorite-button.js';
import { sourceControl, sourceEntries } from './source-menu.js';
import { iconButton } from './icon-button.js';
import { panelMarkup } from './panel-markup.js';
import { setDetailLink } from './post-detail-links.js';
import { resourceTimeline } from './resource-timeline.js';
import { createPostDetailMotion } from '../ui/post-detail-motion.js';
import { createPanelDialog } from '../ui/panel-dialog.js';
import { escapeHtml } from './html.js';
import { localDetails } from '../services/work-display.js';
import { setDoubanLoading, showDoubanStatus, updateDoubanDetail, updateDoubanRating } from './douban-detail.js';

export function createPostDetail({ root, isSaved = () => false, hydrate = () => {}, resolvePosterTint, beforeOpen = () => {}, closeSources = () => false, fetchDoubanDetail, fetchImdbRating, canSearchDouban = () => true,
  panel = createPanelDialog({ root }) }) {
  let activePost, entry;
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
      let dismissing = false;
      const local = localDetails(post);
      const douban = `https://www.douban.com/search?cat=1002&q=${encodeURIComponent(local.search)}`;
      const imdbQuery = [local.subtitle || local.lookupTitle, local.season ? '' : local.year].filter(Boolean).join(' ');
      const imdbSearch = `https://www.imdb.com/find/?q=${encodeURIComponent(imdbQuery)}&s=tt`;
      const poster = post.poster ? `<img class="poster-image post-detail-poster" data-poster-url="${escapeHtml(post.poster)}" alt="" decoding="async" />` : '';
      const content = `          <div class="ui-panel-card ui-dialog-content resource-picker post-detail" tabindex="-1">
            <div class="post-detail-actions">
              ${favoriteButton(post.id, isSaved(post), "icon-button toolbar-circle post-detail-favorite")}
              ${sourceControl(sourceEntries(post), "icon-button toolbar-circle post-detail-sources")}
              ${iconButton({ label:'更多', glyph:'more', className:'icon-button toolbar-circle post-detail-more',
                attributes:{ 'aria-expanded':'false', 'data-source-entries':JSON.stringify([[douban, '豆瓣', '', 'douban'], [imdbSearch, 'IMDb', '', 'imdb']]), 'data-link-menu-label':'影视资料' } })}
            </div>
            <header class="post-detail-hero">
                ${poster}
                <div class="post-detail-heading">
                  <h2 id="postDetailTitle">${escapeHtml(local.title)}</h2>
                  ${local.subtitle ? `<p class="post-detail-subtitle">${escapeHtml(local.subtitle)}</p>` : ''}
                  ${local.info ? `<p>${escapeHtml(local.info)}</p>` : ''}
                  <div class="post-detail-ratings">
                    <span class="post-detail-rating-loading" data-rating-loading="douban" role="status" aria-label="正在获取豆瓣评分" hidden>豆瓣评分</span>
                    <span class="post-detail-rating" hidden><span class="post-detail-rating-stars" aria-hidden="true">★★★★★</span><strong class="post-detail-rating-score"></strong><span class="post-detail-rating-votes"></span></span>
                    <span class="post-detail-rating-loading" data-rating-loading="imdb" role="status" aria-label="正在获取 IMDb 评分" hidden>IMDb 评分</span>
                    <span class="post-detail-imdb" hidden></span>
                    <span class="post-detail-imdb-empty" hidden>IMDb 暂无评分</span>
                  </div>
                </div>
            </header>
            <div class="post-detail-scroll ui-scroll-edge-fades">
              <div class="post-detail-body-slot" hidden><p class="post-detail-ai-label">AI 简介</p><p class="post-detail-ai-status" role="status"></p><p class="post-detail-body" hidden></p><button class="post-detail-synopsis-source" type="button" hidden></button></div>
              ${resourceTimeline(post, { hasUpdate })}
            </div>
          </div>`;
      panel.open(panelMarkup({ labelledBy:'postDetailTitle', content }), { focus:'.post-detail', returnFocus:() => entry?.target() || returnFocus, onDismiss:() => {
          if (dismissing || closeSources()) return;
          dismissing = true;
          const motion = entry;
          void panel.close({ exit:motion?.exit }).then(() => {
            if (entry === motion) motion?.rebound();
          });
        } });
      const overlay = panel.element;
      if (!overlay) return;
      syncFavorite();
      hydrate(overlay);
      const searchEnabled = Boolean(fetchDoubanDetail && canSearchDouban());
      const isCurrent = () => !dismissing && panel.element === overlay && overlay.isConnected && !overlay.classList.contains('is-content-closing');
      const image = overlay.querySelector('.post-detail-poster');
      if (image && resolvePosterTint) {
        const tint = async () => {
          const color = await resolvePosterTint(post.poster);
          if (isCurrent() && color && /^#[0-9a-f]{6}$/i.test(color)) {
            overlay.style.setProperty('--detail-poster-tint', color);
          }
        };
        if (image.complete && image.naturalWidth) void tint();
        else image.addEventListener('load', tint, { once:true });
      }
      const doubanLoading = overlay.querySelector('[data-rating-loading="douban"]');
      const show = result => {
        if (!isCurrent()) return;
        const expired = (result?.details?.url || result?.details?.synopsis) && result.ratingExpiresAt <= Date.now();
        doubanLoading.hidden = !expired || !searchEnabled;
        if (result?.details) updateDoubanDetail(overlay, result.details, !result.cached, { showRating:!expired });
        if (expired && searchEnabled) {
          void Promise.resolve(fetchDoubanDetail(work, { refresh:true })).then(
            refreshed => {
              if (!isCurrent()) return;
              doubanLoading.hidden = true;
              if (refreshed?.details?.url) setDetailLink(overlay, '豆瓣', refreshed.details.url);
              if (refreshed?.ratingExpiresAt > Date.now()) updateDoubanRating(overlay, refreshed.details.rating, true, refreshed.details.url ? '豆瓣 暂无评分' : '豆瓣 暂未匹配');
              else updateDoubanRating(overlay, null, true, '豆瓣 暂未获取评分');
            },
            () => {
              if (!isCurrent()) return;
              doubanLoading.hidden = true;
              updateDoubanRating(overlay, null, true, '豆瓣 暂未获取评分');
            },
          );
        }
        if (!result?.details?.synopsis && searchEnabled) showDoubanStatus(overlay, '暂未获取到简介', !result?.cached);
      };
      const work = {
        title:local.lookupTitle, originalTitle:local.subtitle,
        year:Number(local.year) || null, season:local.season || null,
      };
      const result = fetchDoubanDetail?.(work);
      if (result?.cached) show(result);
      else if (searchEnabled) {
        doubanLoading.hidden = false;
        setDoubanLoading(overlay);
      }

      // Measure after cached content or the loading row has taken its place.
      entry = createPostDetailMotion(overlay, returnFocus);
      if (fetchDoubanDetail && !result?.cached) {
        const ready = entry?.ready;
        void Promise.resolve(result).then(
          async value => { if (ready) await ready; show(value); },
          async () => {
            if (ready) await ready;
            if (!isCurrent()) return;
            doubanLoading.hidden = true;
            if (searchEnabled) showDoubanStatus(overlay, '简介获取失败，重新打开详情可重试', true);
          },
        );
      }
      if (fetchImdbRating) {
        const imdbLoading = overlay.querySelector('[data-rating-loading="imdb"]');
        const reveal = node => {
          if (!node.hidden) return;
          node.hidden = false;
          if (overlay.classList.contains('is-detail-flying')) return;
          node.classList.add('post-detail-late-rating');
        };
        const showRating = rating => {
          if (!isCurrent()) return;
          imdbLoading.hidden = true;
          if (rating?.url) setDetailLink(overlay, 'IMDb', rating.url);
          const missing = overlay.querySelector('.post-detail-imdb-empty');
          const row = overlay.querySelector('.post-detail-imdb');
          if (rating?.score == null) {
            if (rating?.url || canSearchDouban()) {
              missing.textContent = rating?.url ? 'IMDb 暂无评分' : 'IMDb 暂未匹配';
              row.hidden = true;
              reveal(missing);
            }
            return;
          }
          const scope = rating.series ? '（全剧）' : '';
          row.textContent = `IMDb ${rating.score.toFixed(1)} / 10${scope}`;
          row.dataset.tooltip = `${new Intl.NumberFormat('zh-CN').format(rating.votes)} 人评价`;
          missing.hidden = true;
          reveal(row);
        };
        const ratingLookup = fetchImdbRating(work);
        if (ratingLookup?.cached) showRating(ratingLookup);
        else if (canSearchDouban()) imdbLoading.hidden = false;
        void (async () => {
          const initial = await Promise.resolve(ratingLookup).catch(() => null);
          if (!isCurrent()) return;
          if (initial?.score != null) showRating(initial);
          const checked = result?.cached ? null : await Promise.resolve(result).catch(() => null);
          if (!isCurrent()) return;
          const verifiedId = checked?.details?.imdbId;
          // A confirmed cross-reference takes precedence over independent title search.
          const needsRetry = verifiedId
            ? !initial?.url?.endsWith(`/${verifiedId}/`)
            : !initial?.score && Boolean(checked?.details?.url);
          if (verifiedId && needsRetry) {
            overlay.querySelector('.post-detail-imdb').hidden = true;
            imdbLoading.hidden = false;
          }
          const confirmed = needsRetry ? await Promise.resolve(fetchImdbRating(work, { refresh:true })).catch(() => null) : null;
          const fallback = verifiedId && needsRetry ? { url:`https://www.imdb.com/title/${verifiedId}/` } : initial;
          showRating(confirmed || fallback);
        })();
      }
      return true;
    },
    sync() { panel.sync(); syncFavorite(); },
    close() { entry?.cancel(); entry = null; activePost = null; panel.destroy({ focus:false }); }
  };
}
