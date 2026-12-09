import { t } from '../services/language.js';
import { icon } from './icons.js';
import { iconButton } from './icon-button.js';

export function sidebar(state) {
  const toggle = iconButton({ id:'sidebarToggle', label:state.sidebarOpen ? t('收起侧边栏') : t('展开侧边栏'), glyph:'sidebar',
    className:'icon-button toolbar-circle sidebar-toggle', attributes:{ 'aria-expanded':String(state.sidebarOpen), 'aria-controls':'appSidebar' } });
  const nav = [["feed", "home", t("发现")], ["starred", "bookmark", t("收藏")], ["subscriptions", "users", t("订阅")]];
  return `<div id="sidebarSlot" class="sidebar-slot"><aside id="appSidebar" class="sidebar" aria-hidden="${!state.sidebarOpen}" ${state.sidebarOpen ? '' : 'inert'}>
    <div class="window-drag-region" data-tauri-drag-region="deep" aria-hidden="true"></div>
    <nav class="primary-nav">${nav.map(([route, glyph, label]) => `<button class="nav-item ${state.route === route ? "is-active" : ""}" data-route="${route}" aria-label="${label}" type="button">${icon(glyph)}<span>${label}</span></button>`).join("")}</nav>
    <div class="sidebar-bottom"><button class="nav-item ${state.route === "settings" ? "is-active" : ""}" data-route="settings" aria-label="${t('设置')}" type="button">${icon("settings")}<span>${t('设置')}</span></button></div>
  </aside>${toggle}</div>`;
}
