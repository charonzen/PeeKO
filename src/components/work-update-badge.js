import { t } from '../services/language.js';
export function workUpdateBadge(notice) {
  return notice ? `<span class="work-update-badge">${notice === 'new' ? t('新收录') : t('有更新')}</span>` : '';
}
