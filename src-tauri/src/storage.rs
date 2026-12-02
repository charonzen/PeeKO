use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};

const DAY_SECONDS: i64 = 86_400;
pub(crate) const RATING_CACHE_SECONDS: i64 = 36 * 60 * 60;

pub fn detail_cache_retention(db: &Connection) -> rusqlite::Result<i64> {
    let days = db
        .query_row(
            "SELECT CAST(json_extract(value, '$.contentRangeDays') AS INTEGER)
         FROM preferences WHERE key='watcherState'",
            [],
            |row| row.get::<_, Option<i64>>(0),
        )
        .optional()?
        .flatten();
    Ok(match days {
        Some(60) => 60 * DAY_SECONDS,
        Some(90) => 90 * DAY_SECONDS,
        _ => 30 * DAY_SECONDS,
    })
}

pub fn prune_detail_cache(db: &Connection, retention: i64) -> rusqlite::Result<usize> {
    db.execute(
        "DELETE FROM douban_details WHERE saved_at <= unixepoch() - ?1",
        [retention],
    )
}

pub fn initialize(db: &Connection) -> Result<(), String> {
    db.execute_batch("CREATE TABLE IF NOT EXISTS subscriptions(uid TEXT PRIMARY KEY, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS collected_posts(id TEXT PRIMARY KEY, account_uid TEXT NOT NULL, data TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS collected_posts_account ON collected_posts(account_uid);
        CREATE TABLE IF NOT EXISTS favorites(post_id TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS imdb_ratings(work_key TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS douban_details(work_key TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at INTEGER NOT NULL DEFAULT 0);")
        .map_err(|e| e.to_string())?;
    let has_saved_at = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('douban_details') WHERE name='saved_at')",
        [], |row| row.get::<_, bool>(0),
    ).map_err(|e| e.to_string())?;
    if !has_saved_at {
        db.execute(
            "ALTER TABLE douban_details ADD COLUMN saved_at INTEGER NOT NULL DEFAULT 0",
            [],
        )
        .map_err(|e| e.to_string())?;
    }
    // Older rows have no fetch timestamp. Start their retention at migration.
    db.execute_batch(
        "UPDATE douban_details SET saved_at=unixepoch() WHERE saved_at=0;
        CREATE INDEX IF NOT EXISTS douban_details_saved_at ON douban_details(saved_at);",
    )
    .map_err(|e| e.to_string())?;
    let retention = detail_cache_retention(db).map_err(|e| e.to_string())?;
    prune_detail_cache(db, retention).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn read(db: &Connection) -> Result<Value, String> {
    let meta = db
        .query_row(
            "SELECT value FROM preferences WHERE key='watcherState'",
            [],
            |r| r.get::<_, String>(0),
        )
        .ok();
    let mut state: Value = match meta {
        Some(s) => serde_json::from_str(&s).map_err(|e| e.to_string())?,
        None => json!({}),
    };
    for (field, table) in [("accounts", "subscriptions"), ("posts", "collected_posts")] {
        let mut statement = db
            .prepare(&format!("SELECT data FROM {table} ORDER BY rowid"))
            .map_err(|e| e.to_string())?;
        let rows = statement
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        let mut values = Vec::new();
        for row in rows {
            values.push(
                serde_json::from_str::<Value>(&row.map_err(|e| e.to_string())?)
                    .map_err(|e| e.to_string())?,
            );
        }
        state[field] = json!(values);
    }
    if state.get("schemaVersion").is_none() {
        let mut statement = db
            .prepare("SELECT id,title,author,date,poster,download_links,original_url FROM posts")
            .map_err(|e| e.to_string())?;
        let rows = statement.query_map([], |r| Ok(json!({"id":r.get::<_,String>(0)?,"title":r.get::<_,String>(1)?,"author":r.get::<_,String>(2)?,"date":r.get::<_,String>(3)?,"poster":r.get::<_,String>(4)?,"downloadLinks":serde_json::from_str::<Value>(&r.get::<_,String>(5)?).unwrap_or(json!([])),"url":r.get::<_,String>(6)?}))).map_err(|e| e.to_string())?;
        state["legacyPosts"] = json!(rows
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?);
    }
    Ok(state)
}

pub fn write(db: &mut Connection, state: Value) -> Result<(), String> {
    let accounts = state["accounts"].as_array().ok_or("订阅数据格式错误")?;
    let posts = state["posts"].as_array().ok_or("微博数据格式错误")?;
    let uids: std::collections::HashSet<&str> =
        accounts.iter().filter_map(|a| a["uid"].as_str()).collect();
    if uids.len() != accounts.len()
        || uids
            .iter()
            .any(|uid| uid.is_empty() || !uid.bytes().all(|b| b.is_ascii_digit()))
    {
        return Err("订阅 UID 重复或无效".into());
    }
    let tx = db.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM subscriptions", [])
        .map_err(|e| e.to_string())?;
    for account in accounts {
        tx.execute(
            "INSERT INTO subscriptions(uid,data) VALUES (?1,?2)",
            params![account["uid"].as_str(), account.to_string()],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.execute("DELETE FROM collected_posts", [])
        .map_err(|e| e.to_string())?;
    for post in posts {
        let uid = post["accountUid"].as_str().ok_or("微博缺少账号 UID")?;
        if !uids.contains(uid) {
            return Err("微博不属于当前订阅账号".into());
        }
        let id = post["id"]
            .as_str()
            .filter(|id| !id.is_empty())
            .ok_or("微博 ID 无效")?;
        tx.execute(
            "INSERT INTO collected_posts(id,account_uid,data) VALUES (?1,?2,?3)",
            params![id, uid, post.to_string()],
        )
        .map_err(|e| e.to_string())?;
    }
    let mut meta = state.clone();
    meta.as_object_mut()
        .ok_or("状态格式错误")?
        .remove("accounts");
    meta.as_object_mut().unwrap().remove("posts");
    meta.as_object_mut().unwrap().remove("legacyPosts");
    meta["schemaVersion"] = json!(1);
    tx.execute("INSERT INTO preferences(key,value) VALUES ('watcherState',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[meta.to_string()]).map_err(|e| e.to_string())?;
    let retention = detail_cache_retention(&tx).map_err(|e| e.to_string())?;
    prune_detail_cache(&tx, retention).map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn database() -> Connection {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE preferences(key TEXT PRIMARY KEY,value TEXT); CREATE TABLE posts(id TEXT,title TEXT,author TEXT,date TEXT,poster TEXT,download_links TEXT,original_url TEXT);").unwrap();
        initialize(&db).unwrap();
        db
    }
    #[test]
    fn roundtrip_and_delete_account_posts() {
        let mut db = database();
        write(&mut db,json!({"accounts":[{"uid":"123"}],"posts":[{"id":"p1","accountUid":"123"}],"contentRangeDays":60})).unwrap();
        assert_eq!(read(&db).unwrap()["posts"].as_array().unwrap().len(), 1);
        write(&mut db, json!({"accounts":[],"posts":[]})).unwrap();
        assert_eq!(read(&db).unwrap()["posts"], json!([]));
    }
    #[test]
    fn invalid_write_rolls_back() {
        let mut db = database();
        write(&mut db, json!({"accounts":[{"uid":"123"}],"posts":[]})).unwrap();
        assert!(write(
            &mut db,
            json!({"accounts":[],"posts":[{"id":"bad","accountUid":"123"}]})
        )
        .is_err());
        assert_eq!(read(&db).unwrap()["accounts"][0]["uid"], "123");
    }

    #[test]
    fn detail_cache_prunes_when_content_range_is_shortened() {
        let mut db = database();
        let settings = |days| json!({"accounts":[], "posts":[], "contentRangeDays":days});
        assert_eq!(detail_cache_retention(&db).unwrap(), 30 * DAY_SECONDS);
        write(&mut db, settings(90)).unwrap();
        db.execute(
            "INSERT INTO douban_details(work_key,data,saved_at) VALUES
                ('older','{}',unixepoch()-70*86400),
                ('middle','{}',unixepoch()-45*86400),
                ('recent','{}',unixepoch()-10*86400)",
            [],
        )
        .unwrap();
        write(&mut db, settings(60)).unwrap();
        let count = |db: &Connection| {
            db.query_row("SELECT COUNT(*) FROM douban_details", [], |row| {
                row.get::<_, i64>(0)
            })
            .unwrap()
        };
        assert_eq!(count(&db), 2);
        write(&mut db, settings(30)).unwrap();
        assert_eq!(count(&db), 1);
        write(&mut db, settings(90)).unwrap();
        assert_eq!(count(&db), 1);
    }

    #[test]
    fn migration_preserves_existing_details_and_stamps_them_once() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(
            "CREATE TABLE preferences(key TEXT PRIMARY KEY,value TEXT);
            CREATE TABLE douban_details(work_key TEXT PRIMARY KEY, data TEXT NOT NULL);
            INSERT INTO douban_details VALUES ('existing', '{\"synopsis\":\"保留\"}');",
        )
        .unwrap();
        initialize(&db).unwrap();
        let timestamp = || {
            db.query_row(
                "SELECT saved_at FROM douban_details WHERE work_key='existing'",
                [],
                |row| row.get::<_, i64>(0),
            )
            .unwrap()
        };
        assert!(timestamp() > 0);
        db.execute(
            "UPDATE douban_details SET saved_at=unixepoch()-100 WHERE work_key='existing'",
            [],
        )
        .unwrap();
        let saved_at = timestamp();
        initialize(&db).unwrap();
        assert_eq!(timestamp(), saved_at);
    }
}
