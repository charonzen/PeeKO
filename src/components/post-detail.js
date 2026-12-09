import { postDetailContent } from './post-detail-content.js';
import { t } from '../services/language.js';
import { weiboWorkMetadata } from '../services/work-search-filters.js';
import { syncFavoriteButton } from './favorite-button.js';
import { panelMarkup } from './panel-markup.js';
import { setDetailLink } from './post-detail-links.js';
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
      const weibo = weiboWorkMetadata(post);
      let doubanMetadata, imdbMetadata;
      function metadataTags() {
        const regions = [...new Set([...weibo.regions, ...(doubanMetadata?.regions || []), ...(imdbMetadata?.regions || [])])];
        const genres = [...new Set([...weibo.genres, ...(doubanMetadata?.genres || []), ...(imdbMetadata?.genres || [])])];
        const kind = doubanMetadata?.kind || imdbMetadata?.kind || weibo.kind;
        return [...regions, { movie:t('电影'), series:t('剧集') }[kind], ...genres]
          .filter(Boolean).map(label => `<span class="download-tag">${escapeHtml(label)}</span>`).join('');
      }
      let renderedMetadata = metadataTags();
      const content = postDetailContent(post, local, { saved:isSaved(post), hasUpdate, metadata:renderedMetadata });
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
      const metadataRow = overlay.querySelector('.post-detail-metadata');
      function syncMetadata() {
        const tags = metadataTags();
        if (tags === renderedMetadata) return;
        renderedMetadata = tags;
        metadataRow.innerHTML = tags;
        metadataRow.hidden = !tags;
      }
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
        doubanMetadata = result?.details?.metadata;
        syncMetadata();
        const expired = (result?.details?.url || result?.details?.synopsis) && result.ratingExpiresAt <= Date.now();
        doubanLoading.hidden = !expired || !searchEnabled;
        if (result?.details) updateDoubanDetail(overlay, result.details, !result.cached, { showRating:!expired });
        if (expired && searchEnabled) {
          void Promise.resolve(fetchDoubanDetail(work, { refresh:true })).then(
            refreshed => {
              if (!isCurrent()) return;
              doubanLoading.hidden = true;
              if (refreshed?.details?.metadata) {
                doubanMetadata = refreshed.details.metadata;
                syncMetadata();
              }
              if (refreshed?.details?.url) setDetailLink(overlay, '豆瓣', refreshed.details.url);
              if (refreshed?.ratingExpiresAt > Date.now()) updateDoubanRating(overlay, refreshed.details.rating, true, refreshed.details.url ? t('豆瓣 暂无评分') : t('豆瓣 暂未匹配'));
              else updateDoubanRating(overlay, null, true, t('豆瓣 暂未获取评分'));
            },
            () => {
              if (!isCurrent()) return;
              doubanLoading.hidden = true;
              updateDoubanRating(overlay, null, true, t('豆瓣 暂未获取评分'));
            },
          );
        }
        if (!result?.details?.synopsis && searchEnabled) showDoubanStatus(overlay, t('暂未获取到简介'), !result?.cached);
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
            if (searchEnabled) showDoubanStatus(overlay, t('简介获取失败，重新打开详情可重试'), true);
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
          imdbMetadata = rating?.metadata;
          syncMetadata();
          imdbLoading.hidden = true;
          if (rating?.url) setDetailLink(overlay, 'IMDb', rating.url);
          const missing = overlay.querySelector('.post-detail-imdb-empty');
          const row = overlay.querySelector('.post-detail-imdb');
          if (rating?.score == null) {
            if (rating?.url || canSearchDouban()) {
              missing.textContent = rating?.url ? t('IMDb 暂无评分') : t('IMDb 暂未匹配');
              row.hidden = true;
              reveal(missing);
            }
            return;
          }
          const scope = rating.series ? `（${t('全剧')}）` : '';
          row.textContent = `IMDb ${rating.score.toFixed(1)} / 10${scope}`;
          row.dataset.tooltip = `${new Intl.NumberFormat('zh-CN').format(rating.votes)} ${t('人评价')}`;
          missing.hidden = true;
          reveal(row);
        };
        const ratingLookup = fetchImdbRating(work);
        if (ratingLookup?.cached) showRating(ratingLookup);
        else if (canSearchDouban()) imdbLoading.hidden = false;
        void (async () => {
          const initial = await Promise.resolve(ratingLookup).catch(() => null);
          if (!isCurrent()) return;
          if (!ratingLookup?.cached && initial?.score != null) showRating(initial);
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
          if (needsRetry || (!ratingLookup?.cached && initial?.score == null)) showRating(confirmed || fallback);
        })();
      }
      return true;
    },
    sync() { panel.sync(); syncFavorite(); },
    close() { entry?.cancel(); entry = null; activePost = null; panel.destroy({ focus:false }); }
  };
}
