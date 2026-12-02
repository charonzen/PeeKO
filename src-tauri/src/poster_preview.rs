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

/// Pick a representative color from the upper portion of the cached preview.
pub fn tint(path: &Path) -> Option<String> {
    let mut reader = image::ImageReader::open(path)
        .ok()?
        .with_guessed_format()
        .ok()?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(4096);
    limits.max_image_height = Some(4096);
    limits.max_alloc = Some(64 * 1024 * 1024);
    reader.limits(limits);
    let sample = reader.decode().ok()?.thumbnail(40, 40).into_rgba8();
    let mut bins = [[0_u32; 4]; 512];
    for (rgb, y) in sample.enumerate_pixels().map(|(_, y, pixel)| (pixel.0, y)) {
        let [r, g, b, alpha] = rgb;
        if alpha < 128 || y * 3 >= sample.height() * 2 {
            continue;
        }
        let max = r.max(g).max(b);
        let min = r.min(g).min(b);
        let weight = 1 + u32::from(max - min) / 36;
        let index = usize::from(r >> 5) * 64 + usize::from(g >> 5) * 8 + usize::from(b >> 5);
        let bin = &mut bins[index];
        bin[0] += weight;
        for (sum, channel) in bin[1..].iter_mut().zip([r, g, b]) {
            *sum += weight * u32::from(channel);
        }
    }
    let [weight, r, g, b] = *bins.iter().max_by_key(|bin| bin[0])?;
    (weight != 0).then(|| format!("#{:02x}{:02x}{:02x}", r / weight, g / weight, b / weight))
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
        assert_eq!(tint(&preview).as_deref(), Some("#787878"));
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
