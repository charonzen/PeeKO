const accountUrl = document.querySelector("#accountUrl");
const confirmAddBtn = document.querySelector("#confirmAddBtn");
const addAccountFeedback = document.querySelector("#addAccountFeedback");
const subscriptionAdd = document.querySelector("#subscriptionAdd");
const toggleAddAccountBtn = document.querySelector("#toggleAddAccountBtn");
const moreBtn = document.querySelector("#moreBtn");
const moreMenu = document.querySelector("#moreMenu");
const menuRefreshBtn = document.querySelector("#menuRefreshBtn");
const settingsBtn = document.querySelector("#settingsBtn");
const settingsView = document.querySelector("#settingsView");
const backBtn = document.querySelector("#backBtn");
const subscriptionList = document.querySelector("#subscriptionList");
const weiboLinkCard = document.querySelector("#weiboLinkCard");
const weiboLinkActionBtn = document.querySelector("#weiboLinkActionBtn");
const statusEl = document.querySelector("#status");
const weiboRecovery = document.querySelector("#weiboRecovery");
const weiboRecoveryBtn = document.querySelector("#weiboRecoveryBtn");
const summaryEl = document.querySelector("#summary");
const feedEl = document.querySelector("#feed");
const topbar = document.querySelector(".topbar");
const scrollIndicator = document.querySelector("#scrollIndicator");
const hasExtensionRuntime = Boolean(globalThis.chrome?.runtime?.sendMessage && globalThis.chrome?.storage?.local);
const STATUS_AUTO_CLEAR_MS = 1500;
let statusClearTimer = 0;
let isRefreshing = false;

document.addEventListener("DOMContentLoaded", async () => {
  setupLiquidHeader();
  setupCompactHeader();
  setupPullToRefresh();

  if (!hasExtensionRuntime) {
    renderSetupNotice();
    return;
  }

  try {
    const response = await sendMessage({ type: "MARK_READ" });
    if (!response.ok) throw new Error(response.error || "清除新内容标记失败。");
    await render();
  } catch (error) {
    setStatus(error.message || "读取插件数据失败。", true);
  }
});

toggleAddAccountBtn.addEventListener("click", () => {
  const expanded = subscriptionAdd.hidden;
  subscriptionAdd.hidden = !expanded;
  toggleAddAccountBtn.setAttribute("aria-expanded", String(expanded));
  toggleAddAccountBtn.classList.toggle("is-expanded", expanded);
  if (expanded) accountUrl.focus();
});

confirmAddBtn.addEventListener("click", async () => {
  await withBusy(confirmAddBtn, "添加中", async () => {
    addAccountFeedback.textContent = "正在读取微博账号和原创内容...";
    addAccountFeedback.classList.remove("error");
    const response = await sendMessage({ type: "ADD_ACCOUNT", url: accountUrl.value });
    if (!response.ok) {
      addAccountFeedback.textContent = response.error || "添加失败。";
      addAccountFeedback.classList.add("error");
      return;
    }
    accountUrl.value = "";
    addAccountFeedback.textContent = "添加成功。";
    addAccountFeedback.classList.remove("error");
    await renderSettings();
    subscriptionAdd.hidden = true;
    toggleAddAccountBtn.setAttribute("aria-expanded", "false");
    toggleAddAccountBtn.classList.remove("is-expanded");
  });
});

accountUrl.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  confirmAddBtn.click();
});

moreBtn.addEventListener("click", (event) => {
  event.stopPropagation();
  const isOpen = moreMenu.hidden;
  moreMenu.hidden = !isOpen;
  moreBtn.setAttribute("aria-expanded", String(isOpen));
});

document.addEventListener("click", (event) => {
  if (moreMenu.hidden || event.target.closest("#moreMenu, #moreBtn")) return;
  closeMoreMenu();
});

menuRefreshBtn.addEventListener("click", async () => {
  closeMoreMenu();
  await refreshNow(menuRefreshBtn);
});

settingsBtn.addEventListener("click", async () => {
  closeMoreMenu();
  await openSettings();
});

backBtn.addEventListener("click", async () => {
  closeSettings();
  await render();
});

settingsView.addEventListener("change", (event) => {
  handleSettingsChange(event).catch((error) => {
    setStatus(error.message || "设置失败。", true);
  });
});

async function handleSettingsChange(event) {
  const rangeInput = event.target.closest('input[name="contentRangeDays"]');
  if (rangeInput) {
    const days = Number(rangeInput.value);
    const response = await sendMessage({ type: "UPDATE_CONTENT_RANGE", days });
    if (!response.ok) {
      setStatus(response.error || "设置失败。", true);
      await renderSettings();
      return;
    }
    setStatus(`已改为展示最近 ${days} 天内容。`, false, STATUS_AUTO_CLEAR_MS);
    await render();
    return;
  }

  const input = event.target.closest('input[name="refreshInterval"]');
  if (!input) return;

  const hours = Number(input.value);
  const response = await sendMessage({ type: "UPDATE_REFRESH_INTERVAL", hours });
  if (!response.ok) {
    setStatus(response.error || "设置失败。", true);
    await renderSettings();
    return;
  }
  setStatus(`已改为每 ${hours} 小时自动刷新。`, false, STATUS_AUTO_CLEAR_MS);
  await render();
}

subscriptionList.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-remove-uid]");
  if (!button) return;

  await withBusy(button, "", async () => {
    const response = await sendMessage({ type: "REMOVE_ACCOUNT", uid: button.dataset.removeUid });
    if (!response.ok) throw new Error(response.error);
    setStatus("已删除订阅。", false, STATUS_AUTO_CLEAR_MS);
    await render();
    await renderSettings();
  });
});

weiboLinkActionBtn.addEventListener("click", async () => {
  const isLinked = weiboLinkActionBtn.dataset.linked === "true";
  await withBusy(weiboLinkActionBtn, isLinked ? "检测中" : "打开中", async () => {
    const response = await sendMessage({
      type: isLinked ? "CHECK_WEIBO_LINK" : "OPEN_WEIBO_LOGIN"
    });
    if (!response.ok) throw new Error(response.error);
    if (isLinked) {
      if (response.result.linked && response.result.accessReady) {
        showWeiboRecovery(false);
        setStatus("微博连接可用。", false, STATUS_AUTO_CLEAR_MS);
      } else if (response.result.linked) {
        setStatus("微博已关联，但后台连接暂不可用。", true);
      } else {
        setStatus("没有检测到可用的微博登录状态。", true);
      }
    }
    await renderSettings();
  });
});

weiboRecoveryBtn.addEventListener("click", async () => {
  await withBusy(weiboRecoveryBtn, "打开中", async () => {
    const response = await sendMessage({ type: "OPEN_WEIBO_LOGIN" });
    if (!response.ok) throw new Error(response.error);
  });
});

async function refreshNow(button) {
  if (isRefreshing) return;
  isRefreshing = true;
  try {
    if (button) {
      await withBusy(button, "", runRefresh);
    } else {
      await runRefresh();
    }
  } catch (error) {
    if (isRejectedWeiboMessage(error.message)) {
      showWeiboRecovery(true);
      setStatus("");
    } else {
      setStatus(error.message || "刷新失败。", true);
    }
  } finally {
    isRefreshing = false;
  }
}

async function runRefresh() {
  showWeiboRecovery(false);
  setStatus("正在刷新...", false, 0, true);
  const response = await sendMessage({ type: "REFRESH_NOW" });
  if (!response.ok) throw new Error(response.error);
  const diagnostics = response.result.diagnostics || [];
  const allAccountsEmpty = diagnostics.length > 0
    && diagnostics.every((item) => item.original === 0);
  const diagnostic = allAccountsEmpty
    ? diagnostics.find(isRejectedDiagnostic) || diagnostics[0]
    : null;
  if (response.result.added > 0) {
    setStatus(`发现 ${response.result.added} 条新内容。`, false, STATUS_AUTO_CLEAR_MS);
  } else if (diagnostic && diagnostic.original === 0) {
    if (isRejectedDiagnostic(diagnostic)) {
      showWeiboRecovery(true);
      setStatus("");
    } else {
      setStatus(getRefreshFailureMessage(diagnostic), true);
    }
  } else {
    setStatus("没有发现新内容。", false, STATUS_AUTO_CLEAR_MS);
  }
  await render();
  if (!settingsView.hidden) await renderSettings();
}

function getRefreshFailureMessage(diagnostic) {
  if (isRejectedDiagnostic(diagnostic)) {
    return "微博接口拒绝访问，后台恢复未成功。";
  }

  const tried = diagnostic.tried || [];
  const diagnosticError = String(diagnostic.error || "");
  if (diagnosticError) return diagnosticError;

  const summary = tried.slice(0, 3).map((item) => (
    `${item.containerid}:${item.cards}/${item.mblogs}/${item.recent}`
  )).join("，") || "无";
  return `没有抓到原创内容。尝试 ${summary}。`;
}

function isRejectedDiagnostic(diagnostic) {
  const tried = diagnostic.tried || [];
  const diagnosticError = String(diagnostic.error || "");
  return tried.some((item) => {
    const detail = `${item.error || ""} ${item.response || ""}`;
    return /ok=-100|登录|拒绝|未登录|forbidden/i.test(detail);
  }) || /ok=-100|登录|拒绝|未登录|forbidden/i.test(diagnosticError);
}

function isRejectedWeiboMessage(message) {
  return /ok=-100|登录|拒绝|未登录|forbidden|微博.*接口/i.test(String(message || ""));
}

function showWeiboRecovery(show) {
  if (!weiboRecovery) return;
  weiboRecovery.hidden = !show;
}

async function render() {
  if (!hasExtensionRuntime) {
    renderSetupNotice();
    return;
  }

  const storedState = await chrome.storage.local.get({
    accounts: [],
    posts: [],
    lastRefreshAt: null,
    refreshIntervalHours: 6,
    contentRangeDays: 30
  });
  const state = {
    ...storedState,
    accounts: Array.isArray(storedState.accounts) ? storedState.accounts : [],
    posts: Array.isArray(storedState.posts) ? storedState.posts : []
  };

  const accountText = state.accounts.length > 0
    ? `${state.accounts.length} 个账号`
    : "尚未关注账号";
  const refreshText = state.lastRefreshAt ? ` · ${formatHeaderDateTime(state.lastRefreshAt)}` : "";
  summaryEl.textContent = accountText + refreshText;

  const visiblePosts = state.posts.filter(hasDownloadLink);
  if (visiblePosts.length === 0) {
    const message = state.accounts.length > 0
      ? `最近 ${state.contentRangeDays || 30} 天没有找到带下载链接的原创微博。`
      : `添加关注后，这里会展示最近 ${state.contentRangeDays || 30} 天带下载链接的原创微博。`;
    feedEl.innerHTML = `<div class="empty">${message}</div>`;
    return;
  }

  feedEl.replaceChildren(...visiblePosts.map(renderPost));
}

function getDownloadLinks(post) {
  const links = Array.isArray(post?.downloadLinks)
    ? post.downloadLinks
    : (Array.isArray(post?.quarkLinks) ? post.quarkLinks : []);
  return [...new Set(links.map((url) => String(url || "")).filter((url) => (
    /^https:\/\/pan\.quark\.cn\/s\//i.test(url) || isKdocsLink(url)
  )))];
}

function hasDownloadLink(post) {
  return getDownloadLinks(post).length > 0;
}

async function openSettings() {
  document.body.classList.add("is-settings-page");
  closeMoreMenu();
  showWeiboRecovery(false);
  topbar.classList.remove("is-compact");
  statusEl.hidden = true;
  feedEl.hidden = true;
  settingsView.hidden = false;
  await sendMessage({ type: "CHECK_WEIBO_LINK" }).catch(() => null);
  await renderSettings();
}

function closeSettings() {
  document.body.classList.remove("is-settings-page");
  settingsView.hidden = true;
  statusEl.hidden = false;
  feedEl.hidden = false;
  subscriptionAdd.hidden = true;
  toggleAddAccountBtn.setAttribute("aria-expanded", "false");
  toggleAddAccountBtn.classList.remove("is-expanded");
  setStatus("");
}

function closeMoreMenu() {
  moreMenu.hidden = true;
  moreBtn.setAttribute("aria-expanded", "false");
}

async function renderSettings() {
  if (!hasExtensionRuntime || settingsView.hidden) return;

  const storedState = await chrome.storage.local.get({
    accounts: [],
    refreshIntervalHours: 6,
    contentRangeDays: 30,
    linkedWeiboAccount: null
  });
  const state = {
    ...storedState,
    accounts: Array.isArray(storedState.accounts) ? storedState.accounts : []
  };
  const selectedDays = String(state.contentRangeDays || 30);
  settingsView.querySelectorAll('input[name="contentRangeDays"]').forEach((input) => {
    input.checked = input.value === selectedDays;
  });
  const selectedHours = String(state.refreshIntervalHours || 6);
  settingsView.querySelectorAll('input[name="refreshInterval"]').forEach((input) => {
    input.checked = input.value === selectedHours;
  });
  renderWeiboLink(state.linkedWeiboAccount);

  if (state.accounts.length === 0) {
    subscriptionList.innerHTML = `<p class="settings-empty">还没有订阅账号。</p>`;
    return;
  }

  subscriptionList.replaceChildren(...state.accounts.map(renderSubscription));
}

function renderWeiboLink(account) {
  const copy = weiboLinkCard.querySelector(".weibo-link-copy");
  if (!account?.linked) {
    copy.innerHTML = `
      <div class="weibo-link-status is-warning">未关联</div>
      <p>点击登录微博后，在打开的网页完成登录。</p>
    `;
    weiboLinkActionBtn.textContent = "登录微博";
    weiboLinkActionBtn.dataset.linked = "false";
    return;
  }

  const name = account.screenName || account.nickname || "已登录微博账号";
  const uid = account.uid ? `UID ${account.uid}` : "已检测到登录态";
  const checkedAt = account.checkedAt ? ` · ${formatDateTime(account.checkedAt)}` : "";
  copy.innerHTML = `
    <div class="weibo-link-status">已关联</div>
    <strong>${escapeHtml(name)}</strong>
    <p>${escapeHtml(uid)}${checkedAt}</p>
  `;
  weiboLinkActionBtn.textContent = "检测关联状态";
  weiboLinkActionBtn.dataset.linked = "true";
}

function renderSubscription(account) {
  const item = document.createElement("article");
  item.className = "subscription-item";

  const avatar = document.createElement("img");
  avatar.className = "subscription-avatar";
  avatar.alt = "";
  avatar.src = normalizeImageUrl(account.avatar) || defaultAvatarDataUrl();
  avatar.addEventListener("error", () => {
    avatar.src = defaultAvatarDataUrl();
  }, { once: true });

  const meta = document.createElement("div");
  meta.className = "subscription-meta";

  const name = document.createElement("strong");
  name.textContent = account.screenName || `微博用户 ${account.uid}`;

  const url = document.createElement("span");
  url.textContent = `${account.profileUrl || `https://m.weibo.cn/u/${account.uid}`} · UID ${account.uid}`;

  const removeButton = document.createElement("button");
  removeButton.className = "delete-button";
  removeButton.type = "button";
  removeButton.title = "删除订阅";
  removeButton.setAttribute("aria-label", "删除订阅");
  removeButton.dataset.removeUid = account.uid;
  removeButton.innerHTML = `
    <svg class="button-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M6 7l1 14h10l1-14" />
      <path d="M9 7V4h6v3" />
    </svg>
  `;

  meta.append(name, url);
  item.append(avatar, meta, removeButton);
  return item;
}

function renderPost(post) {
  const article = document.createElement("article");
  const posterUrl = normalizeImageUrl(post.pics?.[0]?.url || post.pics?.[0]?.thumbnail || "");
  const cleanText = cleanWeiboText(post.textHtml, post.accountUid);
  article.className = `post${posterUrl ? " poster-post" : ""}${post.isUnread ? " unread" : ""}`;

  if (posterUrl) {
    article.style.backgroundImage = `url("${posterUrl.replace(/"/g, "%22")}")`;
  }

  const content = document.createElement("section");
  content.className = "post-content";

  if (cleanText) {
    const text = document.createElement("p");
    text.className = "post-text";
    text.textContent = cleanText;
    content.append(text);
  }

  const downloadLinks = getDownloadLinks(post);
  if (downloadLinks.length) {
    content.append(renderDownloadLinks(downloadLinks));
  }

  const sourceLink = document.createElement("a");
  sourceLink.className = "source-link";
  sourceLink.href = post.url;
  sourceLink.target = "_blank";
  sourceLink.rel = "noreferrer";
  sourceLink.title = "打开原微博";
  sourceLink.setAttribute("aria-label", "打开原微博");
  sourceLink.innerHTML = `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 17L17 7M9 7h8v8" />
    </svg>
  `;

  article.append(content);
  article.append(sourceLink);
  return article;
}

function defaultAvatarDataUrl() {
  return "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'%3E%3Crect width='48' height='48' rx='24' fill='%23eef2f7'/%3E%3Ccircle cx='24' cy='19' r='7' fill='%2394a3b8'/%3E%3Cpath d='M11 40c2.6-7 7-10.5 13-10.5S34.4 33 37 40' fill='%2394a3b8'/%3E%3C/svg%3E";
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderDownloadLinks(links) {
  const section = document.createElement("section");
  section.className = "quark-links";

  links.forEach((url) => {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noreferrer";
    const label = document.createElement("span");
    label.textContent = getNetdiskLabel(url);
    link.append(label);
    section.append(link);
  });

  return section;
}

function getNetdiskLabel(url) {
  const value = String(url || "").toLowerCase();
  if (isKdocsLink(value)) return "下载链接";
  if (value.includes("quark") || value.includes("pan.quark.cn")) return "夸克网盘";
  return "网盘链接";
}

function isKdocsLink(url) {
  try {
    const hostname = new URL(url).hostname;
    return hostname === "kdocs.cn" || hostname.endsWith(".kdocs.cn");
  } catch (_error) {
    return false;
  }
}

function cleanWeiboText(html, accountUid = "") {
  const template = document.createElement("template");
  template.innerHTML = html || "";

  const plainText = template.content.textContent.replace(/\s+/g, " ").trim();
  if (String(accountUid) === "7316388300") {
    const bracketTitle = extractBracketTitle(plainText);
    if (bracketTitle) return bracketTitle;
  }

  template.content.querySelectorAll("script, style, iframe, object, img").forEach((node) => node.remove());
  template.content.querySelectorAll("a").forEach((node) => {
    const text = node.textContent.trim();
    const href = node.getAttribute("href") || "";
    if (text.includes("网页链接") || text.includes("超话") || /^#.*#$/.test(text) || /^https?:\/\//i.test(href)) {
      node.remove();
    }
  });

  return template.content.textContent
    .replace(/【[^】]*】/g, " ")
    .replace(/#[^#\n\r]+#/g, " ")
    .replace(/\[[^\]\n\r]*(?:超话|网页链接|话题)[^\]\n\r]*\]/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/https:\/\/pan\.quark\.cn\/s\/\S+/gi, " ")
    .replace(/\b网页链接\b/g, " ")
    .replace(/\b超话\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractBracketTitle(text) {
  const matches = [...String(text || "").matchAll(/【\s*([^】]+?)\s*】\s*(?:[（(]\s*((?:19|20)\d{2})\s*[)）])?/g)];
  if (matches.length === 0) return "";
  const match = matches.find((item) => item[2]) || matches[0];
  const title = String(match[1] || "").replace(/\s+/g, " ").trim();
  return title ? `${title}${match[2] ? `(${match[2]})` : ""}` : "";
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function formatHeaderDateTime(value) {
  const date = new Date(value);
  const now = new Date();
  const time = new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);

  if (isSameDate(date, now)) return `今天 ${time}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDate(date, yesterday)) return `昨天 ${time}`;

  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function isSameDate(left, right) {
  return left.getFullYear() === right.getFullYear()
    && left.getMonth() === right.getMonth()
    && left.getDate() === right.getDate();
}

function setStatus(message, isError = false, autoClearMs = 0, isLoading = false) {
  clearTimeout(statusClearTimer);
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
  statusEl.classList.toggle("is-loading", Boolean(message && isLoading));
  statusEl.classList.toggle("is-visible", Boolean(message));
  if (autoClearMs > 0 && message) {
    statusClearTimer = setTimeout(() => {
      if (statusEl.textContent === message) {
        statusEl.classList.remove("is-visible");
        statusEl.classList.remove("error");
        statusEl.classList.remove("is-loading");
        setTimeout(() => {
          if (!statusEl.classList.contains("is-visible")) {
            statusEl.textContent = "";
          }
        }, 230);
      }
    }, autoClearMs);
  }
}

async function withBusy(button, label, task) {
  const original = button.textContent;
  button.disabled = true;
  if (label) button.textContent = label;
  if (button.querySelector(".button-icon, .menu-icon")) {
    button.classList.add("is-loading");
  }
  try {
    await task();
  } catch (error) {
    setStatus(error.message || "操作失败。", true);
  } finally {
    button.disabled = false;
    if (label) button.textContent = original;
    button.classList.remove("is-loading");
  }
}

function sendMessage(message) {
  if (!hasExtensionRuntime) {
    return Promise.resolve({
      ok: false,
      error: "请先把这个目录加载为 Chrome 扩展，再从扩展图标打开。"
    });
  }

  return chrome.runtime.sendMessage(message);
}

function normalizeImageUrl(value) {
  const url = String(value || "").trim();
  if (!url) return "";
  if (url.startsWith("//")) return `https:${url}`;
  if (url.startsWith("http://")) return url.replace(/^http:\/\//i, "https://");
  return url;
}

function setupLiquidHeader() {
  const image = document.querySelector("#liquidHeaderMap");
  const warp = document.querySelector("#liquidHeaderWarp");
  if (!topbar || !image || !warp) return;

  let frame = 0;
  const update = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const rect = topbar.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const radius = 14;
      const edge = Math.max(12, Math.min(22, height * 0.3));
      const inset = edge / 2;
      const innerWidth = Math.max(1, width - edge);
      const innerHeight = Math.max(1, height - edge);
      const scale = Math.max(8, Math.min(12, height * 0.18));
      const map = `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">
          <defs>
            <linearGradient id="edgeX" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="rgb(96 128 128)"/>
              <stop offset="34%" stop-color="rgb(128 128 128)"/>
              <stop offset="66%" stop-color="rgb(128 128 128)"/>
              <stop offset="100%" stop-color="rgb(160 128 128)"/>
            </linearGradient>
            <linearGradient id="edgeY" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="rgb(128 96 128)"/>
              <stop offset="34%" stop-color="rgb(128 128 128)"/>
              <stop offset="66%" stop-color="rgb(128 128 128)"/>
              <stop offset="100%" stop-color="rgb(128 160 128)"/>
            </linearGradient>
          </defs>
          <rect width="${width}" height="${height}" fill="#808080"/>
          <rect x="${inset}" y="${inset}" width="${innerWidth}" height="${innerHeight}" rx="${radius}" fill="none" stroke="url(#edgeX)" stroke-width="${edge}" opacity="0.95"/>
          <rect x="${inset}" y="${inset}" width="${innerWidth}" height="${innerHeight}" rx="${radius}" fill="none" stroke="url(#edgeY)" stroke-width="${edge}" opacity="0.76"/>
          <rect x="${edge}" y="${edge}" width="${Math.max(1, width - edge * 2)}" height="${Math.max(1, height - edge * 2)}" rx="${Math.max(1, radius - 4)}" fill="#808080" style="filter:blur(7px)"/>
        </svg>
      `;

      image.setAttribute("href", `data:image/svg+xml,${encodeURIComponent(map)}`);
      warp.setAttribute("scale", scale.toFixed(1));
    });
  };

  update();
  if ("ResizeObserver" in window) {
    new ResizeObserver(update).observe(topbar);
  } else {
    window.addEventListener("resize", update);
  }
}

function setupCompactHeader() {
  if (!topbar) return;
  const app = document.querySelector(".app");
  let isCompact = false;
  let compactTriggerScrollTop = Infinity;
  let scrollTimer = 0;

  const updateHeader = () => {
    document.documentElement.classList.add("is-scrolling");
    document.body.classList.add("is-scrolling");
    updateScrollIndicator();
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      document.documentElement.classList.remove("is-scrolling");
      document.body.classList.remove("is-scrolling");
      scrollIndicator?.classList.remove("is-visible");
    }, 700);

    updateCompactState();
  };

  const updateCompactState = () => {
    const scrollTop = Math.max(window.scrollY, app?.scrollTop || 0, document.documentElement.scrollTop || 0);
    if (!isCompact) {
      const firstCard = feedEl.querySelector(".post, .empty");
      if (firstCard && !document.body.classList.contains("is-settings-page")) {
        const firstCardTop = firstCard.getBoundingClientRect().top;
        const summaryBottom = summaryEl.getBoundingClientRect().bottom;
        compactTriggerScrollTop = Math.max(8, scrollTop + firstCardTop - summaryBottom - 6);
      }
    }

    const shouldCompact = isCompact
      ? scrollTop > Math.max(0, compactTriggerScrollTop - 14)
      : scrollTop >= compactTriggerScrollTop;
    if (shouldCompact === isCompact) return;
    isCompact = shouldCompact;
    topbar.classList.toggle("is-compact", isCompact);
  };

  updateCompactState();
  window.addEventListener("scroll", updateHeader, { passive: true });
  app?.addEventListener("scroll", updateHeader, { passive: true });
  topbar.addEventListener("click", (event) => {
    if (!isCompact || event.target.closest("button, a, input")) return;
    window.scrollTo({ top: 0, behavior: "smooth" });
    app?.scrollTo({ top: 0, behavior: "smooth" });
  });
}

function setupPullToRefresh() {
  const pullContent = document.querySelector(".pull-content");
  const threshold = 120;
  const maxDistance = 128;
  const visibleThreshold = 28;
  const releaseIdleMs = 420;
  let pullDistance = 0;
  let pullForce = 0;
  let pullTicks = 0;
  let releaseTimer = 0;
  let wasAtTop = true;
  let isTopArmed = true;
  let topArmTimer = 0;

  const getScrollTop = () => Math.max(window.scrollY, document.documentElement.scrollTop || 0, document.body.scrollTop || 0);
  const markTopReady = () => {
    const isAtTop = getScrollTop() <= 0;
    if (isAtTop && !wasAtTop) {
      isTopArmed = false;
    }
    if (!isAtTop) {
      isTopArmed = false;
      clearTimeout(topArmTimer);
      resetPullState();
    } else if (!isTopArmed) {
      clearTimeout(topArmTimer);
      topArmTimer = setTimeout(() => {
        isTopArmed = true;
      }, 520);
    }
    wasAtTop = isAtTop;
  };
  const canPull = (event) => (
    hasExtensionRuntime
    && settingsView.hidden
    && !isRefreshing
    && getScrollTop() <= 0
    && isTopArmed
    && !event.target.closest("button, a, input, textarea, select, [role='menuitem']")
  );

  const setPullState = (distance, isReady = false) => {
    pullDistance = Math.max(0, Math.min(maxDistance, distance));
    pullContent?.classList.add("is-pulling");
    if (pullContent) pullContent.style.transform = `translateY(${Math.round(pullDistance * 0.34)}px)`;
    if (pullDistance > visibleThreshold) {
      setStatus(isReady ? "松开刷新" : "继续下拉刷新内容");
    }
  };

  const resetPullState = () => {
    pullDistance = 0;
    pullForce = 0;
    pullTicks = 0;
    clearTimeout(releaseTimer);
    pullContent?.classList.remove("is-pulling");
    if (pullContent) requestAnimationFrame(() => {
      pullContent.style.transform = "";
    });
    if (statusEl.textContent === "继续下拉刷新内容" || statusEl.textContent === "松开刷新") {
      setStatus("");
    }
  };

  const releasePull = async () => {
    const shouldRefresh = pullForce >= threshold && pullTicks >= 4;
    if (!shouldRefresh) {
      resetPullState();
      return;
    }

    await refreshNow();
    resetPullState();
  };

  document.addEventListener("wheel", (event) => {
    markTopReady();
    const isPullDirection = event.deltaY < 0;
    if (!isPullDirection || !canPull(event)) {
      if (pullDistance > 0 && event.deltaY > 0) resetPullState();
      return;
    }

    event.preventDefault();
    clearTimeout(releaseTimer);
    const delta = Math.min(28, Math.abs(event.deltaY));
    pullTicks += 1;
    pullForce += delta;
    const resistedDistance = maxDistance * (1 - Math.exp(-pullForce / 96));
    setPullState(resistedDistance, pullForce >= threshold);
    releaseTimer = setTimeout(releasePull, releaseIdleMs);
  }, { passive: false });
}

function updateScrollIndicator() {
  if (!scrollIndicator) return;

  const scrollTop = Math.max(window.scrollY, document.documentElement.scrollTop || 0, document.body.scrollTop || 0);
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const contentHeight = Math.max(
    document.documentElement.scrollHeight,
    document.body.scrollHeight
  );
  const maxScroll = Math.max(0, contentHeight - viewportHeight);

  if (maxScroll <= 0) {
    scrollIndicator.classList.remove("is-visible");
    return;
  }

  const trackPadding = 10;
  const trackHeight = Math.max(1, viewportHeight - trackPadding * 2);
  const thumbHeight = Math.max(28, Math.round((viewportHeight / contentHeight) * trackHeight));
  const maxTravel = Math.max(0, trackHeight - thumbHeight);
  const y = trackPadding + Math.round((scrollTop / maxScroll) * maxTravel);

  scrollIndicator.style.height = `${thumbHeight}px`;
  scrollIndicator.style.transform = `translateY(${y}px)`;
  scrollIndicator.classList.add("is-visible");
}

function renderSetupNotice() {
  summaryEl.textContent = "需要作为 Chrome 扩展运行";
  moreBtn.disabled = true;
  settingsView.hidden = true;
  setStatus("");
  feedEl.innerHTML = `
    <div class="setup-notice">
      <h2>请从 Chrome 扩展里打开</h2>
      <p>当前页面是以普通文件方式打开的，所以不能访问扩展存储、后台刷新和消息通信。</p>
      <ol>
        <li>打开 Chrome 的扩展程序页面。</li>
        <li>开启开发者模式。</li>
        <li>点击“加载已解压的扩展程序”。</li>
        <li>选择 PeeKO 扩展文件夹。</li>
        <li>安装后点击工具栏里的 PeeKO 图标。</li>
      </ol>
    </div>
  `;
}
