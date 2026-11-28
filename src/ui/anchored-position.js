export function anchoredSpacing(style) {
  return {
    gap:parseFloat(style?.getPropertyValue('--anchored-gap')) || 0,
    insetInline:parseFloat(style?.getPropertyValue('--anchored-inset-inline')) || 0,
    insetBlock:parseFloat(style?.getPropertyValue('--anchored-inset-block')) || 0
  };
}

export function anchoredPosition(rect, surface, viewport, { gap, insetInline, insetBlock }, {
  preferAbove = true, align = 'center', constrainHeight = false
} = {}) {
  const width = surface.offsetWidth;
  const height = surface.offsetHeight;
  const above = rect.top - gap - insetBlock;
  const below = viewport.innerHeight - insetBlock - rect.bottom - gap;
  // Use the preferred side if it fits, otherwise put the surface where it has more room.
  const placeAbove = preferAbove ? above >= height || above >= below : below < height && above > below;
  const availableHeight = Math.max(0, placeAbove ? above : below);
  const placedHeight = constrainHeight ? Math.min(height, availableHeight) : height;
  let idealLeft = rect.left;
  if (align === 'end') idealLeft = rect.right - width;
  if (align === 'center') idealLeft += (rect.width - width) / 2;
  const idealTop = placeAbove ? rect.top - gap - placedHeight : rect.bottom + gap;
  return {
    left:Math.max(insetInline, Math.min(idealLeft, viewport.innerWidth - width - insetInline)),
    top:Math.max(insetBlock, Math.min(idealTop, viewport.innerHeight - placedHeight - insetBlock)),
    availableHeight
  };
}
