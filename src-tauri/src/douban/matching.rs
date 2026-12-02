use super::{subject_url, synopsis_source_url};
use crate::work_identity::{lookup_names, name_key, split_season, title_keys, WorkIdentity};
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashSet;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Extracted {
    pub(super) same_work: bool,
    pub(super) title: Option<String>,
    pub(super) original_title: Option<String>,
    pub(super) year: Option<u16>,
    pub(super) season: Option<u16>,
    pub(super) synopsis: Option<String>,
}

pub(super) fn matches_extracted_work(work: &WorkIdentity, extracted: &Extracted) -> bool {
    if !extracted.same_work || work.year.is_some_and(|year| Some(year) != extracted.year) {
        return false;
    }
    let aliases = [
        extracted.title.as_deref(),
        extracted.original_title.as_deref(),
    ]
    .map(|name| split_season(name.unwrap_or_default()));
    let known_seasons = [extracted.season, aliases[0].1, aliases[1].1];
    if work.season.is_some_and(|season| {
        !known_seasons.contains(&Some(season))
            || known_seasons
                .into_iter()
                .flatten()
                .any(|found| found != season)
    }) {
        return false;
    }

    let names = title_keys(work);
    aliases
        .into_iter()
        .map(|(name, _)| name_key(name))
        .any(|name| !name.is_empty() && names.contains(&name))
}

pub(super) struct SubjectCandidate<'a> {
    pub(super) url: String,
    pub(super) title: &'a str,
    pub(super) summary: &'a str,
    pub(super) suggestion_year: Option<u16>,
    suggestion_subtitle: &'a str,
}

// The official suggestion API supplies dedicated title, original title and year fields.
pub(super) fn verified_suggestion(candidate: &SubjectCandidate<'_>, work: &WorkIdentity) -> bool {
    if work.year.is_none() || candidate.suggestion_year != work.year {
        return false;
    }
    let (title, season) = split_season(candidate.title);
    let subtitle = split_season(candidate.suggestion_subtitle);
    let known_season = season.or(subtitle.1);
    if season
        .zip(subtitle.1)
        .is_some_and(|(left, right)| left != right)
        || work
            .season
            .zip(known_season)
            .is_some_and(|(expected, found)| expected != found)
    {
        return false;
    }
    if work
        .season
        .is_some_and(|number| number > 1 && season.is_none() && subtitle.1.is_none())
    {
        return false;
    }
    let names = title_keys(work);
    let title = name_key(title);
    let original = name_key(subtitle.0);
    let matches_numbered_title =
        known_season.is_some_and(|number| names.contains(&format!("{title}{number}")));
    !title.is_empty()
        && (names.contains(&title)
            || matches_numbered_title
            || (!original.is_empty() && names.contains(&original)))
}

pub(super) fn candidates<'a>(results: &'a Value, work: &WorkIdentity) -> Vec<SubjectCandidate<'a>> {
    let title = name_key(&work.title);
    let original = name_key(&work.original_title);
    let mut candidates = results
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|result| {
            let source = result.get("url")?.as_str()?;
            let suggestion_year = result["year"]
                .as_str()
                .and_then(|year| year.parse::<u16>().ok());
            if work
                .year
                .zip(suggestion_year)
                .is_some_and(|(expected, found)| expected != found)
            {
                return None;
            }
            let url = subject_url(source)?;
            let main_page =
                source.split(['?', '#']).next()?.trim_end_matches('/') == url.trim_end_matches('/');
            let candidate_title = result["title"].as_str().unwrap_or_default();
            let name = name_key(candidate_title);
            let relevant = (!title.is_empty() && name.contains(&title))
                || (!original.is_empty() && name.contains(&original));
            let summary = if main_page {
                result["summary"].as_str().unwrap_or_default()
            } else {
                ""
            };
            Some((
                (!relevant, !main_page),
                SubjectCandidate {
                    url,
                    title: candidate_title,
                    summary,
                    suggestion_year,
                    suggestion_subtitle: result["sub_title"].as_str().unwrap_or_default(),
                },
            ))
        })
        .collect::<Vec<_>>();
    candidates.sort_by_key(|(rank, candidate)| (!verified_suggestion(candidate, work), *rank));
    let mut seen = HashSet::new();
    candidates
        .into_iter()
        .map(|(_, candidate)| candidate)
        .filter(|candidate| seen.insert(candidate.url.clone()))
        .take(2)
        .collect()
}

pub(super) fn public_sources<'a>(
    results: &'a Value,
    work: &WorkIdentity,
    filter: Option<&dyn Fn(&tauri::Url) -> bool>,
) -> Vec<(tauri::Url, &'a Value)> {
    let names = lookup_names(work)
        .into_iter()
        .map(name_key)
        .collect::<Vec<_>>();
    let mut seen = HashSet::new();
    let mut sources = results
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|result| {
            let mut url = synopsis_source_url(result["url"].as_str()?)?;
            if filter.is_some_and(|filter| !filter(&url)) {
                return None;
            }
            let title = name_key(result["title"].as_str()?);
            if !names
                .iter()
                .any(|name| !name.is_empty() && title.contains(name))
            {
                return None;
            }
            url.set_fragment(None);
            if url.host_str() == Some("news.coupang.com") {
                url.set_query(None);
            }
            if !seen.insert(url.clone()) {
                return None;
            }
            Some((url, result))
        })
        .collect::<Vec<_>>();
    sources.sort_by_key(|(url, _)| {
        matches!(
            url.host_str(),
            Some(
                "www.yna.co.kr"
                    | "www.newsis.com"
                    | "sports.donga.com"
                    | "www.news1.kr"
                    | "variety.com"
                    | "deadline.com"
            )
        )
    });
    sources.truncate(3);
    sources
}
