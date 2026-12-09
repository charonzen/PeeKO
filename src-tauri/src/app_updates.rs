use std::time::Duration;

const LATEST_RELEASE: &str = "https://api.github.com/repos/charonzen/PeeKO/releases/latest";

fn stable_version(tag: &str) -> Option<[u64; 3]> {
    let version = tag.strip_prefix('v').unwrap_or(tag);
    let mut parts = version.split('.');
    let mut numbers = [0; 3];
    for number in &mut numbers {
        let part = parts.next()?;
        if part.is_empty() || !part.bytes().all(|byte| byte.is_ascii_digit()) {
            return None;
        }
        *number = part.parse().ok()?;
    }
    parts.next().is_none().then_some(numbers)
}

#[derive(serde::Deserialize)]
struct GithubRelease {
    tag_name: String,
}

// Older releases only have a DMG. When the updater manifest is missing,
// distinguish that case from an unavailable update on a later release.
#[tauri::command]
pub async fn is_current_github_release() -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        let latest = reqwest::Client::builder()
            .user_agent(concat!("PeeKO/", env!("CARGO_PKG_VERSION")))
            .timeout(Duration::from_secs(8))
            .build()
            .map_err(|error| error.to_string())?
            .get(LATEST_RELEASE)
            .send()
            .await
            .map_err(|error| error.to_string())?
            .error_for_status()
            .map_err(|error| error.to_string())?
            .json::<GithubRelease>()
            .await
            .map_err(|error| error.to_string())?;
        Ok(stable_version(&latest.tag_name)
            .zip(stable_version(env!("CARGO_PKG_VERSION")))
            .is_some_and(|(latest, current)| latest <= current))
    }
    #[cfg(not(target_os = "macos"))]
    Ok(false)
}
