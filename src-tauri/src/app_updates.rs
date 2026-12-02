use std::{path::Path, time::Duration};

const TAGS_ENDPOINT: &str = "repos/charonzen/PeeKO/tags?per_page=100";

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

#[tauri::command]
pub async fn check_app_update() -> Result<Option<String>, String> {
    let gh = [
        "/opt/homebrew/bin/gh",
        "/usr/local/bin/gh",
        "/opt/local/bin/gh",
    ]
    .into_iter()
    .find(|path| Path::new(path).is_file())
    .unwrap_or("gh");
    let output = tokio::time::timeout(
        Duration::from_secs(12),
        tokio::process::Command::new(gh)
            .args([
                "api",
                "--hostname",
                "github.com",
                "--paginate",
                TAGS_ENDPOINT,
                "--jq",
                ".[].name",
            ])
            .env("GH_PROMPT_DISABLED", "1")
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| "检查更新超时，请稍后重试")?
    .map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            "请先安装 GitHub CLI 并登录"
        } else {
            "无法启动 GitHub CLI"
        }
    })?;
    if !output.status.success() {
        return Err("无法读取 GitHub 版本，请检查网络和 GitHub CLI 的仓库访问权限".into());
    }
    let current = stable_version(env!("CARGO_PKG_VERSION")).ok_or("无法识别当前版本")?;
    let tags = String::from_utf8_lossy(&output.stdout);
    let latest = tags.lines().filter_map(stable_version).max();
    Ok(latest
        .filter(|version| *version > current)
        .map(|[major, minor, patch]| format!("{major}.{minor}.{patch}")))
}
