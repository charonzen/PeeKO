use tauri::{
    image::Image,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, AppHandle,
};

const TRAY_ID: &str = "peeko-menu-bar";
const OPEN: &str = "peeko-tray-open";
const QUIT: &str = "peeko-tray-quit";

pub fn setup(app: &App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, OPEN, "打开 PeeKO", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, QUIT, "退出 PeeKO", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(Image::from_bytes(include_bytes!(
            "../icons/peeko-template.png"
        ))?)
        .icon_as_template(true)
        .tooltip("PeeKO")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            OPEN => {
                super::show_main_window(app);
            }
            QUIT => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                super::show_main_window(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

pub fn set_unread_count(app: &AppHandle, count: u32) -> tauri::Result<()> {
    let handle = app.clone();
    app.run_on_main_thread(move || {
        if let Some(tray) = handle.tray_by_id(TRAY_ID) {
            let title = match count {
                0 => None,
                1..=99 => Some(count.to_string()),
                _ => Some("99+".to_owned()),
            };
            let tooltip = if count == 0 {
                "PeeKO".to_owned()
            } else {
                format!("PeeKO · {count} 部作品有新内容")
            };
            let _ = tray.set_title(title);
            let _ = tray.set_tooltip(Some(tooltip));
        }
    })
}
