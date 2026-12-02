export function createWorkspaceScroll(view) {
  let returnFrame;
  let returningWorkspace;
  let finishReturn;
  function stopReturn() {
    if (returnFrame !== undefined) view.cancelAnimationFrame(returnFrame);
    returnFrame = undefined;
    returningWorkspace = undefined;
    finishReturn?.();
    finishReturn = undefined;
  }

  function bind({ workspace, header, listen }) {
    const backToTop = header?.querySelector('#backToTop');
    const syncHeaderScroll = () => {
      if (!header || !workspace) return;
      const { scrollTop, clientHeight } = workspace;
      header.classList.toggle('is-scrolled', scrollTop > 0);
      workspace.classList.toggle('has-scroll-before', scrollTop > 0);
      const reachedThreshold = clientHeight > 0 && scrollTop >= clientHeight;
      backToTop?.toggleAttribute('inert', !reachedThreshold && returningWorkspace !== workspace);
    };
    if (returningWorkspace && returningWorkspace !== workspace) stopReturn();
    listen(workspace, 'wheel', stopReturn, { passive:true });
    listen(workspace, 'pointerdown', stopReturn);
    listen(backToTop, 'click', () => {
      stopReturn();
      if (view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        workspace.scrollTop = 0;
        return;
      }
      const distance = workspace.scrollTop;
      if (distance <= 0) return;
      const speed = 9; // CSS pixels per millisecond.
      const brakingDistance = 360;
      const glideDistance = 120;
      const accelerationMs = Math.min(60, 2 * Math.max(0, distance - brakingDistance) / speed);
      const glideSpeed = speed * .05;
      const brakingSlope = (speed - glideSpeed) / (brakingDistance - glideDistance);
      const accelerationDistance = speed * accelerationMs / 2;
      let startedAt;
      let previousTime;
      let remaining = distance;
      returningWorkspace = workspace;
      finishReturn = syncHeaderScroll;
      function step(time) {
        returnFrame = undefined;
        startedAt ??= time;
        previousTime ??= time;
        const elapsed = time - startedAt;
        let delta = time - previousTime;
        previousTime = time;
        if (delta === 0) {
          returnFrame = view.requestAnimationFrame(step);
          return;
        }
        if (elapsed <= accelerationMs) {
          remaining = distance - accelerationDistance * (elapsed / accelerationMs) ** 2;
        } else {
          if (elapsed - delta < accelerationMs) {
            remaining = distance - accelerationDistance;
            delta = elapsed - accelerationMs;
          }
          const cruiseTime = Math.max(0, remaining - brakingDistance) / speed;
          remaining -= speed * Math.min(delta, cruiseTime);
          if (delta > cruiseTime) {
            let brakingTime = delta - cruiseTime;
            if (remaining > glideDistance) {
              const currentSpeed = glideSpeed + brakingSlope * (remaining - glideDistance);
              const timeToGlide = Math.log(currentSpeed / glideSpeed) / brakingSlope;
              const stepTime = Math.min(timeToGlide, brakingTime);
              remaining -= currentSpeed * -Math.expm1(-brakingSlope * stepTime) / brakingSlope;
              brakingTime -= stepTime;
            }
            if (brakingTime > 0) {
              // The final glide starts at 5% of cruise speed and falls to zero at the top.
              const root = Math.max(0, Math.sqrt(remaining) - glideSpeed * brakingTime / (2 * Math.sqrt(glideDistance)));
              remaining = root ** 2;
            }
          }
        }
        workspace.scrollTop = remaining;
        if (remaining > 0) returnFrame = view.requestAnimationFrame(step);
        else stopReturn();
      }
      returnFrame = view.requestAnimationFrame(step);
    });
    listen(view, 'resize', syncHeaderScroll);
    syncHeaderScroll();
    listen(workspace, 'scroll', syncHeaderScroll, { passive:true });
  }

  return { bind, stop:stopReturn };
}
