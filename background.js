import { createWeiboEngine } from "./shared/weibo-engine.js";
const { addAccount, refreshAllAccounts, markRead, updateRefreshInterval, updateContentRange, removeAccount, openWeiboLogin, checkWeiboLink, getState, scheduleRefreshAlarm, normalizePosts, cleanPostTitleText, getDownloadLinks, extractPostPics } = createWeiboEngine({ chrome, fetch: globalThis.fetch.bind(globalThis) });
const REFRESH_ALARM = "weibo-watcher-refresh";
chrome.runtime.onInstalled.addListener(async () => {
  const state = await getState();
  await scheduleRefreshAlarm(state.refreshIntervalHours, 1);
  await refreshAllAccounts().catch((error) => console.warn("PeeKO refresh failed:", error.message));
});

chrome.runtime.onStartup.addListener(async () => {
  const state = await getState();
  await scheduleRefreshAlarm(state.refreshIntervalHours);
  await refreshAllAccounts().catch((error) => console.warn("PeeKO refresh failed:", error.message));
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REFRESH_ALARM) {
    refreshAllAccounts().catch((error) => console.warn("PeeKO refresh failed:", error.message));
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "ADD_ACCOUNT") {
    addAccount(message.url)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "REFRESH_NOW") {
    refreshAllAccounts()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "MARK_READ") {
    markRead()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "UPDATE_REFRESH_INTERVAL") {
    updateRefreshInterval(message.hours)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "UPDATE_CONTENT_RANGE") {
    updateContentRange(message.days)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "REMOVE_ACCOUNT") {
    removeAccount(message.uid)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "OPEN_WEIBO_LOGIN") {
    openWeiboLogin()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "CHECK_WEIBO_LINK") {
    checkWeiboLink()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  return false;
});
