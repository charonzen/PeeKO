// BooMO's frameLatest pattern: render only the most recent input per frame.
export function frameLatest(callback, { request = requestAnimationFrame, cancel = cancelAnimationFrame } = {}) {
  let frame, value;
  const schedule = next => {
    value = next;
    if (frame !== undefined) return;
    frame = request(() => { frame = undefined; callback(value); });
  };
  schedule.cancel = () => { if (frame !== undefined) cancel(frame); frame = undefined; };
  return schedule;
}
