import { motionDuration, motionStyle } from './motion-values.js';
import { bindScrollEdgeFades } from './scroll-edge-fades.js';

export const dialogHint = '<p class="ui-dialog-hint">按 <kbd>Esc</kbd> 退出</p>';

// BooMO's centered panel lifecycle, scoped to ChecKO's content column.
export function createPanelDialog({ root, doc = document, requestFrame = requestAnimationFrame, cancelFrame = cancelAnimationFrame, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches } = {}) {
  let overlay, closing, firstFrame, secondFrame, generation = 0;
  let restoreFocus, dismiss, canDismiss;
  let releaseScrollFades = [];
  const focusables = () => [...root.querySelectorAll('#appSidebar:not([inert]) [data-route]'), ...overlay.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex="0"]')];
  function inert(value) {
    root.querySelector('.workspace')?.toggleAttribute('inert', value || Boolean(root.querySelector('#searchOverlay')));
    root.querySelector('#searchOverlay')?.toggleAttribute('inert', value);
    const sidebar = root.querySelector('#appSidebar');
    sidebar?.toggleAttribute('inert', sidebar.getAttribute('aria-hidden') === 'true');
  }
  function keydown(event) {
    if (!overlay || event.isComposing) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (canDismiss()) dismiss(); }
    if (event.key !== 'Tab') return;
    const items = focusables(), first = items[0], last = items.at(-1), active = doc.activeElement;
    if (!items.length) { event.preventDefault(); return; }
    if (!items.includes(active) || (event.shiftKey && active === first) || (!event.shiftKey && active === last)) {
      event.preventDefault(); (event.shiftKey ? last : first).focus();
    }
  }
  function destroy({ focus = true } = {}) {
    generation++; cancelFrame(firstFrame); cancelFrame(secondFrame);
    doc.removeEventListener('keydown', keydown, true);
    releaseScrollFades.forEach(release => release());
    releaseScrollFades = [];
    overlay?.remove(); overlay = null; closing = null;
    inert(false);
    if (focus) {
      const target = typeof restoreFocus === 'string' ? root.querySelector(restoreFocus) : restoreFocus;
      if (target?.isConnected) target.focus({ preventScroll:true });
    }
  }
  return {
    get element() { return overlay; },
    open(html, { focus = 'input', returnFocus = '#addAccountButton', onDismiss, dismissible = () => true } = {}) {
      if (overlay) return;
      const layer = root.querySelector('#panelLayer');
      if (!layer) return;
      closing = null;
      restoreFocus = returnFocus; dismiss = onDismiss; canDismiss = dismissible;
      layer.innerHTML = html; overlay = layer.firstElementChild;
      releaseScrollFades = Array.from(overlay.querySelectorAll('.ui-scroll-edge-fades'), bindScrollEdgeFades);
      overlay.querySelector('.ui-mask-layer').addEventListener('pointerdown', event => { event.preventDefault(); if (canDismiss()) dismiss(); });
      overlay.querySelector('[data-close-dialog]')?.addEventListener('click', () => { if (canDismiss()) dismiss(); });
      doc.addEventListener('keydown', keydown, true);
      inert(true);
      const version = ++generation;
      firstFrame = requestFrame(() => { secondFrame = requestFrame(() => {
        if (version !== generation || !overlay) return;
        overlay.classList.add('is-open'); overlay.querySelector(focus)?.focus({ preventScroll: true });
      }); });
    },
    sync() { if (overlay) inert(true); },
    close() {
      if (!overlay) return Promise.resolve();
      if (closing) return closing;
      if (!overlay.classList.contains('is-open')) { destroy(); return Promise.resolve(); }
      const current = overlay, version = ++generation;
      cancelFrame(firstFrame); cancelFrame(secondFrame);
      current.querySelector('input')?.blur();
      current.querySelector('.ui-panel-card, .floating-input-shell')?.setAttribute('inert', '');
      closing = Promise.resolve().then(async () => {
        const reduced = reducedMotion();
        const style = motionStyle(current);
        const preview = current.querySelector('.account-avatar-preview');
        const hint = current.querySelector('.ui-dialog-hint:not(.is-inactive)');
        if (preview && hint && !reduced) {
          current.classList.add('is-hint-closing');
          await wait(200);
          if (version !== generation) return;
        }
        current.classList.add('is-content-closing');
        if (!reduced) await wait(motionDuration(style, '--motion-dialog-exit-duration', 250));
        if (version !== generation) return;
        if (preview) {
          current.classList.add('is-preview-closing');
          if (!reduced) await wait(240);
          if (version !== generation) return;
        }
        current.classList.add('is-closing');
        if (!reducedMotion()) await wait(motionDuration(style, '--mask-exit-duration', 250));
        if (version === generation) destroy();
      });
      return closing;
    },
    destroy
  };
}
