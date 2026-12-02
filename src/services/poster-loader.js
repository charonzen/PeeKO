// One observer and one in-flight request per URL for the whole application.
export function createPosterLoader({ resolveSource, Observer = globalThis.IntersectionObserver }) {
  const cache = new Map();
  const observed = new Set();
  const pending = new Set();
  const source = url => {
    if (!cache.has(url)) {
      const entry = {};
      entry.request = Promise.resolve().then(() => resolveSource(url)).catch(() => {
        if (cache.get(url) === entry) cache.delete(url);
        return url;
      });
      cache.set(url, entry);
      if (cache.size > 512) cache.delete(cache.keys().next().value);
    }
    return cache.get(url);
  };
  async function load(image) {
    const url = image.dataset.posterUrl;
    if (!url || image.dataset.loaded) return;
    image.decoding = 'async';
    image.dataset.loaded = 'true';
    const entry = source(url);
    const src = await entry.request;
    const isCurrent = () => image.isConnected && image.dataset.posterUrl === url && image.getAttribute('src') === src;
    if (image.dataset.posterUrl !== url || !image.isConnected) return;
    const reveal = () => {
      if (!isCurrent()) return;
      image.classList.toggle('is-loaded-without-fade', entry.revealedSrc === src);
      image.classList.add('is-loaded');
      entry.revealedSrc = src;
    };
    image.addEventListener('load', reveal, { once:true });
    image.src = src;
    if (image.complete && image.naturalWidth) {
      image.removeEventListener('load', reveal);
      reveal();
    }
  }
  const observer = Observer ? new Observer(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      observer.unobserve(entry.target); observed.delete(entry.target);
      const work = load(entry.target); pending.add(work); work.finally(() => pending.delete(work));
    }
  }, { rootMargin: '500px 0px' }) : null;
  return {
    hydrate(root = document) {
      for (const image of observed) if (!image.isConnected) { observer.unobserve(image); observed.delete(image); }
      for (const image of root.querySelectorAll('.poster-image:not([data-loaded])')) {
        if (observer) { if (!observed.has(image)) { observed.add(image); observer.observe(image); } }
        else { const work = load(image); pending.add(work); work.finally(() => pending.delete(work)); }
      }
    },
    async settled() { await Promise.all([...pending]); },
    dispose() { observer?.disconnect(); observed.clear(); cache.clear(); },
  };
}
