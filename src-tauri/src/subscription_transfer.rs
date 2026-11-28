use crate::{storage, AppState};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::io::Read;
use tauri_plugin_dialog::DialogExt;

const FORMAT: &str = "peeko-subscriptions";
const VERSION: u32 = 1;
const MAX_FILE_BYTES: u64 = 1024 * 1024;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Account {
    uid: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    screen_name: String,
}

#[derive(Deserialize, Serialize)]
struct SubscriptionFile {
    format: String,
    version: u32,
    accounts: Vec<Account>,
}

impl SubscriptionFile {
    fn from_state(state: &Value) -> Self {
        let accounts = state["accounts"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|account| {
                let uid = account["uid"].as_str()?.to_owned();
                let screen_name = account["screenName"]
                    .as_str()
                    .unwrap_or_default()
                    .to_owned();
                Some(Account { uid, screen_name })
            })
            .collect();
        Self {
            format: FORMAT.into(),
            version: VERSION,
            accounts,
        }
    }

    fn parse(bytes: &[u8]) -> Result<Self, String> {
        let file: Self =
            serde_json::from_slice(bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes))
                .map_err(|_| "无法读取订阅列表，请选择 PeeKO 导出的 JSON 文件".to_owned())?;
        if file.format != FORMAT || file.version != VERSION {
            return Err("此订阅列表的格式或版本不受支持".into());
        }
        if file.accounts.iter().any(|account| {
            let uid = account.uid.as_bytes();
            !(5..=20).contains(&uid.len())
                || !uid.iter().all(u8::is_ascii_digit)
                || account.screen_name.chars().count() > 160
        }) {
            return Err("订阅列表里有无效的微博 UID 或昵称".into());
        }
        Ok(file)
    }
}

#[tauri::command]
pub async fn export_subscriptions(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<bool, String> {
    let file = {
        let db = state.database.lock().map_err(|error| error.to_string())?;
        SubscriptionFile::from_state(&storage::read(&db)?)
    };
    let Some(path) = app
        .dialog()
        .file()
        .add_filter("JSON", &["json"])
        .set_file_name("PeeKO-订阅列表.json")
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = path.into_path().map_err(|error| error.to_string())?;
    let bytes = serde_json::to_vec_pretty(&file).map_err(|error| error.to_string())?;
    std::fs::write(path, bytes).map_err(|error| format!("无法保存订阅列表：{error}"))?;
    Ok(true)
}

#[derive(Serialize)]
pub(crate) struct ImportResult {
    added: usize,
    skipped: usize,
    state: Value,
}

#[tauri::command]
pub async fn import_subscriptions(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<Option<ImportResult>, String> {
    let Some(path) = app
        .dialog()
        .file()
        .add_filter("JSON", &["json"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = path.into_path().map_err(|error| error.to_string())?;
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .and_then(|file| file.take(MAX_FILE_BYTES + 1).read_to_end(&mut bytes))
        .map_err(|error| format!("无法读取订阅列表：{error}"))?;
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err("订阅列表文件超过 1 MB".into());
    }
    let file = SubscriptionFile::parse(&bytes)?;
    let mut db = state.database.lock().map_err(|error| error.to_string())?;
    merge_subscriptions(&mut db, file).map(Some)
}

#[tauri::command]
pub fn import_example_subscriptions(
    state: tauri::State<'_, AppState>,
) -> Result<ImportResult, String> {
    let file = SubscriptionFile::parse(include_bytes!("example_subscriptions.json"))?;
    let mut db = state.database.lock().map_err(|error| error.to_string())?;
    merge_subscriptions(&mut db, file)
}

fn merge_subscriptions(
    db: &mut rusqlite::Connection,
    file: SubscriptionFile,
) -> Result<ImportResult, String> {
    let tx = db.transaction().map_err(|error| error.to_string())?;
    let mut added = 0;
    for account in &file.accounts {
        let uid = &account.uid;
        let data = serde_json::json!({
            "uid": uid, "screenName": account.screen_name,
            "profileUrl": format!("https://weibo.com/u/{uid}")
        });
        added += tx
            .execute(
                "INSERT INTO subscriptions(uid,data) VALUES (?1,?2) ON CONFLICT(uid) DO NOTHING",
                rusqlite::params![uid, data.to_string()],
            )
            .map_err(|error| error.to_string())?;
    }
    let state = storage::read(&tx)?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok(ImportResult {
        added,
        skipped: file.accounts.len() - added,
        state,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_exports_only_public_account_fields() {
        let file = SubscriptionFile::from_state(&serde_json::json!({
            "accounts": [{"uid":"12345","screenName":"测试","lastContainerid":"hidden"}],
            "posts": [{"textHtml":"hidden"}],
            "linkedWeiboAccount": {"anything":"hidden"}
        }));
        let exported = serde_json::to_vec(&file).unwrap();
        assert!(!String::from_utf8_lossy(&exported).contains("hidden"));
        assert_eq!(
            SubscriptionFile::parse(&exported).unwrap().accounts[0].uid,
            "12345"
        );
    }

    #[test]
    fn rejects_invalid_uids_and_incompatible_versions() {
        assert!(SubscriptionFile::parse(
            br#"{"format":"peeko-subscriptions","version":1,"accounts":[{"uid":"abcde"}]}"#
        )
        .is_err());
        assert!(SubscriptionFile::parse(
            br#"{"format":"peeko-subscriptions","version":2,"accounts":[]}"#
        )
        .is_err());
    }

    #[test]
    fn import_merges_by_uid_without_replacing_existing_account_data() {
        let mut db = rusqlite::Connection::open_in_memory().unwrap();
        db.execute_batch(
            "CREATE TABLE preferences(key TEXT PRIMARY KEY,value TEXT NOT NULL);
            INSERT INTO preferences VALUES('watcherState','{\"schemaVersion\":1}');",
        )
        .unwrap();
        storage::initialize(&db).unwrap();
        let existing = r#"{"uid":"12345","screenName":"保留","lastContainerid":"cursor"}"#;
        db.execute(
            "INSERT INTO subscriptions VALUES (?1,?2)",
            ["12345", existing],
        )
        .unwrap();
        let file = SubscriptionFile::parse(br#"{"format":"peeko-subscriptions","version":1,"accounts":[{"uid":"12345","screenName":"duplicate"},{"uid":"67890","screenName":"new"},{"uid":"67890"}]}"#).unwrap();
        let result = merge_subscriptions(&mut db, file).unwrap();
        assert_eq!((result.added, result.skipped), (1, 2));
        assert_eq!(result.state["accounts"][0]["lastContainerid"], "cursor");
        assert_eq!(
            result.state["accounts"][1]["profileUrl"],
            "https://weibo.com/u/67890"
        );
    }
}
