import { motionDuration, motionStyle } from './motion-values.js';

// Match BooMO's anchored menu scale, timing, and easing.
const running = new WeakMap();
const resting = { opacity:1, transform:'scale(1)' };
const collapsed = { opacity:0, transform:'scale(.68)' };

function motionEnabled(menu) {
  const view = menu.ownerDocument.defaultView;
  return typeof menu.animate === 'function' && !view.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function enterMenu(menu, anchor, { align = 'end' } = {}) {
  running.get(menu)?.cancel();
  running.delete(menu);
  menu.removeAttribute('inert');
  const above = menu.getBoundingClientRect().bottom <= anchor.getBoundingClientRect().top;
  const horizontalOrigin = { start:'left', center:'center', end:'right' }[align] || 'left';
  menu.style.transformOrigin = `${above ? 'bottom' : 'top'} ${horizontalOrigin}`;
  if (motionEnabled(menu)) {
    const style = motionStyle(menu);
    const animation = menu.animate([collapsed, resting], {
      duration:motionDuration(style, '--motion-menu-enter-duration', 320),
      easing:style.getPropertyValue('--motion-context').trim() || 'cubic-bezier(.22,.74,.22,1)',
    });
    running.set(menu, animation);
  }
}

export function exitMenu(menu, remove) {
  if (!motionEnabled(menu)) { remove(); return; }
  const style = motionStyle(menu);
  const from = { opacity:style.opacity, transform:style.transform };
  running.get(menu)?.cancel();
  menu.setAttribute('inert', '');
  const animation = menu.animate([from, collapsed], {
    duration:motionDuration(style, '--motion-menu-exit-duration', 240),
    easing:style.getPropertyValue('--motion-exit').trim() || 'cubic-bezier(.4,0,.2,1)',
    fill:'forwards',
  });
  running.set(menu, animation);
  animation.finished.then(() => {
    if (running.get(menu) !== animation) return;
    running.delete(menu);
    remove();
    animation.cancel();
  }, () => {});
}
