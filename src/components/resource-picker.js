import { downloadSource } from "../services/works.js";
import { createPanelDialog, dialogHint } from "../ui/panel-dialog.js";
import { escapeHtml } from './html.js';

export function resourceOptions(post, originals = false) {
  const options = new Map();
  for (const source of post.sources || [post]) {
    const urls = originals ? [source.originalUrl || `https://weibo.com/u/${source.accountUid}`] : source.downloadLinks || [];
    for (const url of urls) {
      if (!/^https?:\/\//i.test(url)) continue;
      if (!options.has(url)) options.set(url, { url, labels: [] });
      const label = `${source.author} · ${source.title}`;
      if (!options.get(url).labels.includes(label)) options.get(url).labels.push(label);
    }
  }
  return [...options.values()];
}

export function createResourcePicker({ open, doc = document, root = doc.querySelector('#app') || doc.body, panel = createPanelDialog({ root, doc }) }) {
  const pick = (post, originals = false, provider) => {
    const options = resourceOptions(post, originals).filter(option => !provider || downloadSource([option.url]) === provider);
    pick.close();
    if (options.length === 1) return open(options[0].url);
    if (!options.length) return;
    const returnFocus = doc.activeElement?.closest?.('button') || root.querySelector('#searchToggle');
    panel.open(`<div class="panel-overlay"><div class="ui-mask-layer" aria-hidden="true"></div><div class="ui-centered-dialog ui-panel-dialog" role="dialog" aria-modal="false" aria-labelledby="resourcePickerTitle"><div class="ui-panel-card ui-dialog-content resource-picker"><header class="ui-panel-header"><h2 id="resourcePickerTitle">${originals ? '微博来源' : '下载链接'}</h2></header><p class="resource-title">${escapeHtml(post.title)}</p><div class="resource-options ui-scroll-edge-fades">${options.map((option, index) => `<button type="button" data-option="${index}"><strong>${originals ? '微博' : downloadSource([option.url])} ${index + 1}</strong><span>${escapeHtml(option.labels.join('；'))}</span><small>${escapeHtml(option.url)}</small></button>`).join('')}</div></div>${dialogHint}</div></div>`, { focus:'[data-option="0"]', returnFocus, onDismiss:() => panel.close() });
    panel.element.addEventListener('click', event => {
      const option = event.target.closest('[data-option]');
      if (option) open(options[Number(option.dataset.option)].url);
    });
  };
  pick.close = () => panel.destroy({ focus:false });
  pick.sync = () => panel.sync();
  return pick;
}
