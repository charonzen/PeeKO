use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicU64, Ordering},
};

/// Bound decoded image memory for Retina poster cards; preserve the original cache.
/// Called on the bounded poster worker pool, never the native UI thread.
pub fn display_path(original: &Path) -> PathBuf {
    make_preview(original).unwrap_or_else(|| original.to_path_buf())
}

fn make_preview(original: &Path) -> Option<PathBuf> {
    let directory = original.parent()?.join("previews-960-v1");
    fs::create_dir_all(&directory).ok()?;
    let preview = directory.join(format!("{}.jpg", original.file_name()?.to_str()?));
    if preview.is_file() {
        return Some(preview);
    }
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let temporary = directory.join(format!(
        ".{}-{}.jpg",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    let result = Command::new("/usr/bin/sips")
        .args([
            "-s",
            "format",
            "jpeg",
            "-s",
            "formatOptions",
            "85",
            "-Z",
            "960",
        ])
        .arg(original)
        .arg("--out")
        .arg(&temporary)
        .output();
    if result.is_ok_and(|output| output.status.success())
        && fs::rename(&temporary, &preview).is_ok()
    {
        Some(preview)
    } else {
        let _ = fs::remove_file(temporary);
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preview_bounds_decode_size_preserves_original_and_reuses_cache() {
        let directory =
            std::env::temp_dir().join(format!("checko-preview-test-{}", std::process::id()));
        fs::create_dir_all(&directory).unwrap();
        let original = directory.join("poster.ppm");
        let mut data = b"P6\n1200 1800\n255\n".to_vec();
        data.resize(data.len() + 1200 * 1800 * 3, 120);
        fs::write(&original, &data).unwrap();
        let preview = display_path(&original);
        assert_ne!(preview, original);
        assert_eq!(fs::read(&original).unwrap(), data);
        let metadata = Command::new("/usr/bin/sips")
            .args(["-g", "pixelWidth", "-g", "pixelHeight"])
            .arg(&preview)
            .output()
            .unwrap();
        let dimensions = String::from_utf8_lossy(&metadata.stdout);
        assert!(dimensions.contains("pixelWidth: 640"));
        assert!(dimensions.contains("pixelHeight: 960"));
        let modified = fs::metadata(&preview).unwrap().modified().unwrap();
        assert_eq!(display_path(&original), preview);
        assert_eq!(
            fs::metadata(&preview).unwrap().modified().unwrap(),
            modified
        );
        let missing = directory.join("missing.jpg");
        assert_eq!(display_path(&missing), missing);
        fs::remove_dir_all(directory).unwrap();
    }
}
