import { motionDuration, motionStyle } from './motion-values.js';

// BooMO sticker-detail timing and curves, ending on the reverse face.
export const avatarFlipFrames = [
  { transform:'rotateY(0deg)', offset:0, easing:'cubic-bezier(.32,0,.16,1)' },
  { transform:'rotateY(-192deg)', offset:.75, easing:'cubic-bezier(.4,0,.2,1)' },
  { transform:'rotateY(-176deg)', offset:.92, easing:'cubic-bezier(.4,0,.2,1)' },
  { transform:'rotateY(-180deg)', offset:1 },
];

export function createAccountAvatar({ element, resolveSource, reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches }) {
  let version = 0, currentUrl = '', animation;
  function reset() {
    version++; currentUrl = ''; animation?.cancel(); animation = null;
    const flip = element()?.querySelector('.account-avatar-flip');
    if (flip) { flip.style.transform = ''; flip.classList.remove('is-flipping'); }
  }
  async function show(url) {
    const node = element();
    if (!url || currentUrl || !node) return;
    currentUrl = url;
    const request = ++version;
    const image = node.querySelector('.account-avatar-back img');
    const flip = node.querySelector('.account-avatar-flip');
    try {
      const source = await resolveSource(url);
      if (request !== version || element() !== node) return;
      await new Promise((resolve, reject) => {
        image.onload = resolve; image.onerror = reject; image.src = source;
        if (image.complete && image.naturalWidth) resolve();
      });
      if (request !== version || element() !== node) return;
      animation?.cancel();
      flip.style.transform = 'rotateY(-180deg)';
      if (reducedMotion() || !flip.animate) return;
      flip.classList.add('is-flipping');
      animation = flip.animate(avatarFlipFrames, { duration:motionDuration(motionStyle(flip), '--motion-sticker-detail-flip-duration', 1050), fill:'both' });
      await animation.finished;
      if (request !== version) return;
      animation.cancel(); animation = null; flip.classList.remove('is-flipping');
    } catch {
      // A failed avatar must never interrupt adding the subscription.
      if (request === version) currentUrl = '';
    }
  }
  return { show, reset };
}
