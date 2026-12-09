use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    sync::atomic::{AtomicU64, Ordering},
    time::Duration,
};
use tauri::{Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

static REQUEST_ID: AtomicU64 = AtomicU64::new(1);

fn is_weibo(host: &str) -> bool {
    host == "weibo.com"
        || host.ends_with(".weibo.com")
        || host == "weibo.cn"
        || host.ends_with(".weibo.cn")
}

fn checked_url(value: &str) -> Result<Url, String> {
    let url = Url::parse(value).map_err(|_| "链接无效")?;
    let host = url.host_str().ok_or("链接缺少域名")?;
    let external = [
        "t.cn",
        "kdocs.cn",
        "pan.quark.cn",
        "pan.baidu.com",
        "pan.xunlei.com",
        "www.aliyundrive.com",
        "docs.qq.com",
        "mp.weixin.qq.com",
    ];
    if url.scheme() != "https"
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || !(is_weibo(host)
            || host == "dexter-s02e01.surge.sh"
            || external
                .iter()
                .any(|h| host == *h || host.ends_with(&format!(".{h}"))))
    {
        return Err("不支持此链接域名，已跳过外部网页抓取".into());
    }
    Ok(url)
}

fn safe_headers(headers: &HashMap<String, String>) -> HashMap<String, String> {
    headers
        .iter()
        .filter(|(k, v)| {
            [
                "accept",
                "x-xsrf-token",
                "x-requested-with",
                "client-version",
                "mweibo-pwa",
            ]
            .contains(&k.to_lowercase().as_str())
                && !v.contains(['\r', '\n'])
        })
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect()
}

fn session_window(app: &tauri::AppHandle, mobile: bool) -> Result<WebviewWindow, String> {
    let label = if mobile {
        "weibo-mobile"
    } else {
        "weibo-session"
    };
    if let Some(window) = app.get_webview_window(label) {
        return Ok(window);
    }
    let handle = app.clone();
    let target = if mobile {
        "https://m.weibo.cn/"
    } else {
        "https://weibo.com/"
    };
    let window = WebviewWindowBuilder::new(
        app,
        label,
        WebviewUrl::External(Url::parse(target).unwrap()),
    )
    .title("PeeKO - 登录微博")
    .inner_size(1000., 760.)
    .visible(false)
    .focused(false)
    .on_navigation(session_navigation)
    .build()
    .map_err(|e| e.to_string())?;
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            if let Some(w) = handle.get_webview_window(label) {
                let _ = w.hide();
            }
        }
    });
    Ok(window)
}

fn session_navigation(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str().is_some_and(|host| {
            is_weibo(host) || host == "sina.com.cn" || host.ends_with(".sina.com.cn")
        })
}

const WEIBO_DRAWER_LABEL: &str = "weibo-drawer";

fn open_in_browser(url: &Url) -> Result<(), String> {
    if !matches!(url.scheme(), "https" | "http")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("无效的浏览器链接".into());
    }
    std::process::Command::new("/usr/bin/open")
        .arg(url.as_str())
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn open_weibo_drawer_in_browser(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    fallback_url: Option<String>,
) -> Result<(), String> {
    if webview.label() != "main" {
        return Err("此操作仅在主界面可用".into());
    }
    if let Some(url) = app
        .get_webview(WEIBO_DRAWER_LABEL)
        .and_then(|drawer| drawer.url().ok())
        .filter(session_navigation)
    {
        return open_in_browser(&url);
    }
    let url = checked_url(fallback_url.as_deref().unwrap_or("https://weibo.com/"))?;
    if !url.host_str().is_some_and(is_weibo) {
        return Err("抽屉仅支持微博链接".into());
    }
    open_in_browser(&url)
}

const DRAWER_LINKS: &str = r#"
document.addEventListener('click', event => {
  const link = event.target.closest?.('a[href]');
  const href = link?.getAttribute('href');
  if (!event.isTrusted || !href || href.startsWith('#')) return;
  const url = new URL(link.href, location.href);
  if (!['http:', 'https:'].includes(url.protocol)) return;
  const isLogin = /^(?:passport|login|auth)\./.test(url.hostname)
    || (url.origin === location.origin && /^\/(?:login|signin|oauth2)(?:\/|$)/i.test(url.pathname));
  if (isLogin) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  window.open(url.href, '_blank', 'noopener');
}, true);
"#;

#[derive(serde::Deserialize)]
pub struct DrawerBounds {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[tauri::command]
pub async fn set_weibo_drawer(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    bounds: Option<DrawerBounds>,
    url: Option<String>,
) -> Result<(), String> {
    if webview.label() != "main" {
        return Err("此操作仅在主界面可用".into());
    }
    let existing = app.get_webview(WEIBO_DRAWER_LABEL);
    let Some(bounds) = bounds else {
        return existing.map_or(Ok(()), |drawer| drawer.close().map_err(|e| e.to_string()));
    };
    let position = tauri::LogicalPosition::new(bounds.x, bounds.y);
    let size = tauri::LogicalSize::new(bounds.width, bounds.height);
    if let Some(drawer) = existing {
        return drawer
            .set_bounds(tauri::Rect {
                position: position.into(),
                size: size.into(),
            })
            .map_err(|e| e.to_string());
    }
    // The default persistent WKWebView store is shared with the collector window.
    session_window(&app, false)?;
    let window = app.get_window("main").ok_or("未找到主窗口")?;
    let target = checked_url(url.as_deref().unwrap_or("https://weibo.com/"))?;
    if !target.host_str().is_some_and(is_weibo) {
        return Err("抽屉仅支持微博链接".into());
    }
    let builder =
        tauri::webview::WebviewBuilder::new(WEIBO_DRAWER_LABEL, WebviewUrl::External(target))
            .focused(false)
            .on_navigation(session_navigation)
            .initialization_script(DRAWER_LINKS)
            .on_new_window(|url, _| {
                let _ = open_in_browser(&url);
                tauri::webview::NewWindowResponse::Deny
            });
    window
        .add_child(builder, position, size)
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn ensure_weibo_session(app: tauri::AppHandle, show: bool) -> Result<(), String> {
    let window = session_window(&app, false)?;
    if show {
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn clear_weibo_session(app: tauri::AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let window = app.get_webview_window("main").ok_or("未找到主窗口")?;
        let cookies = window.cookies().map_err(|error| error.to_string())?;
        for cookie in cookies {
            if cookie.domain().is_some_and(|domain| is_weibo(domain.trim_start_matches('.'))) {
                window.delete_cookie(cookie).map_err(|error| error.to_string())?;
            }
        }
        Ok(())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn weibo_cookie(
    app: tauri::AppHandle,
    url: String,
    name: String,
) -> Result<String, String> {
    let url = checked_url(&url)?;
    if !is_weibo(url.host_str().unwrap_or("")) || !["SUB", "XSRF-TOKEN"].contains(&name.as_str()) {
        return Err("不允许读取此 Cookie".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let window = app
            .get_webview_window("weibo-session")
            .ok_or("请先登录微博")?;
        let cookies = window.cookies_for_url(url).map_err(|e| e.to_string())?;
        Ok(cookies
            .into_iter()
            .find(|c| c.name() == name)
            .map(|c| c.value().to_owned())
            .unwrap_or_default())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn desktop_fetch(
    app: tauri::AppHandle,
    url: String,
    headers: HashMap<String, String>,
    credentials: bool,
    timeout_ms: u64,
) -> Result<Value, String> {
    let url = checked_url(&url)?;
    tauri::async_runtime::spawn_blocking(move || fetch(&app, url, headers, credentials, timeout_ms))
        .await
        .map_err(|e| e.to_string())?
}

fn fetch(
    app: &tauri::AppHandle,
    mut url: Url,
    headers: HashMap<String, String>,
    credentials: bool,
    timeout_ms: u64,
) -> Result<Value, String> {
    let directory = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("requests");
    fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let path = directory.join(format!(
        "{}-{}.tmp",
        std::process::id(),
        REQUEST_ID.fetch_add(1, Ordering::Relaxed)
    ));
    struct Cleanup(std::path::PathBuf);
    impl Drop for Cleanup {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.0);
        }
    }
    let _cleanup = Cleanup(path.clone());
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&path)
            .map_err(|e| e.to_string())?;
    }
    let started = std::time::Instant::now();
    for _ in 0..6 {
        let remaining =
            Duration::from_millis(timeout_ms.clamp(1000, 20000)).saturating_sub(started.elapsed());
        if remaining.is_zero() {
            return Err("请求超时".into());
        }
        let mut cmd = std::process::Command::new("/usr/bin/curl");
        cmd.args(["-sS","--proto","=https","--max-filesize","2000000","--connect-timeout","8","--max-time"])
            .arg(format!("{:.2}",remaining.as_secs_f64())).args(["-A","Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15","-o"])
            .arg(&path).args(["-w","%{json}"]);
        let weibo = is_weibo(url.host_str().unwrap_or(""));
        if weibo {
            for (key, value) in safe_headers(&headers) {
                cmd.arg("-H").arg(format!("{key}: {value}"));
            }
            cmd.args(["--referer", "https://weibo.com/"]);
            if credentials {
                let window = app
                    .get_webview_window("weibo-session")
                    .ok_or("请先在设置中登录微博")?;
                let cookies = window
                    .cookies_for_url(url.clone())
                    .map_err(|e| e.to_string())?;
                let cookie = cookies
                    .iter()
                    .map(|c| format!("{}={}", c.name(), c.value()))
                    .collect::<Vec<_>>()
                    .join("; ");
                if !cookie.is_empty() {
                    cmd.arg("--cookie").arg(cookie);
                }
            }
        }
        let output = cmd.arg(url.as_str()).output().map_err(|e| e.to_string())?;
        if !output.status.success() {
            return Err(format!(
                "网络请求失败：{}",
                String::from_utf8_lossy(&output.stderr).trim()
            ));
        }
        let meta: Value = serde_json::from_slice(&output.stdout).map_err(|e| e.to_string())?;
        let status = meta["http_code"]
            .as_u64()
            .or_else(|| meta["response_code"].as_u64())
            .unwrap_or(0);
        if (300..400).contains(&status) {
            if let Some(next) = meta["redirect_url"].as_str().filter(|s| !s.is_empty()) {
                url = checked_url(next)?;
                continue;
            }
        }
        let bytes = fs::read(&path).map_err(|e| e.to_string())?;
        if bytes.len() > 2_000_000 {
            return Err("网页内容过大".into());
        }
        return Ok(
            json!({"status":status,"url":url.as_str(),"text":String::from_utf8_lossy(&bytes),"contentType":meta["content_type"].as_str().unwrap_or("")}),
        );
    }
    Err("网页跳转次数过多".into())
}

async fn evaluate(window: &WebviewWindow, script: String) -> Result<Value, String> {
    let (sender, receiver) = tokio::sync::oneshot::channel();
    let sender = std::sync::Mutex::new(Some(sender));
    window
        .eval_with_callback(script, move |result| {
            if let Some(s) = sender.lock().unwrap().take() {
                let _ = s.send(result);
            }
        })
        .map_err(|e| e.to_string())?;
    let result = tokio::time::timeout(Duration::from_secs(3), receiver)
        .await
        .map_err(|_| "微博页面没有响应")?
        .map_err(|e| e.to_string())?;
    serde_json::from_str(&result).map_err(|e| format!("页面结果无效：{e}"))
}

#[tauri::command]
pub async fn weibo_signed_in_profile(app: tauri::AppHandle) -> Result<Value, String> {
    let window = session_window(&app, false)?;
    if window.url().map_err(|e| e.to_string())?.host_str() != Some("weibo.com") {
        return Ok(Value::Null);
    }
    evaluate(
        &window,
        r#"(() => {
      const store = document.querySelector('#app')?.__vue_app__?.config.globalProperties.$store;
      const config = store?.state?.config?.config || window.$CONFIG;
      const user = config?.user;
      const uid = String(config?.uid || user?.idstr || user?.uid || user?.id || '');
      return /^\d+$/.test(uid) ? { uid, screenName:user?.screen_name || config?.nick || '' } : null;
    })()"#
            .into(),
    )
    .await
}

#[tauri::command]
pub async fn weibo_page_fetch(
    app: tauri::AppHandle,
    url: String,
    headers: HashMap<String, String>,
) -> Result<Value, String> {
    let url = checked_url(&url)?;
    if !is_weibo(url.host_str().unwrap_or("")) {
        return Err("页面请求仅支持微博域名".into());
    }
    let window = session_window(&app, url.host_str() == Some("m.weibo.cn"))?;
    let expected = if url.host_str() == Some("m.weibo.cn") {
        "m.weibo.cn"
    } else {
        "weibo.com"
    };
    let ready_deadline = tokio::time::Instant::now() + Duration::from_secs(5);
    while tokio::time::Instant::now() < ready_deadline {
        let current = window.url().map_err(|e| e.to_string())?;
        if current.host_str() == Some(expected)
            && evaluate(&window, "document.readyState === 'complete'".into())
                .await
                .unwrap_or(json!(false))
                == json!(true)
        {
            break;
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    if window.url().map_err(|e| e.to_string())?.host_str() != Some(expected) {
        return Err("请完成微博登录后重试".into());
    }
    let key = format!("__checko_{}", REQUEST_ID.fetch_add(1, Ordering::Relaxed));
    let options = json!({"url":url.as_str(),"headers":safe_headers(&headers)});
    let script = format!(
        r#"(() => {{ const key={key:?}, options={options}; window[key]=null; (async()=>{{const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),15000);try {{const response=await fetch(options.url,{{credentials:'include',headers:options.headers,signal:controller.signal}});const text=(await response.text()).slice(0,2000000);window[key]={{status:response.status,url:response.url,text,contentType:response.headers.get('content-type')||''}};}}catch(e){{window[key]={{error:String(e.message||e)}};}}finally{{clearTimeout(timer);setTimeout(()=>delete window[key],30000);}}}})();return true; }})()"#
    );
    evaluate(&window, script).await?;
    let response_deadline = tokio::time::Instant::now() + Duration::from_secs(17);
    while tokio::time::Instant::now() < response_deadline {
        let value = evaluate(&window, format!("window[{key:?}] || null")).await?;
        if !value.is_null() {
            let _ = window.eval(format!("delete window[{key:?}]"));
            if let Some(error) = value["error"].as_str() {
                return Err(error.into());
            }
            return Ok(value);
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    let _ = window.eval(format!("delete window[{key:?}]"));
    Err("微博页面请求超时".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn urls_are_restricted() {
        assert!(checked_url("https://weibo.com/ajax/statuses/mymblog?uid=123").is_ok());
        assert!(checked_url("https://dexter-s02e01.surge.sh/").is_ok());
        for u in [
            "https://unrelated.surge.sh/",
            "http://weibo.com/",
            "https://weibo.com.evil.test/",
            "https://127.0.0.1/",
            "https://user:pass@weibo.com/",
        ] {
            assert!(checked_url(u).is_err());
        }
    }
}
