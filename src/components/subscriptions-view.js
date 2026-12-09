import { t } from '../services/language.js';
import { emptyState } from "./empty-state.js";
import { escapeHtml } from './html.js';
import { icon } from './icons.js';
import { actionButton, settingsProfileLink } from './settings-controls.js';

export function subscriptionsContent(state) {
  if (!state.accounts.length) return emptyState({
    title:t('暂无订阅'), className:'subscription-empty',
    description:t('导入示例列表，或添加你关注的微博账号'),
    action:{ id:'importExampleSubscriptions', label:t('导入示例订阅'), primary:true },
  });
  const accounts = state.accounts.map(account => `<div id="subscription-${escapeHtml(account.uid)}" class="settings-row account-row"><div class="account-identity"><div class="account-avatar" aria-hidden="true">${escapeHtml((account.screenName || account.uid).slice(0, 1))}${account.avatar ? `<img class="poster-image" data-poster-url="${escapeHtml(account.avatar)}" alt="" decoding="async" />` : ''}</div><div class="account-details settings-row-copy"><strong>${escapeHtml(account.screenName || `${t('微博用户')} ${account.uid}`)}</strong><p>${settingsProfileLink({ text:`weibo.com/u/${account.uid}`, url:`https://weibo.com/u/${account.uid}` })}</p></div></div><button class="icon-button toolbar-circle account-remove" data-remove-account="${escapeHtml(account.uid)}" type="button" data-tooltip="${t('删除')} ${escapeHtml(account.screenName || account.uid)}" aria-label="${t('删除')} ${escapeHtml(account.screenName || account.uid)}">${icon('trash')}</button></div>`).join('');
  const login = !(state.linkedAccount?.linked && state.linkedAccount?.accessReady)
    ? `<div class="subscription-login"><p>${t('登录微博后即可同步订阅内容')}</p>${actionButton({ id:'loginWeiboButton', label:t(state.linkedAccount?.checkedAt ? '继续登录' : '登录微博'), primary:true })}</div>`
    : '';
  return `${login}<div class="settings-section subscription-accounts" aria-label="${t('订阅账号')}">${accounts}</div>`;
}
