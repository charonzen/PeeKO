import { downloadSource, mergeWorks } from "./works.js";
import { invoke } from "@tauri-apps/api/core";
import { createWeiboEngine } from "../../shared/weibo-engine.js";

export function migrateLegacyState(state, now = new Date()) {
  if (!state.legacyPosts) return state;
  const accounts = new Map();
  const posts = [];
  let archived = 0;
  for (const post of state.legacyPosts) {
    const uid = post.url?.match(/^https:\/\/(?:www\.)?weibo.com\/(?:u\/)?(\d{5,})\//)?.[1]
      || ({ "远鉴的小跟班v": "1732580774", "華堅馮力士": "7316388300" })[post.author];
    if (!uid) { archived++; continue; }
    const match = post.date?.match(/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/);
    let createdAt = null;
    if (match) {
      createdAt = new Date(now.getFullYear(), +match[1] - 1, +match[2], +match[3], +match[4]);
      if (createdAt > now) createdAt.setFullYear(createdAt.getFullYear() - 1);
    }
    if (!createdAt || !Number.isFinite(createdAt.getTime())) { archived++; continue; }
    accounts.set(uid, { uid, screenName: post.author, profileUrl: `https://weibo.com/u/${uid}`, migrated: true });
    posts.push({ id: post.id, accountUid: uid, createdAt: createdAt.toISOString(), textHtml: post.title,
      pics: post.poster ? [{ url: post.poster }] : [], downloadLinks: post.downloadLinks || [], url: post.url,
      user: { uid, screenName: post.author }, migrated: true });
  }
  return { accounts: [...accounts.values()], posts, contentRangeDays: 60, refreshIntervalHours: 6,
    linkedWeiboAccount: null, lastRefreshAt: null, schemaVersion: 1,
    migrationNotice: `已迁移 ${accounts.size} 个账号和 ${posts.length} 条历史内容。${archived ? `${archived} 条无法确定来源的内容保留在旧数据库中。` : ""}请登录微博后刷新。` };
}

export function createDesktopWatcher({ call = invoke, onChange = () => {}, onAutomaticRefresh = () => {}, onProgress = () => {}, fetchStrategy = "web" } = {}) {
  let alarm = null;
  let wakeTimer = null;
  let nextDue = 0;
  let intervalMs = 0;
  const nativeFetch = async (url, options = {}) => {
    options.signal?.throwIfAborted();
    const result = await call("desktop_fetch", { url: String(url), headers: options.headers || {},
      credentials: options.credentials !== "omit", timeoutMs: options.signal ? 4500 : 15000 });
    options.signal?.throwIfAborted();
    return responseFrom(result);
  };
  const chrome = {
    storage: { local: {
      async get(defaults) { return { ...defaults, ...await call("read_watcher_state") }; },
      async set(value) { await call("write_watcher_state", { value }); onChange(value); },
    } },
    action: { async setBadgeText() {}, async setTitle() {}, async setBadgeBackgroundColor() {}, async setBadgeTextColor() {} },
    runtime: { lastError: null },
    cookies: { get({ url, name }, callback) { call("weibo_cookie", { url, name }).then(value => callback(value ? { value } : null), () => callback(null)); } },
    tabs: {
      async create() { await call("ensure_weibo_session", { show: true }); return { id: 1 }; },
      async query() { return [{ id: 1, url: "https://weibo.com/", active: false, status: "complete", discarded: false }]; },
    },
    scripting: { async executeScript({ args }) {
      const first = String(args[0]);
      const url = /^\d+$/.test(first) ? `https://weibo.com/u/${first}` : first;
      const result = await call("weibo_page_fetch", { url, headers: args[1]?.headers || {} });
      let payload = null;
      try { payload = JSON.parse(result.text); } catch { /* HTML profile fallback is handled by the shared collector. */ }
      return [{ result: { ok: result.status >= 200 && result.status < 300, status: result.status,
        text: result.text, payload, href: result.url, hasLoginCookie: true, hasXsrfToken: true,
        preview: result.text.slice(0, 120) } }];
    } },
    alarms: { async create(_name, { periodInMinutes }) {
      intervalMs = periodInMinutes * 60000;
      clearInterval(alarm);
      clearInterval(wakeTimer);
      nextDue = Date.now() + intervalMs;
      const tick = async () => {
        if (Date.now() < nextDue) return;
        const due = nextDue;
        const scheduled = Date.now() + intervalMs;
        nextDue = scheduled;
        if (await onAutomaticRefresh() === false && nextDue === scheduled) nextDue = due;
      };
      alarm = setInterval(tick, Math.min(intervalMs, 60000));
      // A resumed machine is checked on the next tick, rather than resetting the period.
      wakeTimer = null;
    } },
  };
  const engine = createWeiboEngine({ chrome, fetch: nativeFetch, fetchStrategy, signedInProfile:() => call("weibo_signed_in_profile"), decodeCommentImage:url => call("scan_comment_qr", { url }), onProgress, preserveDistinctPosts: true });
  return {
    engine,
    get nextRefreshAt() { return nextDue || null; },
    async initialize() {
      const original = await call("read_watcher_state");
      if (original.legacyPosts) await chrome.storage.local.set(migrateLegacyState(original));
      const state = await engine.getState();
      await engine.scheduleRefreshAlarm(state.refreshIntervalHours);
      if (state.lastRefreshAt) nextDue = new Date(state.lastRefreshAt).getTime() + intervalMs;
      await call("ensure_weibo_session", { show: false });
      return state;
    },
    markRefreshed() { nextDue = Date.now() + intervalMs; },
    dispose() { clearInterval(alarm); clearInterval(wakeTimer); },
  };
}

function responseFrom(result) {
  return { ok: result.status >= 200 && result.status < 300, status: result.status, url: result.url,
    headers: new Headers({ "content-type": result.contentType || "text/html", "content-length": String(new TextEncoder().encode(result.text).length) }),
    async text() { return result.text; }, async json() { return JSON.parse(result.text); } };
}

export function toDisplayPosts(rawState, engine) {
  const uids = new Set(rawState.accounts.map(account => String(account.uid)));
  const days = [30, 60, 90].includes(Number(rawState.contentRangeDays)) ? Number(rawState.contentRangeDays) : 30;
  const cutoff = Date.now() - days * 86400000;
  return mergeWorks(rawState.posts
    .filter(post => new Date(post.createdAt).getTime() >= cutoff)
    .filter(post => {
      const uid = String(post.accountUid);
      return uids.has(uid) && (!post.user?.uid || String(post.user.uid) === uid);
    })
    .flatMap(post => {
      const links = engine.getDownloadLinks(post);
      if (!links.length) return [];
      return [{ id: post.id, accountUid: post.accountUid, title: engine.cleanPostTitleText(post.textHtml, post.accountUid) || `微博 ${post.id}`,
        author: post.user?.screenName || `微博用户 ${post.accountUid}`, date: post.createdAt,
        source: downloadSource(links), poster: post.pics?.[0]?.url || "",
        originalUrl: post.url, textHtml: post.textHtml || "", downloadLinks: links }];
    }));
}
