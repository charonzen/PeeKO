use serde::{Deserialize, Serialize};
#[cfg(target_os = "macos")]
use {regex::Regex, std::sync::LazyLock};

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkIdentity {
    pub(crate) title: String,
    pub(crate) original_title: String,
    pub(crate) year: Option<u16>,
    pub(crate) season: Option<u16>,
}

pub(crate) fn name_key(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

pub(crate) fn cache_key(work: &WorkIdentity) -> String {
    format!(
        "{}:{}:{}",
        name_key(&work.title),
        work.year.unwrap_or_default(),
        work.season.unwrap_or_default()
    )
}

#[cfg(target_os = "macos")]
pub(crate) fn split_season(name: &str) -> (&str, Option<u16>) {
    static SUFFIX: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)\s*[（(]?\s*(?:第\s*([0-9]+|[一二三四五六七八九十两兩]+)\s*季|\bseason\s*([0-9]+))\s*[）)]?\s*$").unwrap()
    });
    let Some(suffix) = SUFFIX.captures(name) else {
        return (name, None);
    };
    let label = suffix.get(1).or_else(|| suffix.get(2)).unwrap().as_str();
    let digit = |text: &str| -> Option<u16> {
        ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"]
            .iter()
            .position(|value| *value == text)
            .map(|value| value as u16)
            .or_else(|| matches!(text, "两" | "兩").then_some(2))
    };
    let season = label.parse().ok().or_else(|| {
        if let Some((tens, ones)) = label.split_once('十') {
            return Some(
                10 * if tens.is_empty() { 1 } else { digit(tens)? }
                    + if ones.is_empty() { 0 } else { digit(ones)? },
            );
        }
        digit(label)
    });
    match season {
        Some(value) => (name[..suffix.get(0).unwrap().start()].trim(), Some(value)),
        None => (name, None),
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn lookup_names(work: &WorkIdentity) -> Vec<&str> {
    let title = work.title.trim();
    let original = work.original_title.trim();
    let mut names = vec![title];
    if !original.is_empty() && name_key(original) != name_key(title) {
        names.push(original);
    }
    names.retain(|name| !name.is_empty());
    names
}

#[cfg(target_os = "macos")]
pub(crate) fn season_title(name: &str, season: Option<u16>) -> String {
    let name = name.chars().take(70).collect::<String>();
    let Some(season) = season else {
        return name;
    };
    if has_hangul(&name) {
        return format!("{name} 시즌 {season}");
    }
    if name.chars().any(|c| ('\u{3040}'..='\u{30ff}').contains(&c)) {
        return format!("{name} シーズン{season}");
    }
    if !name.chars().any(|c| ('\u{3400}'..='\u{9fff}').contains(&c)) {
        return format!("{name} Season {season}");
    }
    let digits = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
    let label = match season {
        1..=9 => digits[usize::from(season)].into(),
        10..=99 => {
            let tens = if season < 20 {
                ""
            } else {
                digits[usize::from(season / 10)]
            };
            format!("{tens}十{}", digits[usize::from(season % 10)])
        }
        _ => season.to_string(),
    };
    format!("{name} 第{label}季")
}

#[cfg(target_os = "macos")]
pub(crate) fn has_hangul(name: &str) -> bool {
    name.chars().any(|c| ('\u{ac00}'..='\u{d7a3}').contains(&c))
}

#[cfg(target_os = "macos")]
pub(crate) fn title_keys(work: &WorkIdentity) -> [String; 2] {
    [&work.title, &work.original_title].map(|name| name_key(split_season(name).0))
}
