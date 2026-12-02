import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { createPosterLoader } from './poster-loader.js';
export const resolvePosterSource = async url => convertFileSrc(await invoke('fetch_poster', { url }));
const loader = createPosterLoader({
  resolveSource: resolvePosterSource,
});
export const hydratePosters = root => loader.hydrate(root);
window.addEventListener('pagehide', () => loader.dispose(), { once: true });

const tints = new Map();
export function resolvePosterTint(url) {
  if (!tints.has(url)) {
    const pending = invoke('poster_tint', { url }).then(color => {
      if (!color && tints.get(url) === pending) tints.delete(url);
      return color;
    }, () => {
      if (tints.get(url) === pending) tints.delete(url);
      return null;
    });
    tints.set(url, pending);
    if (tints.size > 128) tints.delete(tints.keys().next().value);
  }
  return tints.get(url);
}
