use super::*;

#[test]
fn official_suggestion_matches_bilingual_title_but_not_wrong_year_or_later_season() {
    let mut work = WorkIdentity {
        title: "大叔再出招".into(),
        original_title: "오십프로".into(),
        year: Some(2026),
        season: None,
    };
    let results = json!([
        {"url":"https://movie.douban.com/subject/12345678/?suggest=test","title":"大叔再出招外传","year":"2026"},
        {"url":"https://movie.douban.com/subject/37435811/?suggest=test","title":"大叔再出招","sub_title":"오십프로","year":"2026"}
    ]);
    let candidates = candidates(&results, &work);
    let subject = &candidates[0];
    assert_eq!(subject.url, "https://movie.douban.com/subject/37435811/");
    assert!(verified_suggestion(subject, &work));
    assert!(!verified_suggestion(&candidates[1], &work));
    work.season = Some(2);
    assert!(!verified_suggestion(subject, &work));
    work.season = None;
    work.year = Some(2025);
    assert!(!verified_suggestion(subject, &work));
    assert_eq!(
        rating("# 大叔再出招 오십프로 (2026)\n### 豆瓣评分\n评分: 6.4 (800 人评价)\n## 剧情简介")
            .unwrap()
            .score,
        6.4
    );
}

#[test]
fn official_year_distinguishes_unlabeled_and_compact_seasons() {
    let work = WorkIdentity {
        title: "碰撞搜查线2".into(),
        original_title: "크래시".into(),
        year: Some(2026),
        season: None,
    };
    let result = json!([
        {"url":"https://movie.douban.com/subject/36996291/","title":"碰撞搜查线 第二季","sub_title":"크래시 시즌2","year":"2026"}
    ]);
    assert!(verified_suggestion(&candidates(&result, &work)[0], &work));
}

#[test]
fn matched_season_blank_score_is_unrated_but_loading_page_is_not() {
    let sample = "# 波西·杰克逊 第三季 Percy Jackson and the Olympians Season 3 (2026)\n### 豆瓣评分\n评分:   \n☆☆☆☆☆ 0.0 / 5 星\n## 短评\n有人打了 10 分";
    assert!(matches!(subject_rating(sample), Ok(None)));
    assert!(subject_rating("### 豆瓣评分\n评分:\n## 内容加载中").is_err());
    assert!(subject_rating("加载中").is_err());
    assert_eq!(
        subject_rating("### 豆瓣评分\n评分: 6.4 (800 人评价)")
            .unwrap()
            .unwrap()
            .score,
        6.4
    );
    let work = WorkIdentity {
        title: "波西·杰克逊".into(),
        original_title: "Percy Jackson and the Olympians".into(),
        year: Some(2026),
        season: Some(3),
    };
    let results = json!([
        {"title":"波西·杰克逊 第一季","year":"2023","url":"https://movie.douban.com/subject/35073141/"},
        {"title":"波西·杰克逊 第二季","year":"2025","url":"https://movie.douban.com/subject/36768941/"},
        {"title":"波西·杰克逊 第三季","year":"2026","url":"https://movie.douban.com/subject/37273884/"}
    ]);
    let matching = candidates(&results, &work);
    assert_eq!(matching.len(), 1);
    assert!(verified_suggestion(&matching[0], &work));
    assert_eq!(
        matching[0].url,
        "https://movie.douban.com/subject/37273884/"
    );
}

#[test]
fn ratings_come_only_from_douban_rating_section() {
    let example = "### 豆瓣评分\n评分: 7.7 (1066 人评价)\n★★★★☆ 4.0 / 5 星\n### 短评\n我打 10 分";
    let parsed = rating(example).unwrap();
    assert_eq!(
        (parsed.score, parsed.stars, parsed.votes),
        (7.7, 4.0, Some(1066))
    );
    assert!(rating("### 豆瓣评分\n暂无评分\n### 短评\n评分: 10.0").is_none());
}

#[test]
fn indexed_subject_summary_is_used_when_fetch_only_returns_a_loading_page() {
    let work = WorkIdentity {
        title: "只是营业而已".into(),
        original_title: "営業ですから".into(),
        year: Some(2026),
        season: None,
    };
    let url = "https://movie.douban.com/subject/38554654/";
    let summary = "# 只是营业而已 営業ですから (2026)\n### 豆瓣评分\n暂无评分\n## 剧情简介\n两个大学生假扮情侣。\n## 短评\n网友评论";
    let results = json!([
        {"url": format!("{url}comments"), "title": "只是营业而已 短评", "summary": "## 剧情简介\n用户评论"},
        {"url": url, "title": "只是营业而已 営業ですから", "summary": summary}
    ]);
    let candidates = candidates(&results, &work);
    assert_eq!(candidates.len(), 1);
    let (metadata, plot, score) = detail_sections("豆瓣\n载入中 ...", candidates[0].summary);
    assert!(metadata.contains("(2026)"));
    assert_eq!(plot, "两个大学生假扮情侣。");
    assert!(score.is_none());
    let (_, plot, _) = detail_sections("## 剧情简介\n已获取正文。", candidates[0].summary);
    assert_eq!(plot, "已获取正文。");
}

#[test]
fn douban_metadata_without_a_plot_is_kept_for_matching() {
    let content =
        "# 日落之前 Before Dawn (2024)\n上映日期: 2024-04-04\n### 豆瓣评分\n☆☆☆☆☆ 0.0 / 5 星";
    let (metadata, plot, score) = detail_sections(content, "");
    assert_eq!(metadata, content);
    assert!(plot.is_empty() && score.is_none());
    assert!(synopsis_source_url(
        "https://www.filmbankmedia.com/films/archive/details/52379-before-dawn-2024/"
    )
    .is_some());
    assert!(synopsis_source_url("https://www.wellgousa.com/films/before-dawn").is_some());
    assert!(
        synopsis_source_url("https://www.wellgousa.com.example.org/films/before-dawn").is_none()
    );
}

#[test]
fn alternate_title_keeps_the_release_year_and_other_sources_need_a_trusted_host() {
    let work = WorkIdentity {
        title: "炙热的告别".into(),
        original_title: "뜨거운 안녕".into(),
        year: Some(2026),
        season: None,
    };
    assert_eq!(lookup_names(&work), ["炙热的告别", "뜨거운 안녕"]);
    assert_eq!(
        query("뜨거운 안녕", &work, "site:movie.douban.com"),
        "뜨거운 안녕 2026 site:movie.douban.com"
    );
    let suggestions = json!([
        {"url":"https://movie.douban.com/subject/20399271/", "title":"温暖的告别", "year":"2013"},
        {"url":"https://movie.douban.com/subject/37151882/?suggest=abc", "title":"热烈的告别", "year":"2026"}
    ]);
    let matches = candidates(&suggestions, &work);
    assert_eq!(matches.len(), 1);
    assert_eq!(matches[0].url, "https://movie.douban.com/subject/37151882/");
    let sites = json!([
        {"url":"https://tvn.cjenm.com.example.org/fake", "title":"뜨거운 안녕"},
        {"url":"https://www.yna.co.kr/view/123", "title":"뜨거운 안녕报道"},
        {"url":"https://tvn.cjenm.com/ko/happyanding/", "title":"뜨거운 안녕 | tvN"}
    ]);
    let sites = public_sources(&sites, &work, None);
    assert_eq!(sites.len(), 2);
    assert_eq!(sites[0].0.host_str(), Some("tvn.cjenm.com"));
}

#[test]
fn search_keeps_the_season_in_the_titles_own_language() {
    assert_eq!(
        season_title("辛普森一家", Some(38)),
        "辛普森一家 第三十八季"
    );
    assert_eq!(
        season_title("The Simpsons", Some(38)),
        "The Simpsons Season 38"
    );
    assert_eq!(season_title("뜨거운 안녕", Some(2)), "뜨거운 안녕 시즌 2");
}

#[test]
fn korean_publisher_results_use_the_canonical_article() {
    let work = WorkIdentity {
        title: "浪漫的绝对值".into(),
        original_title: "로맨스의 절댓값".into(),
        year: Some(2026),
        season: None,
    };
    let results = json!([
        {"url":"https://news.coupang.com/archives/60362/?print=pdf#1", "title":"로맨스의 절댓값 공개일 확정"},
        {"url":"https://news.coupang.com/archives/60362/", "title":"로맨스의 절댓값"},
        {"url":"https://news.coupang.com/?s=drama", "title":"로맨스의 절댓값"}
    ]);
    let sources = public_sources(&results, &work, None);
    assert_eq!(sources.len(), 1);
    assert_eq!(
        sources[0].0.as_str(),
        "https://news.coupang.com/archives/60362/"
    );
}

#[test]
fn official_apple_press_and_ufa_production_pages_can_supply_synopses() {
    assert!(synopsis_source_url("https://www.apple.com/tv-pr/originals/wheres-wanda/").is_some());
    assert!(
        synopsis_source_url("https://images.apple.com/uk/tv-pr/news/2026/wheres-wanda/").is_some()
    );
    assert!(synopsis_source_url("https://www.ufa.de/en/productions/wheres-wanda").is_some());
    assert!(synopsis_source_url("https://www.apple.com/shop/buy-iphone/").is_none());
    assert!(
        synopsis_source_url("https://www.apple.com.example.org/tv-pr/originals/wheres-wanda/")
            .is_none()
    );
}

#[test]
fn subject_links_are_canonical_and_conflicting_seasons_are_rejected() {
    assert_eq!(
        subject_url("https://movie.douban.com/subject/37489171/celebrities").as_deref(),
        Some("https://movie.douban.com/subject/37489171/")
    );
    assert!(subject_url("https://movie.douban.com.example.org/subject/37489171/").is_none());
    let work = WorkIdentity {
        title: "律界战争".into(),
        original_title: "War".into(),
        year: Some(2026),
        season: Some(1),
    };
    let mut found = Extracted {
        same_work: true,
        title: Some("律界战争".into()),
        original_title: None,
        year: Some(2026),
        season: Some(2),
        synopsis: None,
    };
    assert!(!matches_extracted_work(&work, &found));
    found.season = Some(1);
    assert!(matches_extracted_work(&work, &found));
}

#[test]
fn season_labels_in_localized_and_original_titles_are_normalized() {
    let work = WorkIdentity {
        title: "波西·杰克逊".into(),
        original_title: "Percy Jackson and the Olympians".into(),
        year: Some(2026),
        season: Some(3),
    };
    let mut found = Extracted {
        same_work: true,
        title: Some("波西·杰克逊 第三季".into()),
        original_title: Some("Percy Jackson and the Olympians Season 3".into()),
        year: Some(2026),
        season: Some(3),
        synopsis: None,
    };
    assert!(matches_extracted_work(&work, &found));
    found.season = None;
    assert!(matches_extracted_work(&work, &found));
    found.title = None;
    assert!(matches_extracted_work(&work, &found));
    found.original_title = Some("Percy Jackson and the Olympians (Season 2)".into());
    found.season = Some(3);
    assert!(!matches_extracted_work(&work, &found));
}

#[test]
fn saved_details_survive_reopening_database_and_respect_work_year_and_season() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("cache.sqlite3");
    let mut work = WorkIdentity {
        title: "律界战争".into(),
        original_title: "War".into(),
        year: Some(2026),
        season: Some(1),
    };
    let saved = DoubanDetails {
        metadata: None,
        url: Some("https://movie.douban.com/subject/37489171/".into()),
        imdb_id: None,
        synopsis: Some("示例剧情简介".into()),
        rating: None,
        rating_saved_at: None,
        synopsis_source: None,
        series_synopsis: false,
    };
    {
        let db = Connection::open(&path).unwrap();
        db.execute(
            "CREATE TABLE preferences(key TEXT PRIMARY KEY,value TEXT NOT NULL)",
            [],
        )
        .unwrap();
        crate::storage::initialize(&db).unwrap();
        assert!(read_cache(&db, &cache_key(&work)).unwrap().is_none());
        write_cache(&db, &cache_key(&work), &saved).unwrap();
    }
    let db = Connection::open(path).unwrap();
    assert_eq!(
        read_cache(&db, &cache_key(&work))
            .unwrap()
            .unwrap()
            .details
            .synopsis,
        saved.synopsis
    );
    work.season = Some(2);
    assert!(read_cache(&db, &cache_key(&work)).unwrap().is_none());
    work.season = Some(1);
    work.year = Some(2027);
    assert!(read_cache(&db, &cache_key(&work)).unwrap().is_none());
}
