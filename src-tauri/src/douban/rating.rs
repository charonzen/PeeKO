use super::Rating;
use regex::Regex;
use std::sync::LazyLock;

pub(super) fn subject_rating(content: &str) -> Result<Option<Rating>, String> {
    if let Some(score) = rating(content) {
        return Ok(Some(score));
    }
    let block = section(content, "豆瓣评分");
    let explicitly_unrated = ["暂无评分", "尚无评分", "评价人数不足"]
        .iter()
        .any(|text| block.contains(text));
    // The syndicated subject format renders a blank score with an empty five-star row.
    let blank_score = block
        .lines()
        .any(|line| matches!(line.trim(), "评分:" | "评分：" | "豆瓣评分:" | "豆瓣评分："));
    let empty_stars = block.lines().any(|line| {
        let row = line.split_whitespace().collect::<String>();
        matches!(row.as_str(), "☆☆☆☆☆0.0/5星" | "☆☆☆☆☆0/5星")
    });
    if explicitly_unrated || (blank_score && empty_stars) {
        Ok(None)
    } else {
        Err("暂未获取到豆瓣评分".into())
    }
}

pub(super) fn section(content: &str, label: &str) -> String {
    content
        .lines()
        .skip_while(|line| !line.trim_start().starts_with('#') || !line.contains(label))
        .skip(1)
        .take_while(|line| !line.trim_start().starts_with('#'))
        .collect::<Vec<_>>()
        .join("\n")
}

pub(super) fn rating(content: &str) -> Option<Rating> {
    static SCORE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?m)^\s*\*{0,2}(?:豆瓣)?评分\s*[:：]\s*\*{0,2}(\d{1,2}(?:\.\d+)?)\b|(?m)^\s*\*{0,2}(\d{1,2}\.\d+)\*{0,2}\s*(?:\(|$)").unwrap()
    });
    static VOTES: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"([0-9][0-9,]*)\s*人评价").unwrap());
    static STARS: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"([0-5](?:\.\d+)?)\s*/\s*5\s*星").unwrap());
    let block = section(content, "豆瓣评分");
    if ["暂无评分", "尚无评分", "评价人数不足"]
        .iter()
        .any(|text| block.contains(text))
    {
        return None;
    }
    let score_match = SCORE.captures(&block)?;
    let score: f32 = score_match
        .get(1)
        .or_else(|| score_match.get(2))?
        .as_str()
        .parse()
        .ok()?;
    let votes = VOTES
        .captures(&block)
        .and_then(|value| value[1].replace(',', "").parse().ok());
    if !(0.0 < score && score <= 10.0) || votes == Some(0) {
        return None;
    }
    let stars = STARS
        .captures(&block)
        .and_then(|value| value[1].parse::<f32>().ok())
        .filter(|value| (0.0..=5.0).contains(value))
        .unwrap_or(score / 2.0);
    Some(Rating {
        score,
        stars,
        votes,
    })
}
