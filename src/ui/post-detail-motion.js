import { motionDuration, motionStyle } from './motion-values.js';

const halfway = .5;

function cardShape(rect, radius) {
  return {
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    left: `${-rect.width / 2}px`,
    top: `${-rect.height / 2}px`,
    borderRadius: radius,
  };
}

function visibleInWindow(rect, view) {
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < view.innerHeight
    && rect.right > 0 && rect.left < view.innerWidth;
}

export function createPostDetailMotion(overlay, source) {
  const gridId = source?.closest?.('.poster-grid')?.id;
  const postId = source?.dataset.postId;
  const view = overlay.ownerDocument.defaultView;
  const selector = gridId && postId && view.CSS?.escape
    ? `#${view.CSS.escape(gridId)} .poster-card[data-post-id=${view.CSS.escape(postId)}]`
    : '';
  if (selector) {
    // Keep the grid slot reserved even if the virtual grid replaces its card node.
    const rule = overlay.ownerDocument.createElement('style');
    rule.textContent = `${selector} { visibility:hidden; }`;
    overlay.append(rule);
  }

  const target = () => source?.isConnected ? source : selector ? overlay.ownerDocument.querySelector(selector) : null;
  let flight = animatePostDetail(overlay, target());
  let fading = [];
  return {
    ready: flight?.finished,
    target,
    async exit() {
      if (!flight) return false;
      await flight.finished;
      const destination = target();
      if (!overlay.isConnected || !destination || !visibleInWindow(destination.getBoundingClientRect(), view)
        || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
      const regions = ['.post-detail-hero', '.post-detail-actions', '.post-detail-body-slot:not([hidden])', '.post-detail-metadata:not([hidden])', '.post-detail-scroll > .resource-timeline']
        .map(selector => overlay.querySelector(selector)).filter(Boolean);
      const style = motionStyle(overlay);
      const duration = motionDuration(style, '--motion-detail-content-duration', 230);
      const stagger = motionDuration(style, '--motion-detail-content-stagger', 40);
      overlay.classList.add('is-detail-exiting');
      fading = regions.map((region, index) => region.animate([
        { opacity:1, transform:'none' },
        { opacity:0, transform:'translateY(14px) scale(.96)' },
      ], { duration, delay:(regions.length - 1 - index) * stagger, easing:'cubic-bezier(.76,0,.78,.28)', fill:'both' }));
      await Promise.allSettled(fading.map(animation => animation.finished));
      if (!overlay.isConnected) return true;
      flight = animatePostDetail(overlay, target(), true);
      if (!flight) {
        overlay.classList.remove('is-detail-exiting');
        fading.forEach(animation => animation.cancel());
        return false;
      }
      fading.forEach(animation => animation.cancel());
      await flight.finished;
      return true;
    },
    rebound() {
      const card = target();
      if (overlay.isConnected || !card?.animate
        || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        || !visibleInWindow(card.getBoundingClientRect(), view)) return;
      const depth = Number.parseFloat(motionStyle(card)?.getPropertyValue('--motion-poster-press-depth')) || .02;
      card.animate([
        { transform:'scale(1)', offset:0 },
        { transform:'scale(1)', offset:.13, easing:'cubic-bezier(.2,.65,.3,1)' },
        { transform:`scale(${1 - depth})`, offset:.46, easing:'cubic-bezier(.25,.65,.35,1)' },
        { transform:'scale(1)', offset:1 },
      ], { duration:260 });
    },
    cancel() {
      fading.forEach(animation => animation.cancel());
      flight?.finish();
    },
  };
}

function animatePostDetail(overlay, source, reverse = false) {
  const media = source?.querySelector?.('.poster-media');
  const detail = overlay.querySelector('.post-detail');
  const view = overlay.ownerDocument.defaultView;
  if (!media || !detail) return;

  if (!media.animate || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const from = media.getBoundingClientRect();
  if (!from.width || !from.height) return;
  if (reverse && !visibleInWindow(from, view)) return;
  const direction = reverse ? 'reverse' : 'normal';
  const duration = motionDuration(motionStyle(overlay), '--motion-detail-flight-duration', 500);
  const mediaStyle = view.getComputedStyle(media);
  const sourceRadius = mediaStyle.borderRadius;
  const posterTone = mediaStyle.getPropertyValue('--poster-tone');

  // Disable the panel's entry transform before measuring its resting bounds.
  overlay.classList.add('has-detail-flight', 'is-detail-flying');
  const origin = overlay.getBoundingClientRect();
  const to = detail.getBoundingClientRect();
  const detailRadius = view.getComputedStyle(detail).borderRadius;
  const x = from.left + from.width / 2;
  const y = from.top + from.height / 2;
  const dx = to.left + to.width / 2 - x;
  const dy = to.top + to.height / 2 - y;

  const flight = overlay.ownerDocument.createElement('div');
  flight.className = 'post-detail-flight';
  flight.setAttribute('aria-hidden', 'true');
  flight.style.left = `${x - origin.left}px`;
  flight.style.top = `${y - origin.top}px`;
  const frame = flight.appendChild(overlay.ownerDocument.createElement('div'));
  frame.className = 'post-detail-flight-frame';
  const turn = frame.appendChild(overlay.ownerDocument.createElement('div'));
  turn.className = 'post-detail-flight-turn';
  const front = turn.appendChild(media.cloneNode(true));
  front.classList.add('post-detail-flight-front');
  front.style.setProperty('--poster-tone', posterTone);
  front.style.width = `${from.width}px`;
  front.style.height = `${from.height}px`;
  front.querySelector('.card-actions')?.remove();
  front.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  const back = turn.appendChild(overlay.ownerDocument.createElement('div'));
  back.className = 'post-detail-flight-back';

  overlay.append(flight);
  const midpointScale = 1 + .45 * (Math.max(1, to.width / from.width, to.height / from.height) - 1);
  const midpoint = { width:from.width * midpointScale, height:from.height * midpointScale };
  const travel = flight.animate([
    { transform:'translate(0px, 0px)' },
    { transform:`translate(${dx}px, ${dy}px)` },
  ], { duration, direction, easing:'cubic-bezier(.42,0,.58,1)', fill:'both' });
  const shape = frame.animate([
    { ...cardShape(from, sourceRadius), offset:0, easing:'cubic-bezier(.24,.72,.24,1)' },
    { ...cardShape(midpoint, sourceRadius), offset:halfway, easing:'cubic-bezier(.22,.72,.24,1)' },
    { ...cardShape(to, detailRadius), offset:1 },
  ], { duration, direction, fill:'both' });
  // Keep the poster copy and its tags at their original layout size while zooming.
  const posterZoom = front.animate([
    { scale:1, offset:0, easing:'cubic-bezier(.24,.72,.24,1)' },
    { scale:midpointScale, offset:halfway },
    { scale:midpointScale, offset:1 },
  ], { duration, direction, fill:'both' });
  const mask = overlay.querySelector('.ui-mask-layer').animate([
    { opacity:0, offset:0 },
    { opacity:0, offset:halfway, easing:'ease' },
    { opacity:1, offset:.92 },
    { opacity:1, offset:1 },
  ], { duration, direction, fill:'both' });
  const flip = turn.animate([
    { transform:'rotateY(0deg)', offset:0 },
    { transform:'rotateY(0deg)', offset:.06, easing:'cubic-bezier(.42,0,1,1)' },
    { transform:'rotateY(-90deg)', offset:halfway, easing:'cubic-bezier(0,0,.58,1)' },
    { transform:'rotateY(-180deg)', offset:.94 },
    { transform:'rotateY(-180deg)', offset:1 },
  ], { duration, direction, fill:'both' });

  function finish() {
    view.removeEventListener('resize', finish);
    flight.remove();
    travel.cancel();
    shape.cancel();
    posterZoom.cancel();
    flip.cancel();
    mask.cancel();
    if (!reverse && overlay.classList.contains('is-detail-flying')) {
      overlay.classList.remove('is-detail-flying');
      if (overlay.isConnected && overlay.classList.contains('is-open') && !overlay.classList.contains('is-detail-exiting')) detail.focus({ preventScroll:true });
    }
  }
  view.addEventListener('resize', finish, { once:true });
  const finished = travel.finished.then(finish, () => {});
  return { finish, finished };
}
