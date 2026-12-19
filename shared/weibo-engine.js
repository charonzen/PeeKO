export function createWeiboEngine({ chrome, fetch, fetchStrategy = "mobile", signedInProfile, decodeCommentImage, onProgress = () => {}, preserveDistinctPosts = false }) {
const REFRESH_ALARM = "weibo-watcher-refresh";
const DEFAULT_REFRESH_INTERVAL_HOURS = 6;
const REFRESH_INTERVAL_OPTIONS = new Set([3, 6, 12, 24]);
const DEFAULT_CONTENT_RANGE_DAYS = 30;
const CONTENT_RANGE_OPTIONS = new Set([30, 60, 90]);
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_FETCH_PAGES = 30;
const MAX_QUARK_PAGE_LINKS = 4;
const QUARK_PAGE_TIMEOUT_MS = 4500;
const COMMENT_PAGE_LIMIT = 5;
const COMMENT_REPLY_ROOT_LIMIT = 12;
const COMMENT_REPLY_PAGE_LIMIT = 2;
const POST_ENRICHMENT_RETRY_MS = 6 * 60 * 60 * 1000;
const MID_AGE_ENRICHMENT_RETRY_MS = 24 * 60 * 60 * 1000;
const OLD_POST_ENRICHMENT_RETRY_MS = 7 * DAY_MS;
const POST_ENRICHMENT_CONCURRENCY = 4;
const ACCOUNT_REFRESH_CONCURRENCY = 2;
const POST_ENRICHMENT_VERSION = decodeCommentImage ? 13 : 9;
const COMMENT_QR_IMAGE_LIMIT = 6;
// Only changes to timeline pagination require a full account backfill.
const POST_COLLECTION_VERSION = 3;
const CACHED_RECHECKS_PER_ACCOUNT = 2;
const DEDUPE_TITLE_LENGTH = 4;
const BRACKET_TITLE_ACCOUNT_UID = "7316388300";
const PREFERRED_DUPLICATE_ACCOUNT_UID = "1732580774";
const MAX_EXTERNAL_PAGE_BYTES = 1_000_000;
const WEIBO_BOOTSTRAP_URL = "https://weibo.com/";
const WEIBO_DIRECT_WARMUP_TTL_MS = 30_000;
let activeRefresh = null;
let activeEnrichmentCount = 0;
const enrichmentWaiters = [];
let directWeiboWarmupPromise = null;
let lastDirectWeiboWarmupAt = 0;

async function addAccount(inputUrl) {
  onProgress({ stage: "checking" });
  await ensureWeiboLinked();
  onProgress({ stage: "resolving" });
  const account = await resolveAccount(inputUrl);
  onProgress({ stage: "profile", ...account });
  const state = await getState();
  const existing = state.accounts.find((item) => item.uid === account.uid);
  const existingPostMap = new Map(state.posts.filter(post => String(post.accountUid) === String(account.uid)).map(post => [String(post.id), post]));
  onProgress({ stage: "fetching", uid: account.uid, page: 1 });
  const result = await fetchOriginalPosts(account.uid, collectionContext(existingPostMap, [...state.accounts, account]), state.contentRangeDays, existing?.lastContainerid || "", true);
  onProgress({ stage: "saving", uid: account.uid, completed: result.posts.length });
  const posts = result.posts;
  const nextAccount = {
    ...existing,
    ...account,
    screenName: posts[0]?.user?.screenName || account.screenName || existing?.screenName,
    avatar: posts[0]?.user?.avatar || account.avatar || existing?.avatar,
    followedAt: existing?.followedAt || Date.now(),
    lastContainerid: result.containerid || existing?.lastContainerid || "",
    lastFetchedAt: result.mblogs > 0 ? Date.now() : existing?.lastFetchedAt,
    collectionVersion: result.mblogs > 0 && !result.error ? POST_COLLECTION_VERSION : existing?.collectionVersion
  };

  const latestState = await getState();
  const latestExisting = latestState.accounts.find((item) => String(item.uid) === String(account.uid));
  const mergedAccount = { ...latestExisting, ...nextAccount };
  const nextAccounts = latestExisting
    ? latestState.accounts.map((item) => (String(item.uid) === String(account.uid) ? mergedAccount : item))
    : [...latestState.accounts, mergedAccount];
  const activeAccountUids = new Set(nextAccounts.map((account) => String(account.uid)));
  const mergedPosts = new Map(latestState.posts.map((post) => [String(post.id), post]));
  for (const post of posts) {
    mergedPosts.set(String(post.id), post);
  }

  const nextState = {
    ...latestState,
    accounts: nextAccounts,
    posts: normalizePosts(
      [...mergedPosts.values()].filter((post) => activeAccountUids.has(String(post.accountUid))).map(post => retainCommentAuthors(post, activeAccountUids)),
      latestState.contentRangeDays
    ),
    lastRefreshAt: result.mblogs > 0 ? Date.now() : latestState.lastRefreshAt
  };

  await saveState(nextState);
  await updateBadge(nextState);
  return { account: mergedAccount, posts: nextState.posts, diagnostics: result };
}

async function refreshAllAccounts() {
  if (activeRefresh) return activeRefresh;

  activeRefresh = performRefreshAllAccounts();
  try {
    return await activeRefresh;
  } finally {
    activeRefresh = null;
  }
}

async function performRefreshAllAccounts() {
  const state = await getState();
  ensureWeiboLinkedState(state);
  if (state.accounts.length === 0) {
    await updateBadge(state);
    return { added: 0, checked: 0 };
  }

  const existingIds = new Set(state.posts.map((post) => String(post.id)));
  const existingVisibleIds = new Set(
    state.posts.filter(hasDownloadLink).map((post) => String(post.id))
  );
  const postMap = new Map(state.posts.map((post) => [String(post.id), post]));
  const context = collectionContext(postMap, state.accounts);
  const accounts = [];
  const diagnostics = [];
  let completedAccounts = 0;
  onProgress({ stage: "refresh-start", totalAccounts: state.accounts.length });

  const accountResults = await mapWithConcurrency(
    state.accounts,
    ACCOUNT_REFRESH_CONCURRENCY,
    async (account) => {
      onProgress({ uid: account.uid, screenName: account.screenName || account.uid });
      const startedAt = Date.now();
      try {
        const result = await fetchOriginalPosts(
          account.uid,
          context,
          state.contentRangeDays,
          account.lastContainerid,
          Number(account.collectionVersion || 0) < POST_COLLECTION_VERSION
        );
        return { account, result, durationMs: Date.now() - startedAt };
      } catch (error) {
        return { account, error, durationMs: Date.now() - startedAt };
      } finally {
        completedAccounts++;
        onProgress({ stage: "account-complete", uid: account.uid, completedAccounts });
      }
    }
  );

  for (const { account, result, error, durationMs } of accountResults) {
    if (error) {
      diagnostics.push({
        uid: String(account.uid),
        containerid: account.lastContainerid || "",
        tried: [],
        pages: 0,
        cards: 0,
        mblogs: 0,
        dated: 0,
        recent: 0,
        original: 0,
        durationMs,
        error: error.message || "刷新失败"
      });
      accounts.push(account);
      continue;
    }
    const posts = result.posts;
    diagnostics.push({
      uid: String(account.uid),
      containerid: result.containerid,
      tried: result.tried,
      pages: result.pages,
      cards: result.cards,
      mblogs: result.mblogs,
      dated: result.dated,
      recent: result.recent,
      original: posts.length,
      error: result.error || "",
      durationMs
    });

    for (const post of posts) {
      const postId = String(post.id);
      const existingPost = postMap.get(postId);
      if (!existingIds.has(postId) || (!hasDownloadLink(existingPost) && hasDownloadLink(post))) {
        post.isUnread = true;
      }
      postMap.set(postId, { ...existingPost, ...post });
    }

    accounts.push({
      ...account,
      screenName: posts[0]?.user?.screenName || account.screenName,
      avatar: posts[0]?.user?.avatar || account.avatar,
      lastContainerid: result.containerid || account.lastContainerid || "",
      lastFetchedAt: result.mblogs > 0 ? Date.now() : account.lastFetchedAt,
      collectionVersion: result.mblogs > 0 && !result.error ? POST_COLLECTION_VERSION : account.collectionVersion
    });
  }

  const latestState = await getState();
  const refreshedAccounts = new Map(accounts.map((account) => [String(account.uid), account]));
  const nextAccounts = latestState.accounts.map((account) => ({
    ...account,
    ...(refreshedAccounts.get(String(account.uid)) || {})
  }));
  const activeAccountUids = new Set(nextAccounts.map((account) => String(account.uid)));
  const hasSuccessfulFetch = diagnostics.some((item) => item.mblogs > 0 && !item.error);
  const mergedPosts = new Map(latestState.posts.map((post) => [String(post.id), post]));
  for (const post of postMap.values()) {
    if (activeAccountUids.has(String(post.accountUid))) {
      mergedPosts.set(String(post.id), post);
    }
  }

  const nextState = {
    ...latestState,
    accounts: nextAccounts,
    lastRefreshDiagnostics: diagnostics,
    posts: normalizePosts(
      [...mergedPosts.values()].filter((post) => activeAccountUids.has(String(post.accountUid))).map(post => retainCommentAuthors(post, activeAccountUids)),
      latestState.contentRangeDays
    ),
    lastRefreshAt: hasSuccessfulFetch ? Date.now() : latestState.lastRefreshAt
  };

  await saveState(nextState);
  await updateBadge(nextState);
  const added = nextState.posts.filter((post) => (
    post.isUnread
    && hasDownloadLink(post)
    && !existingVisibleIds.has(String(post.id))
  )).length;
  return { added, checked: nextAccounts.length, diagnostics };
}

async function markRead() {
  await chrome.action.setBadgeText({ text: "" });
  await chrome.action.setTitle({ title: "ChecKO" });
  const state = await getState();
  const nextState = {
    ...state,
    posts: state.posts.map((post) => ({ ...post, isUnread: false }))
  };
  await saveState(nextState);
  await updateBadge(nextState);
}

async function updateRefreshInterval(hoursValue) {
  const hours = Number(hoursValue);
  if (!REFRESH_INTERVAL_OPTIONS.has(hours)) {
    throw new Error("自动刷新周期只能选择 3、6、12 或 24 小时。");
  }

  const state = await getState();
  const nextState = {
    ...state,
    refreshIntervalHours: hours
  };
  await saveState(nextState);
  await scheduleRefreshAlarm(hours);
  return { refreshIntervalHours: hours };
}

async function updateContentRange(daysValue) {
  const days = Number(daysValue);
  if (!CONTENT_RANGE_OPTIONS.has(days)) {
    throw new Error("更新内容时间范围只能选择 30、60 或 90 天。");
  }

  const state = await getState();
  const nextState = {
    ...state,
    contentRangeDays: days,
    accounts: days > state.contentRangeDays ? state.accounts.map(account => ({ ...account, collectionVersion: 0 })) : state.accounts,
    posts: normalizePosts(state.posts, days)
  };
  await saveState(nextState);
  await updateBadge(nextState);
  return { contentRangeDays: days };
}

async function removeAccount(uidValue) {
  const uid = String(uidValue || "");
  if (!uid) throw new Error("没有找到要删除的账号。");

  const state = await getState();
  const accounts = state.accounts.filter((account) => String(account.uid) !== uid);
  const active = new Set(accounts.map(account => String(account.uid)));
  const nextState = {
    ...state,
    accounts,
    posts: state.posts.filter((post) => String(post.accountUid) !== uid).map(post => retainCommentAuthors(post, active))
  };
  await saveState(nextState);
  await updateBadge(nextState);
  return {
    accounts: nextState.accounts,
    posts: nextState.posts
  };
}

async function openWeiboLogin() {
  const tab = await chrome.tabs.create({
    active: true,
    url: "https://weibo.com/"
  });
  const state = await getState();
  await saveState({
    ...state,
    linkedWeiboAccount: {
      ...(state.linkedWeiboAccount || {}),
      linked: Boolean(state.linkedWeiboAccount?.linked),
      loginOpenedAt: Date.now()
    }
  });
  return { tabId: tab.id };
}

async function unlinkWeibo() {
  const state = await getState();
  await saveState({ ...state, linkedWeiboAccount: null });
}

async function checkWeiboLink() {
  return await checkWeiboLinkState();
}

async function readSignedInWeiboProfile() {
  try {
    const identity = await signedInProfile?.();
    if (identity?.uid) {
      if (identity.screenName) return identity;
      const profile = await resolveAccountFromProfileApi(identity.uid);
      return { uid:identity.uid, screenName:profile.screenName };
    }
  } catch (_error) { /* Fall back to the session configuration endpoint. */ }
  try {
    const config = await fetchWeiboAjaxJsonInTab("https://weibo.com/ajax/config/get_config", "");
    const user = config?.data?.user;
    const uid = String(user?.idstr || user?.id || config?.data?.uid || config?.data?.user_id || "");
    if (/^\d+$/.test(uid)) {
      if (user?.screen_name) return { uid, screenName:user.screen_name };
      const profile = await resolveAccountFromProfileApi(uid);
      return { uid, screenName:profile.screenName };
    }
  } catch (_error) { /* The mobile session may still expose the signed-in UID. */ }
  try {
    const config = await fetchJson("https://m.weibo.cn/api/config", { signal:AbortSignal.timeout(4500) });
    const uid = String(config?.data?.uid || "");
    if (/^\d+$/.test(uid)) {
      const profile = await resolveAccountFromProfileApi(uid);
      return { uid, screenName:profile.screenName };
    }
  } catch (_error) { /* A profile hiccup does not invalidate the login session. */ }
  return null;
}

async function checkWeiboLinkState() {
  const state = await getState();
  const loginCookie = await getWeiboCookieValue("SUB");
  const xsrfToken = await getWeiboCookieValue("XSRF-TOKEN");
  const previousAccount = state.linkedWeiboAccount || {};
  const profile = loginCookie && fetchStrategy === "web" ? readSignedInWeiboProfile() : null;
  let account = {
    linked: Boolean(loginCookie),
    uid: previousAccount.uid || "",
    screenName: previousAccount.screenName || "",
    avatar: previousAccount.avatar || "",
    hasLoginCookie: Boolean(loginCookie),
    hasXsrfToken: Boolean(xsrfToken),
    accessReady: false,
    accessError: "",
    checkedAt: Date.now()
  };

  if (loginCookie) {
    try {
      const probeUid = String(state.accounts[0]?.uid || (await profile)?.uid || "");
      if (probeUid) {
        await probeWeiboAccessDirect(probeUid);
      } else if (fetchStrategy === "web" || !await warmWeiboSessionDirect()) {
        throw new Error("尚未验证微博登录");
      }
      account = {
        ...account,
        accessReady: true
      };
    } catch (error) {
      account.accessError = error.message || "微博后台连接暂不可用";
      // Cookie presence is enough to mark the browser account as linked.
    }
  }

  const identity = await profile;
  if (identity) {
    account.screenName = identity.screenName || (identity.uid === account.uid ? account.screenName : "");
    account.uid = identity.uid;
  }
  const nextState = {
    ...state,
    linkedWeiboAccount: account
  };
  await saveState(nextState);
  return account;
}

async function probeWeiboAccessDirect(uid) {
  const url = `https://weibo.com/ajax/statuses/mymblog?uid=${encodeURIComponent(uid)}&page=1&feature=0`;
  const xsrfToken = await getWeiboCookieValue("XSRF-TOKEN");
  const headers = {
    "accept": "application/json, text/plain, */*",
    "client-version": "v2.47.66",
    "x-requested-with": "XMLHttpRequest"
  };
  if (xsrfToken) headers["x-xsrf-token"] = decodeURIComponent(xsrfToken);

  const request = () => fetchJson(url, {
    headers,
    referrer: `https://weibo.com/u/${uid}`,
    referrerPolicy: "no-referrer-when-downgrade"
  });

  let payload;
  try {
    payload = await request();
  } catch (firstError) {
    if (!await warmWeiboSessionDirect()) throw firstError;
    payload = await request();
  }
  if (isRejectedWeiboPayload(payload)) {
    throw new Error(payload?.message || payload?.msg || "微博接口拒绝访问");
  }
  return true;
}

async function ensureWeiboLinked() {
  ensureWeiboLinkedState(await getState());
}

function ensureWeiboLinkedState(state) {
  if (!state.linkedWeiboAccount?.linked) {
    throw new Error("请先在设置里关联微博账号，再刷新或添加订阅。");
  }
}

async function scheduleRefreshAlarm(hoursValue, delayInMinutes) {
  const hours = REFRESH_INTERVAL_OPTIONS.has(Number(hoursValue))
    ? Number(hoursValue)
    : DEFAULT_REFRESH_INTERVAL_HOURS;
  const periodInMinutes = hours * 60;
  await chrome.alarms.create(REFRESH_ALARM, {
    periodInMinutes,
    delayInMinutes: delayInMinutes ?? periodInMinutes
  });
}

async function resolveAccount(inputUrl) {
  const url = normalizeWeiboUrl(inputUrl);
  const directUid = extractUid(url);

  if (directUid) {
    try {
      return await resolveAccountFromProfileApi(directUid);
    } catch (_error) {
      return { uid: directUid, profileUrl: url };
    }
  }

  const address = new URL(url);
  const alias = address.pathname.match(/^\/([a-z][a-z0-9_-]*)\/?$/i)?.[1];
  if (fetchStrategy === "web" && /^(?:www\.)?weibo\.com$/.test(address.hostname) && alias) {
    try {
      const endpoint = new URL("https://weibo.com/ajax/profile/info");
      endpoint.searchParams.set("custom", alias);
      const payload = await fetchWeiboAjaxJson(endpoint.href, "");
      const user = payload?.data?.user;
      const uid = String(user?.idstr || user?.id || "");
      if (/^\d{5,}$/.test(uid)) return {
        uid,
        profileUrl: `https://weibo.com/u/${uid}`,
        screenName: user.screen_name || "",
        avatar: normalizeImageUrl(user.avatar_hd || user.avatar_large || user.profile_image_url || "")
      };
    } catch (_error) { /* Some aliases can only be resolved from the homepage. */ }
  }

  return await resolveAccountFromPage(url);
}

async function resolveAccountFromPage(url) {
  const response = await fetch(url, { credentials: "include", redirect: "follow" });
  if (!response.ok) {
    throw new Error("无法打开这个微博账号地址，请检查链接是否正确。");
  }
  const html = await response.text();
  const redirectedProfile = response.url && new URL(response.url);
  const redirectedUid = redirectedProfile && /^(?:(?:www\.)?weibo\.com|m\.weibo\.cn)$/.test(redirectedProfile.hostname)
    ? extractUid(redirectedProfile.href) : null;
  const uid = redirectedUid || html.match(/\$CONFIG\[['"]oid['"]\]\s*=\s*['"](\d+)['"]/)?.[1]
    || html.match(/"profileInfo"\s*:\s*\{[^}]*"id"\s*:\s*"(\d+)"/)?.[1]
    || html.match(/"user"\s*:\s*\{[^}]*"id"\s*:\s*(\d+)/)?.[1];

  if (!uid) {
    throw new Error("没有识别出账号 ID。建议输入 https://weibo.com/u/数字ID 或 https://m.weibo.cn/u/数字ID。");
  }

  return { uid, profileUrl: response.url || url };
}

async function resolveAccountFromProfileApi(uid) {
  if (fetchStrategy === "web") {
    try {
      const payload = await fetchWeiboAjaxJson(`https://weibo.com/ajax/profile/info?uid=${uid}`, uid);
      const user = payload?.data?.user;
      if (user?.id || user?.idstr) return {
        uid: String(user.idstr || user.id),
        screenName: user.screen_name || "",
        avatar: normalizeImageUrl(user.avatar_hd || user.avatar_large || user.profile_image_url || ""),
        profileUrl: `https://weibo.com/u/${uid}`
      };
    } catch (_error) { /* The mobile profile endpoint remains a fallback. */ }
  }
  const payload = await fetchJson(`https://m.weibo.cn/api/container/getIndex?type=uid&value=${uid}`);
  const user = payload?.data?.userInfo || payload?.data?.user || payload?.data?.profileInfo;
  const resolvedUid = String(user?.id || user?.idstr || uid);
  return {
    uid: resolvedUid,
    screenName: user?.screen_name || user?.screenName || "",
    avatar: normalizeImageUrl(user?.avatar_hd || user?.profile_image_url || ""),
    profileUrl: `https://m.weibo.cn/u/${resolvedUid}`
  };
}

function collectionContext(posts, accounts) {
  const subscribers = new Set(accounts.map(account => String(account.uid)));
  return { posts, subscribers, rechecks: new Map(), subscriptionKey: [...subscribers].sort().join(",") };
}

async function fetchOriginalPosts(
  uid,
  context,
  rangeDays = DEFAULT_CONTENT_RANGE_DAYS,
  preferredContainerid = "",
  forceBackfill = false
) {
  const preferredContainer = preferredContainerid === "ajax-mymblog" ? "" : preferredContainerid;
  const cutoff = Date.now() - normalizeContentRangeDays(rangeDays) * DAY_MS;
  if (fetchStrategy === "web") {
    const attempt = await fetchPostsFromWebAjax(uid, cutoff, context, forceBackfill);
    return { ...attempt, containerid: "ajax-mymblog", tried: [{ containerid: "ajax-mymblog", ...attempt, posts: undefined, original: attempt.posts.length }] };
  }
  const posts = [];
  const diagnostics = {
    containerid: "",
    tried: [],
    pages: 0,
    cards: 0,
    mblogs: 0,
    dated: 0,
    recent: 0,
    error: ""
  };
  const containerIds = await resolveWeiboContainerIds(uid, preferredContainer);

  for (const containerid of containerIds) {
    const attempt = await fetchPostsFromContainer(uid, containerid, cutoff, context, forceBackfill);
    diagnostics.tried.push({
      containerid,
      pages: attempt.pages,
      cards: attempt.cards,
      mblogs: attempt.mblogs,
      recent: attempt.recent,
      original: attempt.posts.length,
      error: attempt.error || "",
      response: attempt.response || ""
    });

    if (isRejectedAttempt(attempt)) break;
    if (attempt.cards === 0 && attempt.mblogs === 0) {
      continue;
    }

    diagnostics.containerid = containerid;
    diagnostics.pages = attempt.pages;
    diagnostics.cards = attempt.cards;
    diagnostics.mblogs = attempt.mblogs;
    diagnostics.dated = attempt.dated;
    diagnostics.recent = attempt.recent;
    posts.push(...attempt.posts);
    break;
  }

  if (posts.length === 0) {
    const attempt = await fetchPostsFromWebProfileHtml(uid, cutoff, context);
    diagnostics.tried.push({
      containerid: "web-profile-html",
      pages: attempt.pages,
      cards: attempt.cards,
      mblogs: attempt.mblogs,
      recent: attempt.recent,
      original: attempt.posts.length,
      error: attempt.error || "",
      response: attempt.response || ""
    });

    if (attempt.posts.length > 0) {
      diagnostics.containerid = "web-profile-html";
      diagnostics.pages = attempt.pages;
      diagnostics.cards = attempt.cards;
      diagnostics.mblogs = attempt.mblogs;
      diagnostics.dated = attempt.dated;
      diagnostics.recent = attempt.recent;
      posts.push(...attempt.posts);
      return { posts, ...diagnostics };
    }
  }

  if (posts.length === 0) {
    const attempt = await fetchPostsFromWebAjax(uid, cutoff, context, forceBackfill);
    diagnostics.tried.push({
      containerid: "ajax-mymblog",
      pages: attempt.pages,
      cards: attempt.cards,
      mblogs: attempt.mblogs,
      recent: attempt.recent,
      original: attempt.posts.length,
      error: attempt.error || "",
      response: attempt.response || ""
    });

    if (attempt.mblogs > 0) {
      diagnostics.containerid = "ajax-mymblog";
      diagnostics.pages = attempt.pages;
      diagnostics.cards = attempt.cards;
      diagnostics.mblogs = attempt.mblogs;
      diagnostics.dated = attempt.dated;
      diagnostics.recent = attempt.recent;
      posts.push(...attempt.posts);
    }
  }

  return { posts, ...diagnostics };
}

async function fetchPostsFromWebProfileHtml(uid, cutoff, context) {
  const posts = [];
  const diagnostics = {
    pages: 0,
    cards: 0,
    mblogs: 0,
    dated: 0,
    recent: 0,
    error: "",
    response: ""
  };

  let html = "";
  try {
    html = await fetchWeiboProfileHtmlInTab(uid);
  } catch (error) {
    diagnostics.error = error.message;
    return { posts, ...diagnostics };
  }

  const mblogs = collectMblogsFromHtml(html);
  diagnostics.pages = 1;
  diagnostics.cards = mblogs.length;
  diagnostics.mblogs = mblogs.length;
  diagnostics.response = `html=${html.length};mblogs=${mblogs.length}`;

  const originalMblogs = [];
  for (const mblog of mblogs) {
    const createdAt = parseWeiboDate(mblog.created_at);
    if (!createdAt) continue;
    diagnostics.dated += 1;
    if (createdAt.getTime() >= cutoff) {
      diagnostics.recent += 1;
    }

    if (isOriginalByAccount(mblog, uid) && createdAt.getTime() >= cutoff) {
      originalMblogs.push({ mblog, createdAt });
    }
  }

  posts.push(...await enrichPage(uid, originalMblogs, context, 1, posts.length));

  return { posts, ...diagnostics };
}

async function resolveWeiboContainerIds(uid, preferredContainerid = "") {
  const candidates = preferredContainerid && preferredContainerid !== "ajax-mymblog" ? [preferredContainerid] : [];

  if (!preferredContainerid) {
    try {
      const payload = await fetchJson(`https://m.weibo.cn/api/container/getIndex?type=uid&value=${uid}`);
      const tabs = payload?.data?.tabsInfo?.tabs || [];
      for (const tab of tabs) {
        const title = String(tab.title || tab.tabKey || tab.tab_type || "");
        if (tab.containerid && /微博|weibo/i.test(title)) {
          candidates.push(String(tab.containerid));
        }
      }
      candidates.push(...collectContainerIds(payload));
    } catch (_error) {
      // Fall back to known container ids below.
    }
  }

  candidates.push(`107603${uid}`, `230413${uid}`);
  candidates.push(
    `230413${uid}_-_WEIBO_SECOND_PROFILE_WEIBO`,
    `230413${uid}_-_WEIBO_SECOND_PROFILE_MORE_WEIBO`,
    `100505${uid}_-_WEIBO_SECOND_PROFILE_WEIBO`,
    `100505${uid}`
  );
  const uniqueCandidates = [...new Set(candidates.filter(Boolean))]
    .sort((a, b) => scoreContainerId(b, uid) - scoreContainerId(a, uid));
  if (preferredContainerid) {
    const preferredIndex = uniqueCandidates.indexOf(preferredContainerid);
    if (preferredIndex > 0) {
      uniqueCandidates.splice(preferredIndex, 1);
      uniqueCandidates.unshift(preferredContainerid);
    }
  }
  return uniqueCandidates.length > 0 ? uniqueCandidates : [`107603${uid}`, `230413${uid}`];
}

function collectContainerIds(value) {
  const ids = [];
  const stack = [value];

  while (stack.length > 0) {
    const item = stack.pop();
    if (!item || typeof item !== "object") continue;

    for (const [key, child] of Object.entries(item)) {
      if (/containerid/i.test(key) && typeof child === "string" && child.length > 6) {
        ids.push(child);
      } else if (child && typeof child === "object") {
        stack.push(child);
      }
    }
  }

  return ids;
}

function scoreContainerId(containerid, uid) {
  let score = 0;
  if (containerid.includes(uid)) score += 4;
  if (/107603/.test(containerid)) score += 3;
  if (/230413/.test(containerid)) score += 2;
  if (/SECOND_PROFILE_WEIBO/i.test(containerid)) score += 5;
  if (/WEIBO/i.test(containerid)) score += 3;
  if (/_-_/.test(containerid)) score += 1;
  return score;
}

async function fetchPostsFromContainer(uid, containerid, cutoff, context, forceBackfill = false) {
  const posts = [];
  const diagnostics = {
    pages: 0,
    cards: 0,
    mblogs: 0,
    dated: 0,
    recent: 0,
    error: "",
    response: ""
  };
  let page = 1;

  while (page <= MAX_FETCH_PAGES) {
    onProgress({ stage: "fetching", uid, page, completed: posts.length });
    const payload = await fetchContainerPage(uid, containerid, page);
    if (payload?.error) {
      diagnostics.error = payload.error;
      break;
    }
    if (payload?.summary) {
      diagnostics.response = payload.summary;
    }
    const cards = payload?.data?.cards || [];
    if (cards.length === 0) break;
    diagnostics.pages += 1;
    diagnostics.cards += cards.length;

    const mblogs = collectMblogs(cards);
    diagnostics.mblogs += mblogs.length;
    let hasRecentCardOnPage = false;
    let hasDatedCardOnPage = false;
    let originalRecentCount = 0;
    let newOriginalCount = 0;
    const originalMblogs = [];

    for (const mblog of mblogs) {
      const createdAt = parseWeiboDate(mblog.created_at);
      if (!createdAt) continue;
      diagnostics.dated += 1;
      hasDatedCardOnPage = true;
      if (createdAt.getTime() >= cutoff) {
        hasRecentCardOnPage = true;
        diagnostics.recent += 1;
      }

      if (isOriginalByAccount(mblog, uid) && createdAt.getTime() >= cutoff) {
        originalRecentCount += 1;
        if (!context.posts.has(String(mblog.id || mblog.mid))) {
          newOriginalCount += 1;
        }
        originalMblogs.push({ mblog, createdAt });
      }
    }

    posts.push(...await enrichPage(uid, originalMblogs, context, page, posts.length));

    if (!forceBackfill && originalRecentCount > 0 && newOriginalCount === 0) break;
    if (hasDatedCardOnPage && !hasRecentCardOnPage) break;
    page += 1;
  }

  return { posts, ...diagnostics };
}

async function fetchContainerPage(uid, containerid, page) {
  const endpoints = [
    `https://m.weibo.cn/api/container/getIndex?type=uid&value=${uid}&containerid=${encodeURIComponent(containerid)}&page=${page}`,
    `https://m.weibo.cn/api/container/getIndex?containerid=${encodeURIComponent(containerid)}&page=${page}`
  ];
  const headers = {
    "accept": "application/json, text/plain, */*",
    "mweibo-pwa": "1",
    "x-requested-with": "XMLHttpRequest"
  };

  let lastPayload = null;
  for (const endpoint of endpoints) {
    try {
      const payload = await fetchWeiboJsonWithPageContext(endpoint, uid, {
        headers,
        referrer: `https://m.weibo.cn/u/${uid}`
      });
      payload.summary = summarizeWeiboPayload(payload);
      lastPayload = payload;
      if (isRejectedWeiboPayload(payload)) {
        return {
          error: payload.summary || "微博移动端接口拒绝访问。",
          summary: payload.summary || ""
        };
      }
      const cards = payload?.data?.cards || [];
      if (cards.length > 0) return payload;
    } catch (error) {
      lastPayload = { error: error.message };
      // Some container forms are unavailable for a given account. Try the next form.
    }
  }

  return lastPayload || {};
}

async function fetchWeiboJsonWithPageContext(url, uid, options = {}) {
  let directPayload = null;
  let directError = "";
  try {
    directPayload = await fetchJson(url, {
      headers: options.headers,
      referrer: options.referrer,
      referrerPolicy: "no-referrer-when-downgrade"
    });
    if (!isRejectedWeiboPayload(directPayload)) return directPayload;
  } catch (error) {
    directError = error.message || "后台请求失败";
  }

  if (await warmWeiboSessionDirect()) {
    try {
      const warmedPayload = await fetchJson(url, {
        headers: options.headers,
        referrer: options.referrer,
        referrerPolicy: "no-referrer-when-downgrade"
      });
      directPayload = warmedPayload;
      if (!isRejectedWeiboPayload(warmedPayload)) return warmedPayload;
    } catch (error) {
      directError = error.message || directError;
    }
  }

  try {
    return await fetchWeiboJsonInTab(url, uid, options);
  } catch (error) {
    if (directPayload) return directPayload;
    const suffix = directError ? `；后台请求失败：${directError}` : "";
    throw new Error(`${error.message || "微博页面请求失败"}${suffix}`);
  }
}

async function fetchPostsFromWebAjax(uid, cutoff, context, forceBackfill = false) {
  const posts = [];
  const diagnostics = {
    pages: 0,
    cards: 0,
    mblogs: 0,
    dated: 0,
    recent: 0,
    error: "",
    response: ""
  };

  for (let page = 1; page <= MAX_FETCH_PAGES; page += 1) {
    onProgress({ stage: "fetching", uid, page, completed: posts.length });
    const endpoint = `https://weibo.com/ajax/statuses/mymblog?uid=${uid}&page=${page}&feature=0`;
    let payload = null;
    try {
      payload = await fetchWeiboAjaxJson(endpoint, uid);
      diagnostics.response = summarizeWeiboPayload(payload);
    } catch (error) {
      diagnostics.error = error.message;
      break;
    }
    if (isRejectedWeiboPayload(payload)) {
      diagnostics.error = diagnostics.response || "微博接口返回未登录或拒绝访问。";
      break;
    }
    const mblogs = payload?.data?.list || payload?.list || [];
    if (mblogs.length === 0) break;

    diagnostics.pages += 1;
    diagnostics.cards += mblogs.length;
    diagnostics.mblogs += mblogs.length;
    let hasRecentPostOnPage = false;
    let hasDatedPostOnPage = false;
    let originalRecentCount = 0;
    let newOriginalCount = 0;
    const originalMblogs = [];

    for (const mblog of mblogs) {
      const createdAt = parseWeiboDate(mblog.created_at);
      if (!createdAt) continue;
      diagnostics.dated += 1;
      hasDatedPostOnPage = true;
      if (createdAt.getTime() >= cutoff) {
        hasRecentPostOnPage = true;
        diagnostics.recent += 1;
      }

      if (isOriginalByAccount(mblog, uid) && createdAt.getTime() >= cutoff) {
        originalRecentCount += 1;
        if (!context.posts.has(String(mblog.id || mblog.mid))) {
          newOriginalCount += 1;
        }
        originalMblogs.push({ mblog, createdAt });
      }
    }

    posts.push(...await enrichPage(uid, originalMblogs, context, page, posts.length));

    if (!forceBackfill && originalRecentCount > 0 && newOriginalCount === 0) break;
    if (hasDatedPostOnPage && !hasRecentPostOnPage) break;
  }

  return { posts, ...diagnostics };
}

async function fetchWeiboAjaxJson(url, uid) {
  if (fetchStrategy === "web") {
    try {
      const payload = await fetchWeiboAjaxJsonInTab(url, uid);
      if (!isRejectedWeiboPayload(payload)) return payload;
    } catch (_error) {
      // Native background transport is the fallback when the session page is unavailable.
    }
  }
  const referer = `https://weibo.com/u/${uid}`;
  const xsrfToken = await getWeiboCookieValue("XSRF-TOKEN");
  const loginCookie = await getWeiboCookieValue("SUB");
  const headers = {
    "accept": "application/json, text/plain, */*",
    "client-version": "v2.47.66",
    "mweibo-pwa": "1",
    "x-requested-with": "XMLHttpRequest"
  };
  if (xsrfToken) {
    headers["x-xsrf-token"] = decodeURIComponent(xsrfToken);
  }

  let directPayload = null;
  let directError = "";
  try {
    directPayload = await fetchJson(url, {
      headers,
      referrer: referer,
      referrerPolicy: "no-referrer-when-downgrade"
    });
    if (!isRejectedWeiboPayload(directPayload)) return directPayload;
  } catch (error) {
    directError = error.message || "未知错误";
  }

  if (await warmWeiboSessionDirect()) {
    try {
      const warmedPayload = await fetchJson(url, {
        headers,
        referrer: referer,
        referrerPolicy: "no-referrer-when-downgrade"
      });
      directPayload = warmedPayload;
      if (!isRejectedWeiboPayload(warmedPayload)) return warmedPayload;
    } catch (error) {
      directError = error.message || directError;
    }
  }

  let tabError = "";
  try {
    return await fetchWeiboAjaxJsonInTab(url, uid);
  } catch (error) {
    tabError = error.message || "未知错误";
    if (directPayload) return directPayload;
  }

  const hints = [];
  if (!loginCookie) hints.push("未读取到微博登录 Cookie");
  if (!xsrfToken) hints.push("未读取到 XSRF-TOKEN");
  if (tabError) hints.push(`页面请求失败：${tabError}`);
  const suffix = hints.length ? `；${hints.join("，")}` : "";
  throw new Error(`${directError || "微博后台请求失败"}${suffix}`);
}

async function fetchWeiboAjaxJsonInTab(url, uid) {
  if (!chrome?.tabs?.query || !chrome?.scripting?.executeScript) {
    throw new Error("当前扩展没有页面执行权限。");
  }

  const tab = await getWeiboExecutionTab(uid, new URL(url).origin);
  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    world: "MAIN",
    func: async (requestUrl) => {
      const xsrfMatch = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
      const xsrfToken = xsrfMatch ? decodeURIComponent(xsrfMatch[1]) : "";
      const headers = {
        "accept": "application/json, text/plain, */*",
        "client-version": "v2.47.66",
        "mweibo-pwa": "1",
        "x-requested-with": "XMLHttpRequest"
      };
      if (xsrfToken) {
        headers["x-xsrf-token"] = xsrfToken;
      }

      const response = await fetch(requestUrl, {
        credentials: "include",
        headers,
        referrer: location.href,
        referrerPolicy: "no-referrer-when-downgrade"
      });
      const text = await response.text();
      let payload = null;
      let parseError = "";
      if (response.ok) {
        try {
          payload = JSON.parse(text);
        } catch (error) {
          parseError = error.message || "JSON 解析失败";
        }
      }
      return {
        ok: response.ok,
        status: response.status,
        href: location.href,
        hasLoginCookie: /(?:^|;\s*)SUB=/.test(document.cookie),
        hasXsrfToken: Boolean(xsrfToken),
        payload,
        parseError,
        preview: text.slice(0, 120)
      };
    },
    args: [url]
  });
  const value = result?.result;
  if (!value) throw new Error("微博页面没有返回抓取结果。");
  if (!value.ok) {
    const cookieHint = [
      value.hasLoginCookie ? "" : "页面未读到登录Cookie",
      value.hasXsrfToken ? "" : "页面未读到XSRF"
    ].filter(Boolean).join("，");
    const hint = cookieHint ? `；${cookieHint}` : "";
    throw new Error(`微博页面请求失败（HTTP ${value.status}）：${String(value.preview || "").slice(0, 80)}${hint}`);
  }
  if (!value.payload) {
    throw new Error(`微博页面返回内容不是有效 JSON：${value.parseError || String(value.preview || "").slice(0, 60)}`);
  }
  return value.payload;
}

async function fetchWeiboJsonInTab(url, uid, options = {}) {
  if (!chrome?.tabs?.query || !chrome?.scripting?.executeScript) {
    throw new Error("当前扩展没有页面执行权限。");
  }

  const tab = await getWeiboExecutionTab(uid, new URL(url).origin);
  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    world: "MAIN",
    func: async (requestUrl, requestOptions) => {
      const xsrfMatch = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
      const xsrfToken = xsrfMatch ? decodeURIComponent(xsrfMatch[1]) : "";
      const headers = {
        ...(requestOptions.headers || {})
      };
      if (xsrfToken && !headers["x-xsrf-token"]) {
        headers["x-xsrf-token"] = xsrfToken;
      }

      const response = await fetch(requestUrl, {
        credentials: "include",
        headers,
        referrer: requestOptions.referrer || location.href,
        referrerPolicy: "no-referrer-when-downgrade"
      });
      const text = await response.text();
      let payload = null;
      let parseError = "";
      if (response.ok) {
        try {
          payload = JSON.parse(text);
        } catch (error) {
          parseError = error.message || "JSON 解析失败";
        }
      }
      return {
        ok: response.ok,
        status: response.status,
        hasLoginCookie: /(?:^|;\s*)SUB=/.test(document.cookie),
        hasXsrfToken: Boolean(xsrfToken),
        payload,
        parseError,
        preview: text.slice(0, 120)
      };
    },
    args: [url, options]
  });

  const value = result?.result;
  if (!value) throw new Error("微博页面没有返回抓取结果。");
  if (!value.ok) {
    const cookieHint = [
      value.hasLoginCookie ? "" : "页面未读到登录Cookie",
      value.hasXsrfToken ? "" : "页面未读到XSRF"
    ].filter(Boolean).join("，");
    const hint = cookieHint ? `；${cookieHint}` : "";
    throw new Error(`微博页面请求失败（HTTP ${value.status}）：${String(value.preview || "").slice(0, 80)}${hint}`);
  }

  if (!value.payload) {
    const preview = String(value.preview || "").trim();
    if (preview.startsWith("<")) throw new Error("微博页面返回网页页面，不是数据接口。");
    throw new Error(`微博页面返回内容不是有效 JSON：${value.parseError || preview.slice(0, 60).replace(/\s+/g, " ")}`);
  }
  return value.payload;
}

async function fetchWeiboProfileHtmlInTab(uid) {
  if (!chrome?.tabs?.query || !chrome?.scripting?.executeScript) {
    throw new Error("当前扩展没有页面执行权限。");
  }

  const tab = await getWeiboExecutionTab(uid, "https://weibo.com");
  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    world: "MAIN",
    func: async (targetUid) => {
      const response = await fetch(`https://weibo.com/u/${targetUid}`, {
        credentials: "include",
        headers: {
          "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        },
        referrer: location.href,
        referrerPolicy: "no-referrer-when-downgrade"
      });
      const text = await response.text();
      return {
        ok: response.ok,
        status: response.status,
        text: text.slice(0, 2000000)
      };
    },
    args: [uid]
  });
  const value = result?.result;
  if (!value) throw new Error("微博页面没有返回主页内容。");
  if (!value.ok) {
    throw new Error(`微博主页请求失败（HTTP ${value.status}）：${String(value.text || "").slice(0, 80)}`);
  }
  return value.text || "";
}

async function getWeiboExecutionTab(uid, preferredOrigin = "") {
  const existingTabs = await chrome.tabs.query({
    url: ["https://weibo.com/*", "https://www.weibo.com/*", "https://m.weibo.cn/*"]
  });
  const usableTabs = existingTabs.filter((tab) => (
    tab.id
    && !tab.discarded
    && tab.status === "complete"
    && !/\/login|passport\.weibo/i.test(tab.url || "")
  ));
  const usableTab = usableTabs.sort((left, right) => (
    scoreWeiboTab(right, uid, preferredOrigin) - scoreWeiboTab(left, uid, preferredOrigin)
  ))[0];
  if (usableTab) return usableTab;

  throw new Error("没有找到已打开的微博页面。请先在设置里点击“登录微博”，并保持微博页面打开。");
}

function scoreWeiboTab(tab, uid, preferredOrigin) {
  let score = tab.active ? 1 : 0;
  const tabUrl = String(tab.url || "");
  if (uid && tabUrl.includes(String(uid))) score += 2;

  try {
    const tabOrigin = new URL(tabUrl).origin;
    if (preferredOrigin && tabOrigin === preferredOrigin) score += 8;
    if (preferredOrigin === "https://weibo.com" && tabOrigin === "https://www.weibo.com") score += 7;
  } catch (_error) {
    // Ignore malformed tab URLs returned while Chrome is navigating.
  }
  return score;
}

async function getWeiboCookieValue(name) {
  if (!chrome?.cookies?.get) return "";

  for (const url of ["https://weibo.com/", "https://www.weibo.com/", "https://m.weibo.cn/"]) {
    const value = await new Promise((resolve) => {
      chrome.cookies.get({ url, name }, (cookie) => {
        if (chrome.runtime.lastError) {
          resolve("");
          return;
        }
        resolve(cookie?.value || "");
      });
    });
    if (value) return value;
  }

  return "";
}

async function warmWeiboSessionDirect() {
  if (Date.now() - lastDirectWeiboWarmupAt < WEIBO_DIRECT_WARMUP_TTL_MS) {
    return true;
  }
  if (directWeiboWarmupPromise) return await directWeiboWarmupPromise;

  directWeiboWarmupPromise = (async () => {
    try {
      const response = await fetch(WEIBO_BOOTSTRAP_URL, {
        credentials: "include",
        redirect: "follow",
        headers: {
          "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
      });
      await response.text();
      lastDirectWeiboWarmupAt = Date.now();
      return response.ok;
    } catch (_error) {
      return false;
    }
  })();

  try {
    return await directWeiboWarmupPromise;
  } finally {
    directWeiboWarmupPromise = null;
  }
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    credentials: "include",
    redirect: "follow",
    ...options
  });
  const text = await response.text();
  if (!response.ok) {
    const detail = text.slice(0, 80).replace(/\s+/g, " ");
    const suffix = detail ? `：${detail}` : "";
    throw new Error(`微博接口暂时无法访问（HTTP ${response.status}）${suffix}`);
  }

  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("微博接口返回空内容。");
  }
  if (trimmed.startsWith("<")) {
    throw new Error("微博接口返回网页页面，不是数据接口。");
  }

  try {
    return JSON.parse(trimmed);
  } catch (_error) {
    throw new Error(`微博接口返回内容不是有效 JSON：${trimmed.slice(0, 60).replace(/\s+/g, " ")}`);
  }
}

function summarizeWeiboPayload(payload) {
  const data = payload?.data;
  const keys = data && typeof data === "object" ? Object.keys(data).slice(0, 8).join("|") : "";
  const msg = payload?.msg || payload?.message || payload?.error || "";
  const ok = payload?.ok ?? payload?.status ?? "";
  const cards = data?.cards?.length ?? "";
  const list = data?.list?.length ?? payload?.list?.length ?? "";
  return `ok=${ok};msg=${String(msg).slice(0, 24)};keys=${keys};cards=${cards};list=${list}`;
}

function isRejectedWeiboPayload(payload) {
  const ok = Number(payload?.ok ?? payload?.status);
  const message = String(payload?.msg || payload?.message || payload?.error || "");
  return (Number.isFinite(ok) && ok < 0) || /登录|login|forbidden/i.test(message);
}

function isRejectedAttempt(attempt) {
  const detail = `${attempt?.error || ""} ${attempt?.response || ""}`;
  return /ok=-100|登录|拒绝|未登录|forbidden/i.test(detail);
}

function collectMblogs(cards) {
  const mblogs = [];
  const stack = [...(cards || [])];

  while (stack.length > 0) {
    const card = stack.shift();
    if (!card) continue;
    if (card.mblog) mblogs.push(card.mblog);
    if (Array.isArray(card.card_group)) stack.push(...card.card_group);
  }

  return mblogs;
}

function collectMblogsFromHtml(html) {
  const values = extractJsonValuesFromHtml(html);
  const mblogs = [];
  const seen = new Set();

  for (const value of values) {
    for (const mblog of collectMblogsDeep(value)) {
      const id = String(mblog.id || mblog.mid || "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      mblogs.push(mblog);
    }
  }

  return mblogs;
}

function collectMblogsDeep(value) {
  const mblogs = [];
  const stack = [value];
  const seen = new Set();

  while (stack.length > 0) {
    const item = stack.pop();
    if (!item || typeof item !== "object" || seen.has(item)) continue;
    seen.add(item);

    if (isMblogLike(item)) {
      mblogs.push(item);
    }

    for (const child of Object.values(item)) {
      if (child && typeof child === "object") {
        stack.push(child);
      }
    }
  }

  return mblogs;
}

function isMblogLike(value) {
  return Boolean(
    value
    && typeof value === "object"
    && (value.id || value.mid)
    && value.created_at
    && (value.text || value.text_raw)
  );
}

function extractJsonValuesFromHtml(html) {
  const text = String(html || "");
  const candidates = [];
  const scriptPattern = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let scriptMatch = null;

  while ((scriptMatch = scriptPattern.exec(text))) {
    const content = decodeHtmlEntities(scriptMatch[1]).trim();
    if (!content) continue;
    if (content.startsWith("{") || content.startsWith("[")) {
      candidates.push(content);
    }
    for (const marker of ["window.__INITIAL_STATE__", "__INITIAL_STATE__", "$render_data"]) {
      let index = content.indexOf(marker);
      while (index >= 0) {
        const equalsIndex = content.indexOf("=", index + marker.length);
        if (equalsIndex > -1) {
          const jsonText = extractBalancedJsonText(content, equalsIndex + 1);
          if (jsonText) candidates.push(jsonText);
        }
        index = content.indexOf(marker, index + marker.length);
      }
    }
  }

  const values = [];
  for (const candidate of candidates) {
    try {
      values.push(JSON.parse(candidate.replace(/;\s*$/, "")));
    } catch (_error) {
      // Ignore scripts that are JavaScript, not pure JSON.
    }
  }
  return values;
}

function extractBalancedJsonText(text, startIndex) {
  let index = startIndex;
  while (index < text.length && /\s/.test(text[index])) index += 1;

  const opening = text[index];
  const closing = opening === "{" ? "}" : opening === "[" ? "]" : "";
  if (!closing) return "";

  let depth = 0;
  let inString = false;
  let escapeNext = false;

  for (let cursor = index; cursor < text.length; cursor += 1) {
    const char = text[cursor];

    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (char === "\\") {
      escapeNext = true;
      continue;
    }
    if (char === "\"") {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (char === opening) depth += 1;
    if (char === closing) depth -= 1;
    if (depth === 0) return text.slice(index, cursor + 1);
  }

  return "";
}

async function enrichPage(uid, items, context, page, collected) {
  const user = items.find(item => item.mblog.user?.avatar_hd || item.mblog.user?.avatar_large || item.mblog.user?.profile_image_url)?.mblog.user;
  if (user) onProgress({ stage: "profile", uid, screenName: user.screen_name || "", avatar: normalizeImageUrl(user.avatar_hd || user.avatar_large || user.profile_image_url) });
  let completed = 0;
  const report = () => onProgress({ stage: "enriching", uid, page, completed, total: items.length, collected });
  report();
  return mapWithConcurrency(items, POST_ENRICHMENT_CONCURRENCY, async ({ mblog, createdAt }) => {
    const post = await toPost(uid, mblog, createdAt, context);
    completed += 1;
    report();
    return post;
  });
}

function isOriginalByAccount(mblog, uid) {
  const authorUid = mblog.user?.idstr || mblog.user?.id || mblog.user?.uid;
  return !mblog.retweeted_status && (!authorUid || String(authorUid) === String(uid));
}

async function toPost(uid, mblog, createdAt, context) {
  const id = String(mblog.id || mblog.mid);
  const pics = extractPostPics(mblog);
  const existingPost = context.posts.get(id);
  if (existingPost) {
    const existingDownloadLinks = [...new Set([...ownDownloadLinks(existingPost), ...extractWebLinks(mblog).filter(isDownloadLink)])];
    const shouldRetryEnrichment = shouldRecheckPost(existingPost, mblog, createdAt, context, uid);
    const result = shouldRetryEnrichment
      ? await runWithEnrichmentSlot(() => findDownloadLinksForMblog(mblog, context, uid))
      : null;
    const downloadLinks = [...new Set([...existingDownloadLinks, ...(result?.downloadLinks || [])])];
    return {
      ...existingPost,
      textHtml: normalizeHtmlImageUrls(mblog.text || mblog.text_raw || existingPost.textHtml || ""),
      id,
      mid: String(mblog.mid || mblog.id),
      accountUid: uid,
      createdAt: createdAt.toISOString(),
      source: stripHtml(mblog.source || existingPost.source || ""),
      url: existingPost.url || `https://m.weibo.cn/detail/${mblog.id || mblog.mid}`,
      pics: Array.isArray(existingPost.pics) && existingPost.pics.length > 0
        ? existingPost.pics
        : pics,
      user: {
        uid: String(mblog.user?.id || mblog.user?.idstr || mblog.user?.uid || existingPost.user?.uid || uid),
        screenName: mblog.user?.screen_name || existingPost.user?.screenName || `微博用户 ${uid}`,
        avatar: normalizeImageUrl(mblog.user?.avatar_hd || mblog.user?.profile_image_url || existingPost.user?.avatar || "")
      },
      downloadLinks,
      subscriptionKey: shouldRetryEnrichment ? context.subscriptionKey : existingPost.subscriptionKey,
      commentCount: mblog.comments_count ?? existingPost.commentCount,
      commentDownloads: mergeCommentDownloads(existingPost.commentDownloads, result?.commentDownloads),
      quarkCheckedAt: shouldRetryEnrichment ? Date.now() : existingPost.quarkCheckedAt,
      quarkCheckVersion: shouldRetryEnrichment ? POST_ENRICHMENT_VERSION : existingPost.quarkCheckVersion,
      isUnread: Boolean(existingPost.isUnread)
    };
  }

  const result = await runWithEnrichmentSlot(() => findDownloadLinksForMblog(mblog, context, uid));

  return {
    id,
    mid: String(mblog.mid || mblog.id),
    accountUid: uid,
    createdAt: createdAt.toISOString(),
    source: stripHtml(mblog.source || ""),
    textHtml: normalizeHtmlImageUrls(mblog.text || mblog.text_raw || ""),
    pics,
    ...result,
    subscriptionKey: context.subscriptionKey,
    commentCount: mblog.comments_count,
    quarkCheckedAt: Date.now(),
    quarkCheckVersion: POST_ENRICHMENT_VERSION,
    url: `https://m.weibo.cn/detail/${mblog.id || mblog.mid}`,
    user: {
      uid: String(mblog.user?.id || mblog.user?.idstr || mblog.user?.uid || uid),
      screenName: mblog.user?.screen_name || `微博用户 ${uid}`,
      avatar: normalizeImageUrl(mblog.user?.avatar_hd || mblog.user?.profile_image_url || "")
    },
    isUnread: false
  };
}

function extractPostPics(mblog) {
  const rawPics = Array.isArray(mblog.pics) && mblog.pics.length > 0
    ? mblog.pics
    : (mblog.pic_ids || []).map((picId) => mblog.pic_infos?.[picId]).filter(Boolean);
  const pics = rawPics
    .map(normalizePostPic)
    .filter((pic) => pic.url || pic.thumbnail);
  if (pics.length > 0) return pics;

  const videoCover = extractVideoCoverUrl(mblog);
  return videoCover
    ? [{ url: videoCover, thumbnail: videoCover, isVideoCover: true }]
    : [];
}

function normalizePostPic(pic) {
  return {
    url: normalizeImageUrl(
      pic?.large?.url
      || pic?.largest?.url
      || pic?.bmiddle?.url
      || pic?.thumbnail?.url
      || pic?.url
    ),
    thumbnail: normalizeImageUrl(
      pic?.url
      || pic?.thumbnail?.url
      || pic?.bmiddle?.url
      || pic?.large?.url
      || pic?.largest?.url
    )
  };
}

function extractVideoCoverUrl(mblog) {
  const pageInfo = mblog?.page_info || {};
  const mediaInfo = pageInfo.media_info || mblog?.media_info || {};
  const rootVideoHint = [
    pageInfo.type,
    pageInfo.object_type,
    pageInfo.page_type,
    mediaInfo.type,
    mblog?.object_type
  ].some((value) => /video/i.test(String(value || "")))
    || Boolean(mediaInfo.stream_url || mediaInfo.stream_url_hd || mediaInfo.mp4_hd_url);

  if (rootVideoHint) {
    const cover = firstImageUrl([
      pageInfo.page_pic,
      pageInfo.page_pic?.url,
      mediaInfo.poster,
      mediaInfo.cover_image,
      mediaInfo.cover,
      mediaInfo.video_cover,
      mediaInfo.preview_url,
      mediaInfo.pic_info?.pic_big,
      mediaInfo.pic_info?.pic_middle,
      mblog?.video_cover,
      mblog?.cover_image
    ]);
    if (cover) return cover;
  }

  const mixedItems = mblog?.mix_media_info?.items || mblog?.mix_media_info?.media_list || [];
  for (const item of mixedItems) {
    const data = item?.data || item || {};
    const itemPageInfo = data.page_info || {};
    const itemMediaInfo = data.media_info || itemPageInfo.media_info || {};
    const itemVideoHint = /video/i.test(String(item?.type || data.type || itemPageInfo.type || itemPageInfo.object_type || ""))
      || Boolean(itemMediaInfo.stream_url || itemMediaInfo.stream_url_hd || itemMediaInfo.mp4_hd_url);
    if (!itemVideoHint) continue;

    const cover = firstImageUrl([
      data.page_pic,
      itemPageInfo.page_pic,
      itemMediaInfo.poster,
      itemMediaInfo.cover_image,
      itemMediaInfo.cover,
      itemMediaInfo.video_cover,
      itemMediaInfo.preview_url,
      itemMediaInfo.pic_info?.pic_big,
      itemMediaInfo.pic_info?.pic_middle
    ]);
    if (cover) return cover;
  }

  return "";
}

function firstImageUrl(candidates) {
  for (const candidate of candidates) {
    const value = typeof candidate === "string"
      ? candidate
      : candidate?.url || candidate?.large?.url || candidate?.bmiddle?.url || candidate?.thumbnail?.url;
    const url = normalizeImageUrl(value || "");
    if (url) return url;
  }
  return "";
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await mapper(items[index], index);
    }
  }

  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workerCount }, worker));
  return results;
}

async function runWithEnrichmentSlot(task) {
  await acquireEnrichmentSlot();
  try {
    return await task();
  } finally {
    releaseEnrichmentSlot();
  }
}

function acquireEnrichmentSlot() {
  if (activeEnrichmentCount < POST_ENRICHMENT_CONCURRENCY) {
    activeEnrichmentCount += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => enrichmentWaiters.push(resolve));
}

function releaseEnrichmentSlot() {
  const next = enrichmentWaiters.shift();
  if (next) {
    next();
    return;
  }
  activeEnrichmentCount -= 1;
}

async function findDownloadLinksForMblog(mblog, context, uid) {
  const links = extractWebLinks(mblog);
  const downloadLinks = new Set();

  await addDownloadLinksFromPages(links, downloadLinks);

  if (mblog.comments_count === 0 || mblog.comments_count === "0") {
    return { downloadLinks: [...downloadLinks], commentDownloads: {} };
  }
  const groups = await fetchTrustedCommentLinks(mblog, context.subscribers, String(uid));
  const commentDownloads = {};
  for (const [author, links] of groups) {
    const downloads = new Set();
    // A direct share must not suppress another share hidden behind a Weibo short URL.
    const short = [...links].filter(link => /^https?:\/\/t\.cn\//i.test(link));
    await addDownloadLinksFromPages([...links].filter(link => !short.includes(link)), downloads);
    if (short.length) {
      const resolved = new Set();
      await addDownloadLinksFromPages(short, resolved);
      resolved.forEach(link => downloads.add(link));
    }
    for (const link of downloads) {
      if (author === String(uid)) downloadLinks.add(link);
      else (commentDownloads[link] ??= []).push(author);
    }
  }
  return { downloadLinks: [...downloadLinks], commentDownloads };
}

function shouldRecheckPost(post, mblog, createdAt, context, uid) {
  const count = mblog.comments_count;
  const changed = count != null && post.commentCount != null && Number(count) !== Number(post.commentCount);
  if (changed && Number(count) > 0) return true;
  if ((count === 0 || count === "0") && hasDownloadLink(post)) return false;

  const timestamp = createdAt.getTime();
  const recent = Date.now() - timestamp < 2 * DAY_MS;
  const stale = post.quarkCheckVersion !== POST_ENRICHMENT_VERSION
    || post.subscriptionKey !== context.subscriptionKey;
  const due = Date.now() - Number(post.quarkCheckedAt || 0) >= getEnrichmentRetryMs(timestamp);
  if (!stale && !(due && (!hasDownloadLink(post) || (recent && count == null)))) return false;

  // New posts and actual comment changes bypass this per-refresh maintenance budget.
  const used = context.rechecks.get(uid) || 0;
  if (used >= CACHED_RECHECKS_PER_ACCOUNT) return false;
  context.rechecks.set(uid, used + 1);
  return true;
}

function getEnrichmentRetryMs(createdAt) {
  const age = Math.max(0, Date.now() - Number(createdAt || 0));
  if (age <= 2 * DAY_MS) return POST_ENRICHMENT_RETRY_MS;
  if (age <= 7 * DAY_MS) return MID_AGE_ENRICHMENT_RETRY_MS;
  return OLD_POST_ENRICHMENT_RETRY_MS;
}

async function addDownloadLinksFromPages(links, downloadLinks) {
  const pageLinks = [];
  for (const link of links) {
    extractQuarkLinks(link).forEach((quarkLink) => downloadLinks.add(quarkLink));
    if (isDownloadLink(link)) downloadLinks.add(link);
    else if (pageLinks.length < MAX_QUARK_PAGE_LINKS) pageLinks.push(link);
  }

  if (downloadLinks.size > 0) return;

  const results = await Promise.allSettled(pageLinks.map((link) => fetchTextWithTimeout(link, QUARK_PAGE_TIMEOUT_MS)));
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    extractQuarkLinks(result.value).forEach((quarkLink) => downloadLinks.add(quarkLink));
    extractWebLinks({ text: result.value })
      .filter(isDownloadLink)
      .forEach((link) => downloadLinks.add(link));
  }
}

function commentImageUrls(comment) {
  const pictures = [
    ...(Array.isArray(comment.pics) ? comment.pics : []),
    ...Object.values(comment.pic_infos || {}),
    comment.pic,
  ];
  const urls = pictures.map(pic => firstImageUrl([
    pic?.largest, pic?.large, pic?.original, pic?.pic_big, pic?.bmiddle, pic,
  ]));
  urls.push(firstImageUrl([comment.pic_url, comment.pic_big]));
  if (!urls.some(Boolean)) {
    for (const id of [comment.pic?.pic_id, comment.pic?.pid, comment.pic_id, ...(Array.isArray(comment.pic_ids) ? comment.pic_ids : [])]) {
      if (/^[a-z0-9]{16,}$/i.test(id || "")) urls.push(`https://wx1.sinaimg.cn/large/${id}.jpg`);
    }
  }
  return urls.filter(Boolean);
}

async function fetchTrustedCommentLinks(mblog, subscribers, authorUid) {
  const id = String(mblog.idstr || mblog.id || "");
  const mid = String(mblog.mid || id);
  if (!authorUid || !id) return [];

  const groups = new Map();
  const images = new Map();
  function collect(comments) {
    for (const comment of comments) {
      const uid = String(comment.user?.idstr || comment.user?.id || comment.user?.uid || "");
      if (!uid || (uid !== authorUid && !subscribers.has(uid))) continue;
      if (!groups.has(uid)) groups.set(uid, new Set());
      const links = groups.get(uid);

      extractQuarkLinks(comment.text || comment.text_raw || "").forEach(link => links.add(link));
      extractWebLinks(comment).forEach(link => links.add(link));
      if (!decodeCommentImage) continue;
      for (const url of commentImageUrls(comment)) {
        if (images.size >= COMMENT_QR_IMAGE_LIMIT) break;
        if (!images.has(url)) images.set(url, uid);
      }
    }
  }
  collect(await fetchCommentCandidates(id, mid, authorUid));
  // The desktop API sometimes omits the image fields present on the mobile version.
  if (decodeCommentImage && fetchStrategy === "web" && !images.size
    && ![...(groups.get(authorUid) || [])].some(isDownloadLink) && Number(mblog.comments_count) !== 0) {
    collect(await fetchMobileHotflowCommentCandidates(id, mid, authorUid, 1));
  }
  await mapWithConcurrency([...images], 2, async ([url, uid]) => {
    let payloads;
    try { payloads = await decodeCommentImage(url); }
    catch (_error) { return; }
    for (const payload of payloads) {
      for (const link of extractWebLinks({ text:payload })) {
        if (isDownloadLink(link) || new URL(link).hostname === "t.cn") groups.get(uid).add(link);
      }
    }
  });
  return groups;
}

async function fetchCommentCandidates(id, mid, authorUid) {
  const [webComments, mobileComments] = await Promise.all([
    fetchWebCommentCandidates(id, authorUid),
    fetchStrategy === "web" ? Promise.resolve([]) : fetchMobileHotflowCommentCandidates(id, mid, authorUid)
  ]);
  const comments = [
    ...webComments,
    ...mobileComments
  ];
  const seen = new Set();
  return comments.filter((comment) => {
    const key = String(comment.id || comment.mid || comment.rootid || comment.text || "");
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function fetchWebCommentCandidates(id, authorUid) {
  const comments = [];
  const rootComments = [];
  let maxId = "";

  for (let page = 0; page < COMMENT_PAGE_LIMIT; page += 1) {
    const params = new URLSearchParams({
      is_reload: page === 0 ? "1" : "0",
      id,
      is_show_bulletin: "2",
      is_mix: "0",
      count: "20",
      uid: authorUid,
      fetch_level: "0",
      locale: "zh-CN"
    });
    if (maxId) params.set("max_id", maxId);

    const endpoint = `https://weibo.com/ajax/statuses/buildComments?${params.toString()}`;
    try {
      const payload = await fetchWeiboAjaxJson(endpoint, authorUid);
      const data = payload?.data || [];
      for (const comment of data) {
        rootComments.push(comment);
        comments.push(...flattenComments(comment));
      }

      maxId = payload?.max_id ? String(payload.max_id) : "";
      if (!maxId || maxId === "0") break;
    } catch (_error) {
      break;
    }
  }

  const replyRoots = rootComments
    .filter(hasUnloadedCommentReplies)
    .slice(0, COMMENT_REPLY_ROOT_LIMIT);
  const replyGroups = await mapWithConcurrency(
    replyRoots,
    POST_ENRICHMENT_CONCURRENCY,
    (comment) => fetchWebReplyCandidates(comment, authorUid)
  );
  comments.push(...replyGroups.flat());

  return comments;
}

async function fetchWebReplyCandidates(rootComment, authorUid) {
  const comments = [];
  const rootId = String(rootComment.id || rootComment.mid || "");
  if (!rootId) return comments;

  let maxId = "";
  for (let page = 0; page < COMMENT_REPLY_PAGE_LIMIT; page += 1) {
    const params = new URLSearchParams({
      is_reload: page === 0 ? "1" : "0",
      id: rootId,
      is_show_bulletin: "2",
      is_mix: "1",
      fetch_level: "1",
      count: "20",
      uid: authorUid,
      locale: "zh-CN"
    });
    if (maxId) params.set("max_id", maxId);

    try {
      const payload = await fetchWeiboAjaxJson(
        `https://weibo.com/ajax/statuses/buildComments?${params.toString()}`,
        authorUid
      );
      const data = payload?.data || [];
      for (const comment of data) comments.push(...flattenComments(comment));
      maxId = payload?.max_id ? String(payload.max_id) : "";
      if (!maxId || maxId === "0") break;
    } catch (_error) {
      break;
    }
  }
  return comments;
}

function hasUnloadedCommentReplies(comment) {
  const loadedReplies = getCommentChildren(comment).length;
  const totalReplies = Number(
    comment.total_number
    || comment.reply_count
    || comment.comments_count
    || comment.total_number_text
    || 0
  );
  return totalReplies > loadedReplies;
}

async function fetchMobileHotflowCommentCandidates(id, mid, authorUid, pageLimit = COMMENT_PAGE_LIMIT) {
  const comments = [];
  let maxId = "";

  for (let page = 0; page < pageLimit; page += 1) {
    const params = new URLSearchParams({
      id,
      mid,
      max_id_type: "0"
    });
    if (maxId) params.set("max_id", maxId);

    const endpoint = `https://m.weibo.cn/comments/hotflow?${params.toString()}`;
    try {
      const payload = await fetchWeiboJsonWithPageContext(endpoint, authorUid, {
        headers: {
          "accept": "application/json, text/plain, */*",
          "mweibo-pwa": "1",
          "x-requested-with": "XMLHttpRequest"
        },
        referrer: `https://m.weibo.cn/detail/${id}`
      });
      if (isRejectedWeiboPayload(payload)) break;
      const data = payload?.data?.data || [];
      for (const comment of data) {
        comments.push(...flattenComments(comment));
      }

      maxId = payload?.data?.max_id ? String(payload.data.max_id) : "";
      if (!maxId || maxId === "0") break;
    } catch (_error) {
      break;
    }
  }

  return comments;
}

function flattenComments(comment) {
  const comments = [];
  const stack = [comment];

  while (stack.length > 0) {
    const item = stack.shift();
    if (!item || typeof item !== "object") continue;
    comments.push(item);

    const children = getCommentChildren(item);
    stack.unshift(...children);
  }

  return comments;
}

function getCommentChildren(comment) {
  return [
    ...(Array.isArray(comment.comments) ? comment.comments : []),
    ...(Array.isArray(comment.child_comments) ? comment.child_comments : []),
    ...(Array.isArray(comment.reply_comments) ? comment.reply_comments : []),
    ...(comment.reply_comment && typeof comment.reply_comment === "object" ? [comment.reply_comment] : [])
  ];
}

function extractWebLinks(mblog) {
  const links = new Set();
  const html = normalizeHtmlImageUrls(mblog.text || mblog.text_raw || "");

  for (const attribute of html.matchAll(/\s(?:href|data-url|data-href)=["']([^"']+)["']/gi)) {
    const link = normalizePageUrl(attribute[1]);
    if (link) links.add(link);
  }

  for (const match of stripHtml(html).matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    const link = normalizePageUrl(match[0].replace(/[，。；、,.]+$/g, ""));
    if (link) links.add(link);
  }

  if (mblog.page_info?.page_url) {
    const link = normalizePageUrl(mblog.page_info.page_url);
    if (link) links.add(link);
  }

  for (const item of mblog.url_struct || []) {
    const candidates = [item.long_url, item.ori_url, item.url, item.short_url, item.page_url];
    for (const candidate of candidates) {
      const link = normalizePageUrl(candidate);
      if (link) links.add(link);
    }
  }

  return [...links].filter((link) => !isInternalWeiboLink(link) && !isImageLink(link));
}

function normalizePageUrl(value) {
  let url = decodeHtmlEntities(String(value || "").trim());
  if (!url || url.startsWith("#") || url.startsWith("javascript:")) return "";
  if (url.startsWith("//")) url = `https:${url}`;
  if (url.startsWith("/")) url = `https://m.weibo.cn${url}`;

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    const decodedNestedUrl = parsed.searchParams.get("u") || parsed.searchParams.get("url") || parsed.searchParams.get("target");
    if (decodedNestedUrl && /^https?:\/\//i.test(decodedNestedUrl)) {
      return normalizePageUrl(decodedNestedUrl);
    }
    return parsed.toString();
  } catch (_error) {
    return "";
  }
}

function isInternalWeiboLink(url) {
  try {
    const hostname = new URL(url).hostname;
    return hostname === "weibo.com" || hostname.endsWith(".weibo.com") || hostname === "m.weibo.cn";
  } catch (_error) {
    return true;
  }
}

function isImageLink(url) {
  return /\.(avif|gif|jpe?g|png|webp)(\?|#|$)/i.test(url);
}

function isDownloadLink(url) {
  if (isQuarkLink(url) || isKdocsLink(url)) return true;
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol)
      && ["pan.xunlei.com", "pan.baidu.com"].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function isQuarkLink(url) {
  return /^https:\/\/pan\.quark\.cn\/s\//i.test(url);
}

async function fetchTextWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      credentials: "omit",
      redirect: "follow",
      signal: controller.signal
    });
    const contentType = response.headers.get("content-type") || "";
    if (isDownloadLink(response.url)) return response.url;
    if (!response.ok || !/text|html|json|javascript|xml/i.test(contentType)) return "";
    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > MAX_EXTERNAL_PAGE_BYTES) return "";
    const text = (await response.text()).slice(0, MAX_EXTERNAL_PAGE_BYTES);
    return `${response.url}\n${text}`;
  } finally {
    clearTimeout(timeoutId);
  }
}

function isKdocsLink(url) {
  try {
    const hostname = new URL(url).hostname;
    return hostname === "kdocs.cn" || hostname.endsWith(".kdocs.cn");
  } catch (_error) {
    return false;
  }
}

function extractQuarkLinks(value) {
  const variants = [];
  let text = decodeHtmlEntities(String(value || ""))
    .replace(/\\\//g, "/")
    .replace(/\\u002F/gi, "/")
    .replace(/\\u003A/gi, ":")
    .replace(/\\u0026/gi, "&")
    .replace(/%3A/gi, ":")
    .replace(/%2F/gi, "/")
    .replace(/%26/gi, "&");

  for (let depth = 0; depth < 3; depth += 1) {
    variants.push(text);
    try {
      const decoded = decodeURIComponent(text);
      if (decoded === text) break;
      text = decoded;
    } catch (_error) {
      break;
    }
  }

  const matches = variants.flatMap((candidate) => (
    candidate.match(/https:\/\/pan\.quark\.cn\/s\/[A-Za-z0-9_-]+(?:[/?#][^\s"'<>)]*)?/gi) || []
  ));
  return [...new Set(matches.map((link) => link.replace(/[，。；、,.]+$/g, "")))];
}

function normalizeWeiboUrl(input) {
  const value = String(input || "").trim();
  if (!value) throw new Error("请输入微博账号地址。");
  if (/^\d{5,}$/.test(value)) return `https://weibo.com/u/${value}`;
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  const url = new URL(withProtocol);
  if (!/(^|\.)weibo\.com$/.test(url.hostname) && url.hostname !== "m.weibo.cn") {
    throw new Error("请输入 weibo.com 或 m.weibo.cn 的账号地址。");
  }
  return url.toString();
}

function extractUid(urlValue) {
  const url = new URL(urlValue);
  const path = url.pathname;
  return path.match(/\/(?:u|profile)\/(\d+)/)?.[1]
    || path.match(/^\/(\d{5,})\/?$/)?.[1]
    || url.searchParams.get("uid")
    || url.searchParams.get("profile_uid");
}

function parseWeiboDate(value) {
  if (!value) return null;
  const now = new Date();
  const text = String(value).trim();

  if (text.includes("刚刚")) return now;

  const today = text.match(/^今天\s*(\d{1,2}):(\d{2})/);
  if (today) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(today[1]), Number(today[2]));
  }

  const yesterday = text.match(/^昨天\s*(\d{1,2}):(\d{2})/);
  if (yesterday) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, Number(yesterday[1]), Number(yesterday[2]));
  }

  const minute = text.match(/(\d+)\s*分钟前/);
  if (minute) return new Date(now.getTime() - Number(minute[1]) * 60 * 1000);

  const hour = text.match(/(\d+)\s*小时前/);
  if (hour) return new Date(now.getTime() - Number(hour[1]) * 60 * 60 * 1000);

  const monthDay = text.match(/^(\d{1,2})-(\d{1,2})/);
  if (monthDay) {
    const date = new Date(now.getFullYear(), Number(monthDay[1]) - 1, Number(monthDay[2]));
    if (date.getTime() > now.getTime() + DAY_MS) {
      date.setFullYear(date.getFullYear() - 1);
    }
    return date;
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function normalizePosts(posts, rangeDays = DEFAULT_CONTENT_RANGE_DAYS) {
  const cutoff = Date.now() - normalizeContentRangeDays(rangeDays) * DAY_MS;
  if (preserveDistinctPosts) {
    const byId = new Map();
    for (const post of posts) {
      const time = new Date(post.createdAt).getTime();
      if (Number.isFinite(time) && time >= cutoff) {
        const key = String(post.id);
        if (!byId.has(key) || time > new Date(byId.get(key).createdAt).getTime()) byId.set(key, post);
      }
    }
    return [...byId.values()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }
  const titleBuckets = new Map();

  for (const post of posts) {
    const createdAt = new Date(post.createdAt).getTime();
    if (!Number.isFinite(createdAt) || createdAt < cutoff) continue;

    const titleKey = getPostTitleKey(post);
    if (!titleKey) {
      titleBuckets.set(`post:${post.id}`, [post]);
      continue;
    }

    const bucket = titleBuckets.get(titleKey) || [];
    bucket.push(post);
    titleBuckets.set(titleKey, bucket);
  }

  return [...titleBuckets.values()]
    .flatMap(selectPostsFromTitleBucket)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function selectPostsFromTitleBucket(posts) {
  if (posts.length <= 1) return posts;

  const postsByAccount = new Map();
  for (const post of posts) {
    const accountUid = String(post?.accountUid || post?.user?.uid || "");
    const accountPosts = postsByAccount.get(accountUid) || new Map();
    const fullTitleKey = getPostFullTitleKey(post) || `post:${post.id}`;
    const existing = accountPosts.get(fullTitleKey);
    const createdAt = new Date(post.createdAt).getTime();
    if (!existing || shouldReplaceDuplicate(existing, post, createdAt)) {
      accountPosts.set(fullTitleKey, post);
    }
    postsByAccount.set(accountUid, accountPosts);
  }

  if (postsByAccount.size === 1) {
    return [...[...postsByAccount.values()][0].values()];
  }

  const accountGroups = [...postsByAccount.entries()].map(([uid, accountPosts]) => ({
    uid,
    posts: [...accountPosts.values()],
    latestAt: Math.max(...[...accountPosts.values()].map((post) => new Date(post.createdAt).getTime()))
  }));
  const yuanjianGroup = accountGroups.find((group) => group.uid === PREFERRED_DUPLICATE_ACCOUNT_UID);
  const huajianGroup = accountGroups.find((group) => group.posts.some(isHuajianPost));
  if (yuanjianGroup && huajianGroup) return yuanjianGroup.posts;

  return accountGroups.sort((left, right) => right.latestAt - left.latestAt)[0].posts;
}

function shouldReplaceDuplicate(existing, candidate, candidateCreatedAt) {
  const existingIsYuanjian = isYuanjianPost(existing);
  const candidateIsYuanjian = isYuanjianPost(candidate);
  const existingIsHuajian = isHuajianPost(existing);
  const candidateIsHuajian = isHuajianPost(candidate);

  if (candidateIsYuanjian && existingIsHuajian) return true;
  if (candidateIsHuajian && existingIsYuanjian) return false;
  return candidateCreatedAt > new Date(existing.createdAt).getTime();
}

function isYuanjianPost(post) {
  return String(post?.accountUid || post?.user?.uid || "") === PREFERRED_DUPLICATE_ACCOUNT_UID;
}

function isHuajianPost(post) {
  return String(post?.accountUid || post?.user?.uid || "") === BRACKET_TITLE_ACCOUNT_UID
    || /華堅馮力士|华坚冯力士/.test(String(post?.user?.screenName || ""));
}

function getDownloadLinks(post) {
  return [...new Set([...ownDownloadLinks(post), ...Object.keys(post.commentDownloads || {}).filter(isDownloadLink)])];
}

function mergeCommentDownloads(previous, incoming) {
  if (!incoming) return previous;
  const merged = { ...previous };
  for (const [link, authors] of Object.entries(incoming)) {
    merged[link] = [...new Set([...(merged[link] || []), ...authors])];
  }
  return merged;
}

function retainCommentAuthors(post, active) {
  if (!post.commentDownloads) return post;
  const commentDownloads = {};
  for (const [link, authors] of Object.entries(post.commentDownloads)) {
    const remaining = authors.filter(uid => active.has(uid));
    if (remaining.length) commentDownloads[link] = remaining;
  }
  return { ...post, commentDownloads };
}

function ownDownloadLinks(post) {
  const links = Array.isArray(post?.downloadLinks)
    ? post.downloadLinks
    : (Array.isArray(post?.quarkLinks) ? post.quarkLinks : []);
  return [...new Set(links.map((url) => String(url || "")).filter(isDownloadLink))];
}

function hasDownloadLink(post) {
  return getDownloadLinks(post).length > 0;
}

function normalizeContentRangeDays(value) {
  const days = Number(value);
  return CONTENT_RANGE_OPTIONS.has(days) ? days : DEFAULT_CONTENT_RANGE_DAYS;
}

function getPostTitleKey(post) {
  return Array.from(getPostFullTitleKey(post)).slice(0, DEDUPE_TITLE_LENGTH).join("");
}

function getPostFullTitleKey(post) {
  const title = cleanPostTitleText(post.textHtml, post.accountUid);
  return normalizeTitleForDedupe(title);
}

function normalizeTitleForDedupe(title) {
  return String(title || "")
    .replace(/^(?:更新|资源|片名|剧名|名称|标题|电影|电视剧|美剧|英剧|韩剧|日剧|纪录片|动画|动漫|综艺|分享|推荐|今日推荐|夸克|网盘|资源名称)+[:：\s-]*/i, "")
    .replace(/[\s·・:：,，.。!！?？\-—_《》「」『』()[\]（）]/g, "")
    .trim();
}

function cleanPostTitleText(html, accountUid = "") {
  const text = String(html || "").replace(/<br\b[^>]*>|<\/(?:p|div)>/gi, " ");
  const plainText = decodeHtmlEntities(stripHtml(text))
    .replace(/\s+/g, " ")
    .trim();
  const bracketTitle = extractBracketTitle(plainText, String(accountUid) !== BRACKET_TITLE_ACCOUNT_UID);
  if (bracketTitle) return bracketTitle;

  const withoutIgnoredLinks = text.replace(/<a\b[^>]*>(.*?)<\/a>/gis, (match, text) => {
    const plainText = stripHtml(text).trim();
    const href = match.match(/\shref=["']([^"']+)["']/i)?.[1] || "";
    if (plainText.includes("网页链接") || plainText.includes("超话") || /^#.*#$/.test(plainText) || /^https?:\/\//i.test(href)) {
      return " ";
    }
    return plainText;
  });

  return decodeHtmlEntities(stripHtml(withoutIgnoredLinks))
    .replace(/【[^】]*】/g, " ")
    .replace(/#[^#\n\r]+#/g, " ")
    .replace(/\[[^\]\n\r]*(?:超话|网页链接|话题)[^\]\n\r]*\]/g, " ")
    .replace(/https:\/\/pan\.quark\.cn\/s\/\S+/gi, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b网页链接\b/g, " ")
    .replace(/\b超话\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractBracketTitle(text, requireYear) {
  const matches = [...String(text || "").matchAll(/【\s*([^】]+?)\s*】\s*(?:[（(]\s*((?:19|20)\d{2})\s*[)）])?/g)];
  if (matches.length === 0) return "";
  const match = matches.find((item) => item[2]) || (!requireYear && matches[0]);
  if (!match) return "";
  const title = String(match[1] || "").replace(/\s+/g, " ").trim();
  return title ? `${title}${match[2] ? `(${match[2]})` : ""}` : "";
}

function stripHtml(value) {
  return String(value).replace(/<[^>]*>/g, "").trim();
}

function normalizeImageUrl(value) {
  const url = String(value || "").trim();
  if (!url) return "";
  if (url.startsWith("//")) return `https:${url}`;
  if (url.startsWith("http://")) return url.replace(/^http:\/\//i, "https://");
  return url;
}

function normalizeHtmlImageUrls(html) {
  return String(html || "")
    .replace(/\s(src|href)=["']\/\/([^"']+)["']/gi, ' $1="https://$2"')
    .replace(/\s(src|href)=["']http:\/\/([^"']+)["']/gi, ' $1="https://$2"');
}

function decodeHtmlEntities(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function getState() {
  const data = await chrome.storage.local.get({
    accounts: [],
    posts: [],
    lastRefreshAt: null,
    refreshIntervalHours: DEFAULT_REFRESH_INTERVAL_HOURS,
    contentRangeDays: DEFAULT_CONTENT_RANGE_DAYS,
    linkedWeiboAccount: null
  });
  return {
    ...data,
    accounts: Array.isArray(data.accounts) ? data.accounts : [],
    posts: Array.isArray(data.posts) ? data.posts : [],
    refreshIntervalHours: REFRESH_INTERVAL_OPTIONS.has(Number(data.refreshIntervalHours))
      ? Number(data.refreshIntervalHours)
      : DEFAULT_REFRESH_INTERVAL_HOURS,
    contentRangeDays: normalizeContentRangeDays(data.contentRangeDays)
  };
}

async function saveState(state) {
  await chrome.storage.local.set(state);
}

async function updateBadge(state) {
  const unreadCount = state.posts.filter((post) => post.isUnread && hasDownloadLink(post)).length;
  const text = unreadCount > 0 ? "New" : "";
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color: "#E6162D" });
  await chrome.action.setBadgeTextColor?.({ color: "#FFFFFF" });
  await chrome.action.setTitle({
    title: unreadCount > 0 ? `${unreadCount}条新内容` : "ChecKO"
  });
}

return { addAccount, refreshAllAccounts, markRead, updateRefreshInterval, updateContentRange, removeAccount, openWeiboLogin, checkWeiboLink, unlinkWeibo, getState, scheduleRefreshAlarm, normalizePosts, cleanPostTitleText, getDownloadLinks, extractPostPics };
}

