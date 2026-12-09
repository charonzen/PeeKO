use crate::work_identity::{cache_key, WorkIdentity};
use crate::work_metadata::WorkMetadata;
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DoubanDetails {
    pub(crate) url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) imdb_id: Option<String>,
    synopsis: Option<String>,
    #[serde(default)]
    metadata: Option<WorkMetadata>,
    rating: Option<Rating>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    rating_saved_at: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    synopsis_source: Option<String>,
    #[serde(default)]
    series_synopsis: bool,
}

#[derive(Deserialize, Serialize)]
struct Rating {
    score: f32,
    stars: f32,
    votes: Option<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetailLookup {
    pub(crate) details: DoubanDetails,
    cached: bool,
    expires_at: i64,
    rating_expires_at: i64,
}

pub(crate) fn read_cache(db: &Connection, key: &str) -> rusqlite::Result<Option<DetailLookup>> {
    let retention = crate::storage::detail_cache_retention(db)?;
    crate::storage::prune_detail_cache(db, retention)?;
    let stored = db
        .query_row(
            "SELECT data, saved_at FROM douban_details WHERE work_key=?1",
            [key],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)),
        )
        .optional()?;
    Ok(stored.and_then(|(data, saved_at)| {
        let mut details: DoubanDetails = serde_json::from_str(&data).ok()?;
        let rating_saved_at = if details.url.is_some() {
            Some(*details.rating_saved_at.get_or_insert(saved_at))
        } else {
            details.rating_saved_at
        };
        Some(DetailLookup {
            details,
            cached: true,
            expires_at: (saved_at + retention) * 1000,
            rating_expires_at: rating_saved_at
                .map_or(0, |at| (at + crate::storage::RATING_CACHE_SECONDS) * 1000),
        })
    }))
}

#[cfg(target_os = "macos")]
fn write_cache(db: &Connection, key: &str, details: &DoubanDetails) -> Result<i64, String> {
    let data = serde_json::to_string(details).map_err(|error| error.to_string())?;
    let retention =
        crate::storage::detail_cache_retention(db).map_err(|error| error.to_string())?;
    let saved_at = db.query_row(
        "INSERT INTO douban_details(work_key, data, saved_at) VALUES (?1, ?2, unixepoch())
         ON CONFLICT(work_key) DO UPDATE SET data=excluded.data, saved_at=excluded.saved_at RETURNING saved_at",
        [key, &data], |row| row.get::<_, i64>(0),
    )
        .map_err(|error| error.to_string())?;
    Ok((saved_at + retention) * 1000)
}

pub fn subject_url(url: &str) -> Option<String> {
    let parsed = tauri::Url::parse(url).ok()?;
    if parsed.scheme() != "https"
        || parsed.host_str() != Some("movie.douban.com")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port().is_some()
    {
        return None;
    }
    let mut path = parsed.path_segments()?;
    if path.next()? != "subject" {
        return None;
    }
    let id = path.next()?;
    if !(5..=14).contains(&id.len()) || !id.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    Some(format!("https://movie.douban.com/subject/{id}/"))
}

pub fn synopsis_source_url(url: &str) -> Option<tauri::Url> {
    let parsed = tauri::Url::parse(url).ok()?;
    if parsed.scheme() != "https"
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port().is_some()
    {
        return None;
    }
    match parsed.host_str()? {
        "tvn.cjenm.com"
        | "watch.cjenm.com"
        | "www.cjenm.com"
        | "ocn.tving.com"
        | "www.tving.com"
        | "www.studiodragon.net"
        | "tv.apple.com"
        | "www.netflix.com"
        | "www.disneyplus.com"
        | "www.fox.com"
        | "www.foxflash.com"
        | "www.primevideo.com"
        | "www.iq.com"
        | "www.viki.com"
        | "www.bbc.co.uk"
        | "www.bbc.com"
        | "www.nhk.jp"
        | "www.fujitv.co.jp"
        | "www.tbs.co.jp"
        | "www.imdb.com"
        | "www.themoviedb.org"
        | "www.bfi.org.uk"
        | "www.yna.co.kr"
        | "www.newsis.com"
        | "sports.donga.com"
        | "www.news1.kr"
        | "variety.com"
        | "deadline.com" => Some(parsed),
        "www.apple.com" | "images.apple.com" => {
            let path = parsed.path().trim_start_matches('/');
            let press_path = path.strip_prefix("tv-pr/").or_else(|| {
                let (locale, path) = path.split_once('/')?;
                (locale.len() <= 5
                    && locale
                        .bytes()
                        .all(|byte| byte.is_ascii_alphabetic() || byte == b'-'))
                .then(|| path.strip_prefix("tv-pr/"))
                .flatten()
            });
            press_path
                .is_some_and(|path| path.starts_with("news/") || path.starts_with("originals/"))
                .then_some(parsed)
        }
        "www.ufa.de" => [
            "/presse/",
            "/produktionen/",
            "/en/press/",
            "/en/productions/",
        ]
        .iter()
        .any(|path| parsed.path().starts_with(path))
        .then_some(parsed),
        "news.coupang.com" => parsed.path().starts_with("/archives/").then_some(parsed),
        "enews.imbc.com" => parsed
            .path()
            .starts_with("/News/RetrieveNewsInfo/")
            .then_some(parsed),
        "www.filmbankmedia.com" | "www.wellgousa.com" => {
            parsed.path().starts_with("/films/").then_some(parsed)
        }
        "www.screenaustralia.gov.au" => parsed
            .path()
            .starts_with("/screen-guide/")
            .then_some(parsed),
        _ => None,
    }
}

#[tauri::command]
pub async fn lookup_douban_detail(
    app: tauri::AppHandle,
    state: tauri::State<'_, crate::AppState>,
    work: WorkIdentity,
    refresh_rating: Option<bool>,
) -> Result<Option<DetailLookup>, String> {
    let key = cache_key(&work);
    let cached = {
        let db = state.database.lock().map_err(|error| error.to_string())?;
        read_cache(&db, &key).map_err(|error| error.to_string())?
    };
    #[cfg(target_os = "macos")]
    if refresh_rating == Some(true) {
        let Some(entry) = cached.as_ref() else {
            return Ok(None);
        };
        let previous_url = entry.details.url.as_deref().and_then(subject_url);
        let api_key = crate::deepseek::app_key(&app)?;
        let (url, rating, imdb_id, metadata) = if let Some(url) = previous_url.as_deref() {
            (
                Some(url.to_owned()),
                lookup::fetch_subject_rating(&api_key, url).await?,
                None,
                None,
            )
        } else {
            let recovered = tokio::time::timeout(
                std::time::Duration::from_secs(35),
                lookup::find_douban_match(&api_key, &work, true),
            )
            .await
            .map_err(|_| "豆瓣评分匹配超时".to_owned())??;
            match recovered {
                Some(details) => (
                    details.url,
                    details.rating,
                    details.imdb_id,
                    details.metadata,
                ),
                None => (None, None, None, None),
            }
        };
        let db = state.database.lock().map_err(|error| error.to_string())?;
        let Some(mut current) = read_cache(&db, &key).map_err(|error| error.to_string())? else {
            return Ok(None);
        };
        if current.details.url.as_deref().and_then(subject_url) == previous_url {
            let now = db
                .query_row("SELECT unixepoch()", [], |row| row.get::<_, i64>(0))
                .map_err(|error| error.to_string())?;
            current.details.url = url;
            current.details.rating = rating;
            if imdb_id.is_some() {
                current.details.imdb_id = imdb_id;
            }
            if metadata.is_some() {
                current.details.metadata = metadata;
            }
            current.details.rating_saved_at = Some(now);
            current.rating_expires_at = (now + crate::storage::RATING_CACHE_SECONDS) * 1000;
            let data =
                serde_json::to_string(&current.details).map_err(|error| error.to_string())?;
            db.execute(
                "UPDATE douban_details SET data=?1 WHERE work_key=?2",
                [&data, &key],
            )
            .map_err(|error| error.to_string())?;
        }
        return Ok(Some(current));
    }

    #[cfg(target_os = "macos")]
    if let Some(url) = cached
        .as_ref()
        .filter(|entry| entry.details.metadata.is_none() && entry.details.synopsis.is_some())
        .and_then(|entry| entry.details.url.as_deref())
        .and_then(subject_url)
    {
        if let Ok(api_key) = crate::deepseek::app_key(&app) {
            if let Ok(Ok(metadata)) = tokio::time::timeout(
                std::time::Duration::from_secs(12),
                lookup::fetch_metadata(&api_key, &url),
            )
            .await
            {
                let db = state.database.lock().map_err(|error| error.to_string())?;
                let mut current = read_cache(&db, &key).map_err(|error| error.to_string())?;
                if let Some(entry) = current
                    .as_mut()
                    .filter(|entry| entry.details.url.as_deref() == Some(url.as_str()))
                {
                    entry.details.metadata = Some(metadata);
                    let data =
                        serde_json::to_string(&entry.details).map_err(|error| error.to_string())?;
                    db.execute(
                        "UPDATE douban_details SET data=?1 WHERE work_key=?2",
                        [&data, &key],
                    )
                    .map_err(|error| error.to_string())?;
                    if entry.details.synopsis.is_some() {
                        return Ok(current);
                    }
                }
            }
        }
    }

    if cached
        .as_ref()
        .is_some_and(|entry| entry.details.synopsis.is_some())
    {
        return Ok(cached);
    }
    #[cfg(target_os = "macos")]
    {
        let Ok(api_key) = crate::deepseek::app_key(&app) else {
            return Ok(cached);
        };
        let fresh = tokio::time::timeout(
            std::time::Duration::from_secs(55),
            lookup::fetch_match(
                &api_key,
                &work,
                cached
                    .as_ref()
                    .is_some_and(|entry| entry.details.url.is_some()),
            ),
        )
        .await
        .unwrap_or_else(|_| Err("简介检索超时".into()));
        let db = state.database.lock().map_err(|error| error.to_string())?;
        let cached = read_cache(&db, &key).map_err(|error| error.to_string())?;
        let mut details = match fresh {
            Ok(Some(details)) => details,
            Ok(None) => return Ok(cached),
            Err(_) if cached.is_some() => return Ok(cached),
            Err(error) => return Err(error),
        };
        if let Some(entry) = cached {
            if details.url.is_none() || details.url == entry.details.url {
                details.url = details.url.or(entry.details.url);
                if details.rating.is_none() && entry.details.rating.is_some() {
                    details.rating = entry.details.rating;
                    details.rating_saved_at = entry.details.rating_saved_at;
                }
                details.imdb_id = details.imdb_id.or(entry.details.imdb_id);
                details.metadata = details.metadata.or(entry.details.metadata);
            }
        }
        if details.url.is_none() {
            details.rating_saved_at = Some(
                db.query_row("SELECT unixepoch()", [], |row| row.get::<_, i64>(0))
                    .map_err(|error| error.to_string())?,
            );
        }
        write_cache(&db, &key, &details)?;
        let mut stored = read_cache(&db, &key).map_err(|error| error.to_string())?;
        if let Some(entry) = &mut stored {
            entry.cached = false;
        }
        return Ok(stored);
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, work, refresh_rating);
        Ok(cached)
    }
}

#[cfg(target_os = "macos")]
mod lookup;
#[cfg(target_os = "macos")]
mod matching;
#[cfg(target_os = "macos")]
mod rating;
