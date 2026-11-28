export function motionStyle(element) {
  return element?.ownerDocument?.defaultView?.getComputedStyle?.(element);
}

export function motionDuration(style, token, fallback) {
  const value = style?.getPropertyValue(token).trim();
  const duration = parseFloat(value);
  if (!Number.isFinite(duration)) return fallback;
  return value.endsWith('ms') ? duration : duration * 1000;
}
