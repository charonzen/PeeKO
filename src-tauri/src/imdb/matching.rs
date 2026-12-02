use crate::work_identity::{name_key, title_keys, WorkIdentity};
use regex::Regex;
use serde_json::Value;
use std::{collections::BTreeSet, sync::LazyLock};

pub(super) fn title_id(raw: &str) -> Option<String> {
    let url = tauri::Url::parse(raw).ok()?;
    if url.scheme() != "https"
        || !matches!(url.host_str(), Some("www.imdb.com" | "imdb.com"))
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return None;
    }
    let mut parts = url.path_segments()?;
    if parts.next()? != "title" {
        return None;
    }
    let id = parts.next()?;
    valid_title_id(id).then(|| id.to_owned())
}

pub(super) fn valid_title_id(id: &str) -> bool {
    id.strip_prefix("tt").is_some_and(|digits| {
        (7..=12).contains(&digits.len()) && digits.bytes().all(|b| b.is_ascii_digit())
    })
}

pub(crate) fn douban_imdb_id(content: &str) -> Option<String> {
    static LABEL: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)^[* _-]*(?:IMDb|IMDb\s*(?:编号|链接))[*_]*\s*[:：]\s*[*_]*\s*(?:\[|<)?((?:https://(?:www\.)?imdb\.com/title/)?tt[0-9]{7,12})\b").unwrap()
    });
    let ids: BTreeSet<_> = content
        .lines()
        .take_while(|line| !line.contains("剧情简介"))
        .filter_map(|line| LABEL.captures(line.trim()))
        .filter_map(|capture| {
            let raw = &capture[1];
            if valid_title_id(raw) {
                Some(raw.to_owned())
            } else {
                title_id(raw)
            }
        })
        .collect();
    (ids.len() == 1).then(|| ids.into_iter().next()).flatten()
}

pub(super) fn matching_movie_id(results: &Value, title: &str, year: u16) -> Option<String> {
    let name = name_key(title);
    let mut matches: BTreeSet<_> = results
        .as_array()?
        .iter()
        .filter(|item| item["qid"] == "movie" && item["y"].as_u64() == Some(u64::from(year)))
        .filter(|item| {
            item["l"]
                .as_str()
                .is_some_and(|label| name_key(label) == name)
        })
        .filter_map(|item| item["id"].as_str().filter(|id| valid_title_id(id)))
        .collect();
    (matches.len() == 1).then(|| matches.pop_first().unwrap().to_owned())
}

pub(super) fn matching_id(results: &Value, work: &WorkIdentity) -> Option<String> {
    static HEADING: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)^(.+?)\s*[(（](?:(TV (?:mini[ -]?)?series|TV Movie|TV Special)\s+)?(\d{4})(?:(\s*[-–—−]\s*)(\d{4})?)?\s*[)）]").unwrap()
    });
    let names = title_keys(work);
    let mut matches = BTreeSet::new();
    for result in results.as_array().into_iter().flatten() {
        let Some(id) = result["url"].as_str().and_then(title_id) else {
            continue;
        };
        let Some(heading) = result["title"]
            .as_str()
            .and_then(|title| HEADING.captures(title))
        else {
            continue;
        };
        let title = name_key(&heading[1]);
        if title.is_empty() || !names.contains(&title) {
            continue;
        }
        let Ok(start) = heading[3].parse::<u16>() else {
            continue;
        };
        let series = heading
            .get(2)
            .is_some_and(|kind| kind.as_str().to_ascii_lowercase().ends_with("series"))
            || (heading.get(2).is_none() && heading.get(4).is_some());
        let end = heading
            .get(5)
            .and_then(|year| year.as_str().parse::<u16>().ok());
        let matches_year = work.year.is_none_or(|year| {
            if work.season.is_some_and(|season| season > 1) {
                year >= start && end.is_none_or(|end| year <= end)
            } else {
                year == start
            }
        });
        if matches_year && (work.season.is_none() || series) {
            matches.insert(id);
        }
    }
    (matches.len() == 1).then(|| matches.pop_first()).flatten()
}
