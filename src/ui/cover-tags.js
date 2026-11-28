export function visibleCoverTagCount(widths, available, gap, overflowWidth) {
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1);
  if (total <= available) return widths.length;
  let occupied = overflowWidth;
  let count = 0;
  for (const width of widths) {
    occupied += width + gap;
    if (occupied > available) break;
    count++;
  }
  return count;
}

export function fitCoverTags(grid, readStyle) {
  const rows = [...grid.querySelectorAll('.download-tags')].map(row => {
    const available = row.getBoundingClientRect().width;
    if (!available) return null;
    const tags = [...row.querySelectorAll('.download-tag')];
    const overflow = row.querySelector('.download-overflow');
    const gap = parseFloat(readStyle(row).columnGap) || 0;
    const shown = visibleCoverTagCount(tags.map(tag => tag.getBoundingClientRect().width), available, gap, overflow.getBoundingClientRect().width);
    return { tags, overflow, shown };
  });
  for (const row of rows) {
    if (!row) continue;
    const { tags, overflow, shown } = row;
    tags.forEach((tag, index) => tag.toggleAttribute('data-tag-hidden', index >= shown));
    overflow.toggleAttribute('data-tag-hidden', shown === tags.length);
  }
}
