import { setDetailLink } from './post-detail-links.js';

const votesFormatter = new Intl.NumberFormat('zh-CN');
const fadeInDuration = 440;
const easing = 'cubic-bezier(.4,0,.2,1)';

export function setDoubanLoading(overlay) {
  const slot = overlay.querySelector('.post-detail-body-slot');
  slot.hidden = false;
  slot.setAttribute('aria-busy', 'true');
}

export function showDoubanStatus(overlay, message, shouldAnimate = false) {
  const slot = overlay.querySelector('.post-detail-body-slot');
  const status = slot.querySelector('.post-detail-ai-status');
  const reduceMotion = overlay.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const previousHeight = shouldAnimate && !reduceMotion ? slot.offsetHeight : null;
  slot.setAttribute('aria-busy', 'false');
  status.textContent = message;
  slot.hidden = false;
  if (previousHeight !== null && previousHeight !== slot.offsetHeight) {
    slot.animate?.([{ height:`${previousHeight}px` }, { height:`${slot.offsetHeight}px` }], { duration:fadeInDuration, easing });
  }
}

export function updateDoubanDetail(overlay, result, shouldAnimate, { showRating = true } = {}) {
  const body = overlay.querySelector('.post-detail-body-slot');
  const reduced = !shouldAnimate || overlay.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const animate = (element, frames) => {
    if (!reduced) element.animate?.(frames, { duration:fadeInDuration, easing });
  };

  const previousHeight = !reduced && !body.hidden ? body.offsetHeight : 0;
  body.setAttribute('aria-busy', 'false');
  body.hidden = !result.synopsis;
  if (result.synopsis) {
    if (result.seriesSynopsis) body.querySelector('.post-detail-ai-label').textContent = '系列简介';
    const synopsis = body.querySelector('.post-detail-body');
    synopsis.textContent = result.synopsis;
    synopsis.hidden = false;
    if (result.synopsisSource) {
      const source = body.querySelector('.post-detail-synopsis-source');
      const url = new URL(result.synopsisSource);
      source.textContent = `来源 ${url.hostname.replace(/^www\./u, '')}`;
      source.dataset.downloadUrl = url.href;
      source.hidden = false;
    }
    if (!reduced && body.animate) {
      const frames = [{ height:`${previousHeight}px` }, { height:`${body.offsetHeight}px` }];
      if (previousHeight) animate(synopsis, [{ opacity:0 }, { opacity:1 }]);
      else { frames[0].opacity = 0; frames[1].opacity = 1; }
      animate(body, frames);
    }
  }
  if (!result.url) return;
  setDetailLink(overlay, '豆瓣', result.url);
  if (showRating) updateDoubanRating(overlay, result.rating, shouldAnimate);
}

export function updateDoubanRating(overlay, value, shouldAnimate, missingLabel = '豆瓣 暂无评分') {
  const rating = overlay.querySelector('.post-detail-rating');
  const starsDisplay = rating.querySelector('.post-detail-rating-stars');
  const scoreDisplay = rating.querySelector('.post-detail-rating-score');
  const votesDisplay = rating.querySelector('.post-detail-rating-votes');
  starsDisplay.hidden = !value;
  scoreDisplay.textContent = missingLabel;
  votesDisplay.textContent = '';
  delete rating.dataset.tooltip;
  if (!value && missingLabel === '豆瓣 暂无评分') {
    rating.dataset.tooltip = '已匹配豆瓣条目，暂未公布评分';
  }
  if (value) {
    const { score, stars, votes } = value;
    starsDisplay.style.setProperty('--rating-fill', `${20 * stars}%`);
    scoreDisplay.textContent = `豆瓣 ${score.toFixed(1)} / 10`;
    if (votes) {
      votesDisplay.textContent = `${votesFormatter.format(votes)} 人评价`;
      rating.dataset.tooltip = votesDisplay.textContent;
    }
  }
  rating.hidden = false;
  const reduced = overlay.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (shouldAnimate && !reduced) rating.animate?.([{ opacity:0 }, { opacity:1 }], { duration:fadeInDuration, easing });
}
