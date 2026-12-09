#[tauri::command]
pub async fn notification_permission(request: bool) -> Result<&'static str, String> {
    #[cfg(target_os = "macos")]
    {
        use block2::RcBlock;
        use objc2_user_notifications::{
            UNAuthorizationOptions, UNAuthorizationStatus, UNUserNotificationCenter,
        };
        use std::sync::Mutex;
        use tokio::sync::oneshot;

        // The notification center is available to bundled applications.
        if std::env::current_exe().is_ok_and(|path| {
            path.ancestors()
                .any(|part| part.extension().is_some_and(|ext| ext == "app"))
        }) {
            let (sender, receiver) = oneshot::channel();
            {
                let sender = Mutex::new(Some(sender));
                let block = RcBlock::new(
                    move |settings: std::ptr::NonNull<
                        objc2_user_notifications::UNNotificationSettings,
                    >| {
                        let status = unsafe { settings.as_ref() }.authorizationStatus();
                        if let Some(sender) = sender.lock().ok().and_then(|mut slot| slot.take()) {
                            let _ = sender.send(status.0);
                        }
                    },
                );
                UNUserNotificationCenter::currentNotificationCenter()
                    .getNotificationSettingsWithCompletionHandler(&block);
            }
            let status = receiver
                .await
                .map(UNAuthorizationStatus)
                .map_err(|err| err.to_string())?;
            if status == UNAuthorizationStatus::NotDetermined && request {
                let (sender, receiver) = oneshot::channel();
                let sender = Mutex::new(Some(sender));
                {
                    let block = RcBlock::new(
                        move |granted: objc2::runtime::Bool,
                              error: *mut objc2_foundation::NSError| {
                            if let Some(sender) =
                                sender.lock().ok().and_then(|mut slot| slot.take())
                            {
                                let _ = sender.send(if error.is_null() {
                                    Ok(if granted.as_bool() {
                                        "granted"
                                    } else {
                                        "denied"
                                    })
                                } else {
                                    Err("无法请求系统通知权限".to_string())
                                });
                            }
                        },
                    );
                    UNUserNotificationCenter::currentNotificationCenter()
                        .requestAuthorizationWithOptions_completionHandler(
                            UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
                            &block,
                        );
                }
                return receiver.await.map_err(|err| err.to_string())?;
            }
            return Ok(match status {
                UNAuthorizationStatus::Authorized
                | UNAuthorizationStatus::Provisional
                | UNAuthorizationStatus::Ephemeral => "granted",
                UNAuthorizationStatus::Denied => "denied",
                _ => "prompt",
            });
        }
    }
    let _ = request;
    Ok("unavailable")
}

#[tauri::command]
pub fn open_notification_settings() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("/usr/bin/open")
            .arg("x-apple.systempreferences:com.apple.Notifications-Settings.extension")
            .spawn()
            .map_err(|err| err.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    Err("系统通知设置不可用".into())
}
