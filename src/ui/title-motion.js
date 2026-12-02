import { motionDuration, motionStyle } from './motion-values.js';

// BooMO folder count roll: retain both lines for the full 320ms transition.
export function createTitleMotion(root, { reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches } = {}) {
  let viewport, page, previous = '', pending = '', animations = [], version = 0;
  let lastCount = '';
  let previousFilter = '';
  function settle(html) {
    const line = viewport.ownerDocument.createElement('div');
    line.className = 'title-line'; line.innerHTML = html;
    viewport.replaceChildren(line); previous = html;
    return line;
  }
  function roll() {
    if (!viewport?.isConnected || !pending || pending === previous || animations.length) return;
    const next = pending;
    const filter = viewport.dataset.titleFilter || '';
    const filterChanged = filter !== previousFilter;
    previousFilter = filter;
    const currentCount = viewport.querySelector('.title-count');
    const starredCount = page === '收藏' && viewport.dataset.titleCount;
    if (currentCount && starredCount) {
      currentCount.textContent = starredCount;
      previous = next;
      lastCount = starredCount;
      return;
    }
    if (!previous || reducedMotion()) {
      const count = settle(next).querySelector('.title-count');
      if (count) lastCount = count.textContent;
      return;
    }
    const widthTarget = filterChanged ? viewport.closest('.window-title') : viewport;
    const fromWidth = widthTarget.getBoundingClientRect().width;
    const old = viewport.querySelector('.title-line').cloneNode(true);
    old.classList.add('title-line-previous'); old.setAttribute('aria-hidden', 'true');
    const line = settle(next);
    const badge = line.querySelector('.title-count');
    const nextCount = badge?.textContent;
    const rollCount = !filterChanged && page === '发现' && lastCount && nextCount && lastCount !== nextCount;
    if (rollCount) badge.textContent = lastCount;
    if (nextCount) lastCount = nextCount;
    const toWidth = widthTarget.getBoundingClientRect().width;
    viewport.append(old);
    const style = motionStyle(viewport);
    const timing = {
      duration:motionDuration(style, '--motion-folder-count-duration', 320),
      easing:style?.getPropertyValue('--motion-exit').trim() || 'cubic-bezier(.4,0,.2,1)',
      fill:'both',
    };
    const cycle = ++version;
    animations = [old.animate([{ transform:'translateY(0)', opacity:1 }, { transform:'translateY(-105%)', opacity:0 }], timing), line.animate([{ transform:'translateY(105%)', opacity:0 }, { transform:'translateY(0)', opacity:1 }], timing)];
    if (fromWidth > 0 && toWidth > 0 && Math.abs(fromWidth - toWidth) > .5) {
      animations.push(widthTarget.animate([{ width:`${fromWidth}px` }, { width:`${toWidth}px` }], timing));
    }
    Promise.all(animations.map(item => item.finished.catch(() => {}))).then(() => {
      if (cycle !== version) return;
      old.remove(); animations.forEach(item => item.cancel()); animations = [];
      if (!rollCount || pending !== previous) { roll(); return; }
      const outgoing = viewport.ownerDocument.createElement('span');
      const incoming = outgoing.cloneNode();
      outgoing.textContent = badge.textContent;
      incoming.textContent = nextCount;
      badge.classList.add('is-count-rolling');
      badge.replaceChildren(outgoing, incoming);
      const direction = Number(nextCount) > Number(outgoing.textContent) ? 1 : -1;
      animations = [
        outgoing.animate([{ opacity:1, transform:'translateY(0)' }, { opacity:0, transform:`translateY(${-105 * direction}%)` }], timing),
        incoming.animate([{ opacity:0, transform:`translateY(${105 * direction}%)` }, { opacity:1, transform:'translateY(0)' }], timing)
      ];
      Promise.all(animations.map(item => item.finished.catch(() => {}))).then(() => {
        if (cycle !== version) return;
        animations.forEach(item => item.cancel()); animations = [];
        badge.classList.remove('is-count-rolling');
        badge.textContent = nextCount;
        roll();
      });
    });
  }
  function destroy() { version++; animations.forEach(item => item.cancel()); animations = []; viewport?.querySelector('.title-line-previous')?.remove(); }
  return { update() {
    const current = root.querySelector('.title-viewport');
    if (!current) return;
    if (current !== viewport || page !== current.dataset.titlePage) {
      destroy(); viewport = current; page = current.dataset.titlePage; previous = ''; lastCount = ''; previousFilter = '';
    }
    pending = current.dataset.titleHtml;
    roll();
  }, destroy };
}
