function positionIndicator(group) {
  const active = group.querySelector('button.is-active');
  const indicator = group.querySelector('.sliding-indicator');
  const width = active?.offsetWidth;
  if (!indicator || !width) return;
  const offset = `translateX(${active.offsetLeft}px)`;
  if (indicator.style.width !== `${width}px`) indicator.style.width = `${width}px`;
  if (indicator.style.transform !== offset) indicator.style.transform = offset;
  if (!indicator.hasAttribute('data-measured')) {
    // Commit the first position before enabling transitions.
    indicator.getBoundingClientRect();
    indicator.setAttribute('data-measured', '');
  }
}

export function createSlidingIndicators(root, { Observer = globalThis.ResizeObserver } = {}) {
  const observed = new Set();
  const observer = Observer ? new Observer(entries => {
    for (const group of new Set(entries.map(entry => entry.target.parentElement))) {
      if (group && root.contains(group)) positionIndicator(group);
    }
  }) : null;

  return {
    update() {
      for (const button of observed) {
        if (root.contains(button)) continue;
        observer.unobserve(button);
        observed.delete(button);
      }
      for (const group of root.querySelectorAll('.settings-options')) {
        if (observer) {
          for (const button of group.querySelectorAll('button')) {
            if (observed.has(button)) continue;
            observed.add(button);
            observer.observe(button);
          }
        }
        positionIndicator(group);
      }
    },
    destroy() { observer?.disconnect(); observed.clear(); }
  };
}
