use crate::douban;
use crate::work_identity::{cache_key, lookup_names, WorkIdentity};
use crate::work_metadata::WorkMetadata;
use flate2::read::GzDecoder;
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    io::{BufRead, BufReader},
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::Mutex;

mod matching;
pub(crate) use matching::douban_imdb_id;
use matching::{matching_id, matching_movie_id, title_id, valid_title_id};

const RATINGS_URL: &str = "https://datasets.imdbws.com/title.ratings.tsv.gz";
const MAX_COMPRESSED_SIZE: usize = 32 * 1024 * 1024;
type RatingsFile = (Instant, Arc<[u8]>);
static RATINGS: Mutex<Option<RatingsFile>> = Mutex::const_new(None);

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImdbRating {
    score: Option<f32>,
    votes: Option<u32>,
    url: String,
    series: bool,
    #[serde(default)]
    metadata: Option<WorkMetadata>,
    #[serde(default)]
    expires_at: i64,
}

async fn ratings_file() -> Result<Arc<[u8]>, String> {
    let mut file = RATINGS.lock().await;
    if let Some((loaded, bytes)) = &*file {
        if loaded.elapsed() < Duration::from_secs(86_400) {
            return Ok(bytes.clone());
        }
    }
    let bytes = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?
        .get(RATINGS_URL)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    if bytes
        .content_length()
        .is_some_and(|size| size > MAX_COMPRESSED_SIZE as u64)
    {
        return Err("IMDb 评分数据过大".into());
    }
    let bytes: Arc<[u8]> = Arc::from(bytes.bytes().await.map_err(|e| e.to_string())?.as_ref());
    if bytes.len() > MAX_COMPRESSED_SIZE || !bytes.starts_with(&[0x1f, 0x8b]) {
        return Err("IMDb 评分数据格式有误".into());
    }
    *file = Some((Instant::now(), bytes.clone()));
    Ok(bytes)
}

fn read_rating(file: &[u8], id: &str) -> std::io::Result<Option<(f32, u32)>> {
    let mut reader = BufReader::new(GzDecoder::new(file));
    let mut line = String::new();
    while reader.read_line(&mut line)? != 0 {
        if let Some(fields) = line
            .strip_prefix(id)
            .and_then(|rest| rest.strip_prefix('\t'))
        {
            return Ok(fields
                .trim_end()
                .split_once('\t')
                .and_then(|(score, votes)| {
                    let score = score.parse::<f32>().ok()?;
                    let votes = votes.parse::<u32>().ok()?;
                    ((1.0..=10.0).contains(&score) && votes > 0).then_some((score, votes))
                }));
        }
        line.clear();
    }
    Ok(None)
}

async fn find_imdb_movie(work: &WorkIdentity) -> Option<String> {
    let year = work.year.filter(|_| work.season.is_none())?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(3))
        .build()
        .ok()?;
    for title in lookup_names(work).into_iter().rev() {
        let mut url = tauri::Url::parse("https://v3.sg.media-imdb.com/suggestion/x/").ok()?;
        url.path_segments_mut()
            .ok()?
            .pop_if_empty()
            .push(&format!("{title}.json"));
        let Ok(response) = client
            .get(url)
            .send()
            .await
            .and_then(|r| r.error_for_status())
        else {
            continue;
        };
        if let Ok(response) = response.json::<serde_json::Value>().await {
            if let Some(id) = matching_movie_id(&response["d"], title, year) {
                return Some(id);
            }
        }
    }
    None
}

async fn search_imdb_id(key: &str, work: &WorkIdentity) -> Result<Option<String>, String> {
    let year = work
        .year
        .filter(|_| work.season.is_none_or(|season| season == 1));
    let mut id = None;
    for title in lookup_names(work).into_iter().rev() {
        let year = year.map(|year| year.to_string()).unwrap_or_default();
        let kind = if work.season.is_some() {
            "TV Series"
        } else {
            ""
        };
        let query = format!("\"{title}\" {year} {kind} site:imdb.com/title");
        let response =
            crate::deepseek::post_json("v1/tools/search", key, json!({ "query":query, "count":8 }))
                .await?;
        id = matching_id(&response["results"], work);
        if id.is_some() {
            break;
        }
    }
    Ok(id)
}

async fn fetch_rating(id: String, series: bool) -> ImdbRating {
    let rating = match ratings_file().await {
        Ok(file) => {
            let rating_id = id.clone();
            tauri::async_runtime::spawn_blocking(move || read_rating(&file, &rating_id))
                .await
                .ok()
                .and_then(Result::ok)
                .flatten()
        }
        Err(_) => None,
    };
    ImdbRating {
        score: rating.map(|(score, _)| score),
        votes: rating.map(|(_, votes)| votes),
        url: format!("https://www.imdb.com/title/{id}/"),
        series,
        metadata: None,
        expires_at: 0,
    }
}

#[tauri::command]
pub async fn lookup_imdb_rating(
    app: tauri::AppHandle,
    state: tauri::State<'_, crate::AppState>,
    work: WorkIdentity,
) -> Result<Option<ImdbRating>, String> {
    let work_key = cache_key(&work);
    let key = format!("v2:{work_key}");
    let (cached, douban) = {
        let db = state.database.lock().map_err(|e| e.to_string())?;
        let retention = crate::storage::RATING_CACHE_SECONDS;
        db.execute(
            "DELETE FROM imdb_ratings WHERE saved_at <= unixepoch() - ?1",
            [retention],
        )
        .map_err(|e| e.to_string())?;
        let cached = db
            .query_row(
                "SELECT data, saved_at FROM imdb_ratings WHERE work_key=?1",
                [&key],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?
            .and_then(|(data, saved_at)| {
                let mut rating = serde_json::from_str::<ImdbRating>(&data).ok()?;
                rating.expires_at = (saved_at + retention) * 1000;
                Some(rating)
            });
        let douban = douban::read_cache(&db, &work_key)
            .map_err(|e| e.to_string())?
            .map(|entry| entry.details);
        (cached, douban)
    };
    let confirmed = douban
        .as_ref()
        .and_then(|detail| detail.imdb_id.as_deref())
        .filter(|id| valid_title_id(id));
    let api_key = crate::deepseek::app_key(&app).ok();
    let cached = cached
        .filter(|rating| confirmed.is_none_or(|id| title_id(&rating.url).as_deref() == Some(id)));
    let imdb_metadata = |url: String| {
        let key = api_key.clone();
        async move {
            #[cfg(target_os = "macos")]
            {
                let key = key?;
                tokio::time::timeout(Duration::from_secs(18), WorkMetadata::from_imdb(&key, &url))
                    .await
                    .ok()?
                    .ok()
            }
            #[cfg(not(target_os = "macos"))]
            {
                let _ = (url, key);
                None
            }
        }
    };
    if let Some(mut rating) = cached {
        if rating.metadata.is_none() {
            rating.metadata = imdb_metadata(rating.url.clone()).await;
            if rating.metadata.is_some() {
                let data = serde_json::to_string(&rating).map_err(|e| e.to_string())?;
                let db = state.database.lock().map_err(|e| e.to_string())?;
                let saved_at = rating.expires_at / 1000 - crate::storage::RATING_CACHE_SECONDS;
                db.execute(
                    "UPDATE imdb_ratings SET data=?1 WHERE work_key=?2 AND saved_at=?3",
                    rusqlite::params![data, key, saved_at],
                )
                .map_err(|e| e.to_string())?;
            }
        }
        return Ok(Some(rating));
    }
    let find_id = async {
        if let Some(id) = confirmed {
            return Ok(Some(id.to_owned()));
        }
        if let Some(id) = find_imdb_movie(&work).await {
            return Ok(Some(id));
        }
        let Some(api_key) = api_key.as_deref() else {
            return Ok(None);
        };
        // Old cached Douban entries lack the IMDb metadata field.
        if let Some(url) = douban
            .as_ref()
            .and_then(|detail| detail.url.as_deref())
            .and_then(douban::subject_url)
        {
            let page = tokio::time::timeout(
                Duration::from_secs(6),
                crate::deepseek::post_json("v1/tools/fetch", api_key, json!({ "url":url })),
            )
            .await;
            if let Ok(Ok(page)) = page {
                if let Some(id) = page["content"].as_str().and_then(douban_imdb_id) {
                    return Ok(Some(id));
                }
            }
        }
        search_imdb_id(api_key, &work).await
    };
    let id = tokio::time::timeout(Duration::from_secs(35), find_id)
        .await
        .map_err(|_| "IMDb 条目匹配超时".to_owned())??;
    let mut rating = if let Some(id) = id {
        let url = format!("https://www.imdb.com/title/{id}/");
        let metadata_task = tauri::async_runtime::spawn(imdb_metadata(url));
        let mut rating = fetch_rating(id, work.season.is_some()).await;
        rating.metadata = metadata_task.await.ok().flatten();
        Some(rating)
    } else {
        None
    };
    if let Some(rating) = rating.as_mut().filter(|rating| rating.score.is_some()) {
        let data = serde_json::to_string(rating).map_err(|e| e.to_string())?;
        let db = state.database.lock().map_err(|e| e.to_string())?;
        let retention = crate::storage::RATING_CACHE_SECONDS;
        let saved_at = db.query_row(
            "INSERT INTO imdb_ratings(work_key, data, saved_at) VALUES (?1, ?2, unixepoch())
             ON CONFLICT(work_key) DO UPDATE SET data=excluded.data, saved_at=excluded.saved_at RETURNING saved_at",
            [&key, &data],
            |row| row.get::<_, i64>(0),
        ).map_err(|e| e.to_string())?;
        rating.expires_at = (saved_at + retention) * 1000;
    }
    Ok(rating)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn douban_cross_reference_reads_only_the_metadata_field() {
        assert_eq!(douban_imdb_id("片名\n* IMDb: [tt37972251](https://www.imdb.com/title/tt37972251/)\n### 剧情简介\nIMDb: tt1234567").as_deref(), Some("tt37972251"));
        assert_eq!(
            douban_imdb_id("**IMDb**：https://www.imdb.com/title/tt12324366/").as_deref(),
            Some("tt12324366")
        );
        assert_eq!(douban_imdb_id("IMDb: tt37972251\nIMDb: tt12324366"), None);
        assert_eq!(douban_imdb_id("### 剧情简介\nIMDb: tt1234567"), None);
        assert_eq!(
            douban_imdb_id("IMDb: https://example.com/title/tt1234567"),
            None
        );
    }

    #[test]
    fn movie_suggestions_require_an_unambiguous_title_year_and_type() {
        let mut results = json!([
            {"id":"tt45368240", "l":"You Can See Everything", "qid":"movie", "y":2026},
            {"id":"tt2123965", "l":"I Can See Everything", "qid":"short", "y":2008},
            {"id":"tt1234567", "l":"You Can See Everything", "qid":"tvSeries", "y":2026},
            {"id":"tt1234568", "l":"You Can See Everything", "qid":"movie", "y":2018}
        ]);
        assert_eq!(
            matching_movie_id(&results, "You Can See Everything", 2026).as_deref(),
            Some("tt45368240")
        );
        results
            .as_array_mut()
            .unwrap()
            .push(json!({"id":"tt1234569", "l":"You Can See Everything", "qid":"movie", "y":2026}));
        assert_eq!(
            matching_movie_id(&results, "You Can See Everything", 2026),
            None
        );
    }

    #[test]
    fn imdb_matching_rejects_remakes_and_episode_headings() {
        let work: WorkIdentity = serde_json::from_value(json!({
            "title":"示例", "originalTitle":"Example", "year":2025, "season":3
        }))
        .unwrap();
        let results = json!([
            {"title":"Example (TV Series 2010–2012) - IMDb", "url":"https://www.imdb.com/title/tt1234567/"},
            {"title":"Example (2025) - IMDb", "url":"https://www.imdb.com/title/tt1234568/"},
            {"title":"Example (TV Series 2023– ) - IMDb", "url":"https://www.imdb.com/title/tt1234569/"},
            {"title":"Example（2023 – ） - IMDb", "url":"https://www.imdb.com/title/tt1234569/ratings/"},
        ]);
        assert_eq!(matching_id(&results, &work).as_deref(), Some("tt1234569"));
    }
}
