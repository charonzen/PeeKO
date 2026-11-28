const votesFormatter = new Intl.NumberFormat('zh-CN');
const fadeInDuration = 440;
const easing = 'cubic-bezier(.4,0,.2,1)';

export function setDoubanLoading(overlay) {
  const slot = overlay.querySelector('.post-detail-body-slot');
  slot.hidden = false;
  slot.setAttribute('aria-busy', 'true');
}

export function showDoubanStatus(overlay, message) {
  const slot = overlay.querySelector('.post-detail-body-slot');
  const status = slot.querySelector('.post-detail-ai-status');
  slot.setAttribute('aria-busy', 'false');
  status.textContent = message;
  slot.hidden = false;
}

export function updateDoubanDetail(overlay, result, shouldAnimate) {
  const body = overlay.querySelector('.post-detail-body-slot');
  const rating = overlay.querySelector('.post-detail-rating');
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
  const starsDisplay = rating.querySelector('.post-detail-rating-stars');
  const scoreDisplay = rating.querySelector('.post-detail-rating-score');
  const votesDisplay = rating.querySelector('.post-detail-rating-votes');
  starsDisplay.hidden = !result.rating;
  scoreDisplay.textContent = '暂无评分';
  votesDisplay.textContent = '';
  if (result.rating) {
    const { score, stars, votes } = result.rating;
    starsDisplay.style.setProperty('--rating-fill', `${20 * stars}%`);
    scoreDisplay.textContent = `豆瓣 ${score.toFixed(1)} / 10`;
    votesDisplay.textContent = votes ? `${votesFormatter.format(votes)} 人评价` : '';
  }
  rating.hidden = false;
  animate(rating, [{ opacity:0 }, { opacity:1 }]);
  const source = overlay.querySelector('.post-detail-douban');
  source.dataset.downloadUrl = result.url;
  source.setAttribute('aria-label', '在豆瓣查看');
  source.dataset.tooltip = '在豆瓣查看';
}
