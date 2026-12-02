use std::{io::Cursor, sync::LazyLock, time::Duration};

const MAX_BYTES: usize = 5 * 1024 * 1024;
static DOWNLOADS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(4);
static CLIENT: LazyLock<Result<reqwest::Client, reqwest::Error>> = LazyLock::new(|| {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .redirect(reqwest::redirect::Policy::none())
        .build()
});

#[tauri::command]
pub async fn scan_comment_qr(webview: tauri::Webview, url: String) -> Result<Vec<String>, String> {
    let url = tauri::Url::parse(&url).map_err(|error| error.to_string())?;
    if webview.label() != "main" || !crate::is_weibo_image_url(&url) {
        return Err("不支持的微博评论图片".into());
    }
    let _permit = DOWNLOADS
        .acquire()
        .await
        .map_err(|error| error.to_string())?;
    let mut response = CLIENT
        .as_ref()
        .map_err(ToString::to_string)?
        .get(url)
        .header(reqwest::header::REFERER, "https://weibo.com/")
        .send()
        .await
        .map_err(|error| error.to_string())?;
    if !response.status().is_success()
        || response
            .content_length()
            .is_some_and(|size| size > MAX_BYTES as u64)
    {
        return Err("无法读取微博评论图片".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
        if bytes.len() + chunk.len() > MAX_BYTES {
            return Err("微博评论图片过大".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    tauri::async_runtime::spawn_blocking(move || decode(&bytes))
        .await
        .map_err(|error| error.to_string())?
}

fn decode(bytes: &[u8]) -> Result<Vec<String>, String> {
    let mut reader = image::ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|error| error.to_string())?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(4096);
    limits.max_image_height = Some(4096);
    limits.max_alloc = Some(64 * 1024 * 1024);
    reader.limits(limits);
    let pixels = reader
        .decode()
        .map_err(|error| error.to_string())?
        .into_luma8();
    let (width, height) = pixels.dimensions();
    let mut decoder = quircs::Quirc::default();
    Ok(decoder
        .identify(width as usize, height as usize, pixels.as_raw())
        .filter_map(Result::ok)
        .filter_map(|code| code.decode().ok())
        .filter_map(|code| String::from_utf8(code.payload).ok())
        .collect())
}
