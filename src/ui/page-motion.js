import { motionDuration } from './motion-values.js';

// BooMO page entry: collection cards at 28ms, settings sections at 60ms.
// Animate visible content only, with no retained inline styles or animation frames.
export function createPageMotion(root, { reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)'), readStyle = getComputedStyle } = {}) {
  let route;
  let animations = [];
  function cancel() {
    animations.forEach(animation => animation.cancel());
    animations = [];
  }
  function update(nextRoute, { loading = false, force = false } = {}) {
    if (loading || (!force && nextRoute === route)) return;
    route = nextRoute;
    cancel();
    if (reducedMotion.matches) return;
    const workspace = root.querySelector('#workspace');
    if (!workspace) return;
    const viewport = workspace.getBoundingClientRect();
    const cards = workspace.querySelector('.poster-grid');
    const elements = [...workspace.querySelectorAll(cards
      ? '.poster-grid > .poster-card, .poster-grid > .empty-state'
      : '.settings-content > *, .workspace > .page-empty')].filter(element => {
      const rect = element.getBoundingClientRect();
      return rect.bottom > viewport.top && rect.top < viewport.bottom && rect.right > viewport.left && rect.left < viewport.right;
    });
    const style = readStyle(root.ownerDocument.documentElement);
    const easing = style.getPropertyValue('--motion-enter').trim() || 'cubic-bezier(.22,.72,.24,1)';
    const distance = style.getPropertyValue(cards ? '--motion-content-enter-distance' : '--motion-entry-distance').trim() || (cards ? '14px' : '12px');
    const scale = cards ? style.getPropertyValue('--motion-content-scale').trim() || '.96' : '1';
    const duration = motionDuration(style, '--motion-entry-duration', 500);
    const stagger = motionDuration(style, cards ? '--motion-content-enter-stagger' : '--motion-entry-stagger', cards ? 28 : 60);
    animations = elements.map((element, index) => element.animate([
      { opacity:0, translate:`0 ${distance}`, scale },
      { opacity:1, translate:'0 0', scale:'1' }
    ], { duration, delay:Math.min(index, 18) * stagger, easing, fill:'backwards' }));
    const current = animations;
    Promise.all(current.map(animation => animation.finished.catch(() => {}))).then(() => {
      if (animations === current) cancel();
    });
  }
  // User interaction immediately settles entry, as in BooMO.
  const events = ['pointerdown', 'keydown', 'scroll'];
  events.forEach(type => root.addEventListener(type, cancel, true));
  reducedMotion.addEventListener('change', cancel);
  return { update, cancel, destroy() {
    cancel();
    events.forEach(type => root.removeEventListener(type, cancel, true));
    reducedMotion.removeEventListener('change', cancel);
  } };
}
