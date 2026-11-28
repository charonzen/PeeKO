/// Read native geometry on the main thread; AppKit objects never cross into JS.
#[tauri::command]
pub async fn window_controls_right(window: tauri::WebviewWindow) -> Result<f64, String> {
    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::{NSWindow, NSWindowButton};
        let (sender, receiver) = tokio::sync::oneshot::channel();
        let target = window.clone();
        window.run_on_main_thread(move || {
            let result = target.ns_window().map_err(|error| error.to_string()).and_then(|pointer| {
                // Tauri owns this live NSWindow; access is confined to its main thread.
                let native = unsafe { &*(pointer as *const NSWindow) };
                native.standardWindowButton(NSWindowButton::ZoomButton)
                    .map(|button| { let frame = button.frame(); frame.origin.x + frame.size.width })
                    .ok_or_else(|| "window controls unavailable".to_string())
            });
            let _ = sender.send(result);
        }).map_err(|error| error.to_string())?;
        receiver.await.map_err(|error| error.to_string())?
    }
    #[cfg(not(target_os = "macos"))]
    { let _ = window; Ok(94.0) }
}
