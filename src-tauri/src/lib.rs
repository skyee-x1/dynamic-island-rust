use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    LogicalPosition, Manager,
};

#[derive(Serialize, Clone, Default)]
pub struct MediaInfo {
    pub available: bool,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub app: String,
    pub playing: bool,
    pub position_secs: f64,
    pub duration_secs: f64,
}

/* ------------------------------------------------------------------ */
/* Windows: System Media Transport Controls (Spotify, Chrome, ...)     */
/* ------------------------------------------------------------------ */
#[cfg(windows)]
mod win_media {
    use super::MediaInfo;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};

    fn session() -> Option<Session> {
        unsafe {
            // Each blocking thread needs its own WinRT apartment.
            let _ = RoInitialize(RO_INIT_MULTITHREADED);
        }
        let manager = Manager::RequestAsync().ok()?.get().ok()?;
        manager.GetCurrentSession().ok()
    }

    fn clean_app(raw: &str) -> String {
        let tail = raw.rsplit('!').next().unwrap_or(raw);
        tail.trim_end_matches(".exe").trim().to_string()
    }

    pub fn get() -> MediaInfo {
        let Some(session) = session() else {
            return MediaInfo::default();
        };
        let Ok(props) = session.TryGetMediaPropertiesAsync().and_then(|op| op.get()) else {
            return MediaInfo::default();
        };
        let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
        if title.trim().is_empty() {
            return MediaInfo::default();
        }
        let playing = session
            .GetPlaybackInfo()
            .and_then(|info| info.PlaybackStatus())
            .map(|status| status == Status::Playing)
            .unwrap_or(false);
        let (mut position, mut duration) = (0.0_f64, 0.0_f64);
        if let Ok(timeline) = session.GetTimelineProperties() {
            // TimeSpan.Duration is in 100-nanosecond units.
            if let Ok(pos) = timeline.Position() {
                position = pos.Duration as f64 / 10_000_000.0;
            }
            if let Ok(end) = timeline.EndTime() {
                duration = end.Duration as f64 / 10_000_000.0;
            }
        }
        MediaInfo {
            available: true,
            title,
            artist: props.Artist().map(|s| s.to_string()).unwrap_or_default(),
            album: props
                .AlbumTitle()
                .map(|s| s.to_string())
                .unwrap_or_default(),
            app: session
                .SourceAppUserModelId()
                .map(|s| clean_app(&s.to_string()))
                .unwrap_or_default(),
            playing,
            position_secs: position.max(0.0),
            duration_secs: duration.max(0.0),
        }
    }

    pub fn control(action: &str) -> Result<(), String> {
        let session = session().ok_or_else(|| "No media session".to_string())?;
        let op = match action {
            "toggle" => session.TryTogglePlayPauseAsync(),
            "play" => session.TryPlayAsync(),
            "pause" => session.TryPauseAsync(),
            "next" => session.TrySkipNextAsync(),
            "prev" => session.TrySkipPreviousAsync(),
            _ => return Err(format!("Unknown action: {action}")),
        };
        op.and_then(|op| op.get())
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
}

#[cfg(not(windows))]
mod win_media {
    use super::MediaInfo;
    pub fn get() -> MediaInfo {
        MediaInfo::default() // SMTC is Windows-only; UI + focus chrono still work.
    }
    pub fn control(_action: &str) -> Result<(), String> {
        Err("Music control needs Windows".to_string())
    }
}

#[tauri::command]
async fn get_media() -> MediaInfo {
    tauri::async_runtime::spawn_blocking(win_media::get)
        .await
        .unwrap_or_default()
}

#[tauri::command]
async fn media_control(action: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || win_media::control(&action))
        .await
        .map_err(|e| e.to_string())?
}

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_media, media_control])
        .setup(|app| {
            // Park the pill at the top-center of the primary screen, like a notch.
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(Some(monitor)) = window.primary_monitor() {
                    let scale = monitor.scale_factor();
                    let screen_w = monitor.size().width as f64 / scale;
                    let _ = window
                        .set_position(LogicalPosition::new((screen_w - 340.0) / 2.0, 10.0));
                }
                let _ = window.set_always_on_top(true);
            }

            // Tray icon: the island has no taskbar button, so this is home base.
            let show = MenuItem::with_id(app, "show", "Show / Hide island", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("Dynamic Island")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => toggle_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_window(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon().cloned() {
                tray = tray.icon(icon);
            }
            tray.build(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Dynamic Island");
}

fn toggle_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}
