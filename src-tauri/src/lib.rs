use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::Manager;
mod app_updates;
#[cfg(target_os = "macos")]
mod comment_qr;
mod deepseek;
mod douban;
#[cfg(target_os = "macos")]
mod imdb;
mod work_metadata;
mod storage;
mod subscription_transfer;
mod weibo;
mod window_chrome;
mod work_identity;


#[cfg(target_os = "macos")]
mod menu_bar;
mod poster_preview;
mod notification_permissions;


struct AppState {
    database: Mutex<Connection>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Post {
    id: String,
    title: String,
    author: String,
    date: String,
    source: String,
    poster: String,
    tone: String,
    #[serde(default)]
    download_links: Vec<String>,
    #[serde(default)]
    original_url: String,
}

fn database_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    Ok(directory.join("checko.sqlite3"))
}

fn open_database(app: &tauri::AppHandle) -> Result<Connection, String> {
    let connection = Connection::open(database_path(app)?).map_err(|error| error.to_string())?;
    connection
        .execute_batch(
            "PRAGMA journal_mode = WAL;
             CREATE TABLE IF NOT EXISTS posts (
               id TEXT PRIMARY KEY,
               title TEXT NOT NULL,
               author TEXT NOT NULL,
               date TEXT NOT NULL,
               source TEXT NOT NULL,
               poster TEXT NOT NULL,
               tone TEXT NOT NULL DEFAULT '#222222',
               download_links TEXT NOT NULL DEFAULT '[]',
               original_url TEXT NOT NULL DEFAULT ''
             );
             CREATE TABLE IF NOT EXISTS preferences (
               key TEXT PRIMARY KEY,
               value TEXT NOT NULL
             );",
        )
        .map_err(|error| error.to_string())?;
    let _ = connection.execute(
        "ALTER TABLE posts ADD COLUMN download_links TEXT NOT NULL DEFAULT '[]'",
        [],
    );
    let _ = connection.execute(
        "ALTER TABLE posts ADD COLUMN original_url TEXT NOT NULL DEFAULT ''",
        [],
    );
    storage::initialize(&connection)?;
    // Remove the retired integration's locally stored credential.
    connection.execute("DELETE FROM preferences WHERE key = 'tmdbReadToken'", [])
        .map_err(|error| error.to_string())?;
    Ok(connection)
}

#[tauri::command]
fn read_watcher_state(state: tauri::State<'_, AppState>) -> Result<serde_json::Value, String> {
    let database = state.database.lock().map_err(|e| e.to_string())?;
    storage::read(&database)
}

#[tauri::command]
fn write_watcher_state(
    state: tauri::State<'_, AppState>,
    value: serde_json::Value,
) -> Result<(), String> {
    let mut database = state.database.lock().map_err(|e| e.to_string())?;
    storage::write(&mut database, value)
}

#[tauri::command]
fn list_favorites(state: tauri::State<'_, AppState>) -> Result<Vec<String>, String> {
    let db = state.database.lock().map_err(|e| e.to_string())?;
    let mut query = db
        .prepare("SELECT post_id FROM favorites")
        .map_err(|e| e.to_string())?;
    let rows = query
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_favorite(
    state: tauri::State<'_, AppState>,
    id: String,
    selected: bool,
) -> Result<(), String> {
    let db = state.database.lock().map_err(|e| e.to_string())?;
    if selected {
        db.execute("INSERT OR IGNORE INTO favorites(post_id) VALUES (?1)", [id])
    } else {
        db.execute("DELETE FROM favorites WHERE post_id=?1", [id])
    }
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn list_posts(state: tauri::State<'_, AppState>) -> Result<Vec<Post>, String> {
    let database = state.database.lock().map_err(|error| error.to_string())?;
    let mut statement = database
        .prepare(
            "SELECT id, title, author, date, source, poster, tone, download_links, original_url FROM posts ORDER BY date DESC",
        )
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([], |row| {
            Ok(Post {
                id: row.get(0)?,
                title: row.get(1)?,
                author: row.get(2)?,
                date: row.get(3)?,
                source: row.get(4)?,
                poster: row.get(5)?,
                tone: row.get(6)?,
                download_links: serde_json::from_str::<Vec<String>>(&row.get::<_, String>(7)?)
                    .unwrap_or_default(),
                original_url: row.get(8)?,
            })
        })
        .map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn save_preference(
    state: tauri::State<'_, AppState>,
    key: String,
    value: String,
) -> Result<(), String> {
    let database = state.database.lock().map_err(|error| error.to_string())?;
    database
        .execute(
            "INSERT INTO preferences (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )
        .map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let allowed = [
        "https://www.douban.com/search?",
        "https://weibo.com/",
        "https://m.weibo.cn/",
        "https://pan.quark.cn/",
        "https://pan.baidu.com/",
        "https://pan.xunlei.com/",

        "https://www.kdocs.cn/",
        "https://kdocs.cn/",
        "https://www.aliyundrive.com/",
    ];
    let app_repository = matches!(
        url.as_str(),
        "https://github.com/charonzen/PeeKO" | "https://github.com/charonzen/PeeKO/tags"
    );
    if !app_repository
        && !allowed.iter().any(|prefix| url.starts_with(prefix))
        && douban::subject_url(&url).as_deref() != Some(url.as_str())
        && douban::synopsis_source_url(&url).is_none()
    {
        return Err("unsupported external URL".into());
    }
    std::process::Command::new("open")
        .arg(url)
        .spawn()
        .map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
async fn fetch_poster(app: tauri::AppHandle, url: String) -> Result<String, String> {
    // Downloads and preview decoding must never block the native window event loop.
    static JOBS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(3);
    let _permit = JOBS.acquire().await.map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || cached_poster(app, url))
        .await.map_err(|error| error.to_string())?
}

#[tauri::command]
async fn poster_tint(app: tauri::AppHandle, url: String) -> Result<Option<String>, String> {
    static JOBS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(2);
    let _permit = JOBS.acquire().await.map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        cached_poster(app, url).map(|path| poster_preview::tint(PathBuf::from(path).as_path()))
    })
    .await
    .map_err(|error| error.to_string())?
}

fn is_weibo_image_url(url: &tauri::Url) -> bool {
    let host = url.host_str().unwrap_or("");
    url.scheme() == "https"
        && (host == "sinaimg.cn" || host.ends_with(".sinaimg.cn"))
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
}

fn cached_poster(app: tauri::AppHandle, url: String) -> Result<String, String> {
    let image_url = tauri::Url::parse(&url).map_err(|_| "unsupported image URL")?;
    if !is_weibo_image_url(&image_url) {
        return Err("unsupported image URL".into());
    }
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("posters");
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    use std::hash::{Hash, Hasher};
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    // Signed query parameters may expire; the avatar path identifies the image.
    (image_url.host_str(), image_url.path()).hash(&mut hash);
    let basename = image_url.path().rsplit('/').next().unwrap_or("poster.jpg").replace(
        |character: char| {
            !character.is_ascii_alphanumeric() && character != '.' && character != '-'
        },
        "_",
    );
    let filename = format!("{:016x}-{basename}", hash.finish());
    let path = directory.join(filename);
    if !path.exists() {
        let output = std::process::Command::new("/usr/bin/curl")
            .args([
                "-fsSL",
                "--max-time",
                "15",
                "--referer",
                "https://weibo.com/",
                "-o",
            ])
            .arg(&path)
            .arg(&url)
            .output()
            .map_err(|error| error.to_string())?;
        if !output.status.success() {
            let _ = fs::remove_file(&path);
            return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
        }
    }
    Ok(poster_preview::display_path(&path).to_string_lossy().into_owned())
}

#[cfg(target_os = "macos")]
fn show_main_window(app: &tauri::AppHandle) -> bool {
    let Some(window) = app.get_webview_window("main") else { return false; };
    if matches!(window.is_visible(), Ok(false)) {
        let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
    }
    window.show().is_ok() && window.unminimize().is_ok() && window.set_focus().is_ok()
}

#[tauri::command]
fn set_unread_work_count(app: tauri::AppHandle, count: u32) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    return menu_bar::set_unread_count(&app, count).map_err(|error| error.to_string());
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, count);
        Ok(())
    }
}

#[tauri::command]
fn report_work_changes(app: tauri::AppHandle, added: u32, updated: u32, unread: u32) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;

    let summary = match (added, updated) {
        (0, 0) => return Ok(()),
        (_, 0) => format!("新增 {added} 部作品"),
        (0, _) => format!("更新 {updated} 部已有作品"),
        _ => format!("新增 {added} 部作品，更新 {updated} 部已有作品"),
    };
    app.notification()
        .builder()
        .title("PeeKO")
        .body(format!("{summary}\n{unread} 部作品有未读更新"))
        .show()
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn preview_work_updates() -> bool {
    std::env::var("PEEKO_PREVIEW_WORK_UPDATES").as_deref() == Ok("1")
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let database = open_database(app.handle())?;
            app.manage(AppState {
                database: Mutex::new(database),
            });
            #[cfg(target_os = "macos")]
            {
                use tauri_plugin_notification::NotificationExt;

                menu_bar::setup(app)?;
                let app_handle = app.handle().clone();
                app.notification().on_action(move |action| {
                    if action.action_id() == "tap" {
                        let app = app_handle.clone();
                        let _ = app_handle.run_on_main_thread(move || {
                            show_main_window(&app);
                        });
                    }
                })?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            #[cfg(target_os = "macos")]
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    if window.hide().is_ok() {
                        api.prevent_close();
                        let _ = window
                            .app_handle()
                            .set_activation_policy(tauri::ActivationPolicy::Accessory);
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            window_chrome::window_controls_right,
            app_updates::is_current_github_release,


            list_posts,
            report_work_changes,
            notification_permissions::notification_permission,
            notification_permissions::open_notification_settings,

            set_unread_work_count,
            preview_work_updates,
            deepseek::deepseek_status,
            deepseek::bind_deepseek,
            deepseek::unbind_deepseek,
            deepseek::interpret_work_search,
            deepseek::match_work_regions,
            douban::lookup_douban_detail,
            #[cfg(target_os = "macos")]
            imdb::lookup_imdb_rating,
            save_preference,
            open_external,
            fetch_poster,
            #[cfg(target_os = "macos")]
            comment_qr::scan_comment_qr,
            poster_tint,
            subscription_transfer::export_subscriptions,
            subscription_transfer::import_subscriptions,
            subscription_transfer::import_example_subscriptions,
            read_watcher_state,
            write_watcher_state,
            list_favorites,
            set_favorite,
            weibo::ensure_weibo_session,
            weibo::set_weibo_drawer,
            weibo::open_weibo_drawer_in_browser,
            weibo::weibo_signed_in_profile,
            weibo::weibo_cookie,
            weibo::clear_weibo_session,
            weibo::desktop_fetch,
            weibo::weibo_page_fetch
        ])
        .build(tauri::generate_context!())
        .expect("failed to build PeeKO")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                show_main_window(app);
            }
        });
}
