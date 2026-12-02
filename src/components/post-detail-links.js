export function setDetailLink(overlay, label, url) {
  const button = overlay.querySelector('.post-detail-more');
  const entries = JSON.parse(button.dataset.sourceEntries);
  const entry = entries.find(([, name]) => name === label);
  if (!entry) return;
  entry[0] = url;
  button.dataset.sourceEntries = JSON.stringify(entries);
}
