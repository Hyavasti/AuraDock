pub mod db;
#[cfg(windows)]
pub mod telemetry;
pub mod win32;

use db::store::Database;
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU32, AtomicU8, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use win32::{
    appbar::{register_or_update_appbar, unregister_appbar},
    taskbar::{set_windows_taskbar_visible, start_taskbar_guard},
    vibrancy::apply_dock_backdrop,
    watchdog::spawn_taskbar_watchdog,
};

#[cfg(windows)]
use telemetry::{
    calendar, currency, gmail, hardware, markets, media, notifications, screentime, social,
    storage, systray, volume, weather, BluetoothDeviceItem, CalendarEventItem,
    CalendarMonthPayload, CurrencyRatesPayload, DriveInfo, GmailInboxPayload, HardwareState,
    MarketsPayload, MediaState, NotificationsPayload, SocialAccountConfig, SocialCountersPayload,
    SysTrayItem, VolumeState, WeatherCityOption, WeatherPayload, WifiNetworkItem,
};

static LAST_X: AtomicI32 = AtomicI32::new(i32::MIN);
static LAST_Y: AtomicI32 = AtomicI32::new(i32::MIN);
static LAST_W: AtomicI32 = AtomicI32::new(0);
static LAST_H: AtomicI32 = AtomicI32::new(0);
static HEADER_LAST_X: AtomicI32 = AtomicI32::new(i32::MIN);
static HEADER_LAST_Y: AtomicI32 = AtomicI32::new(i32::MIN);
static HEADER_LAST_W: AtomicI32 = AtomicI32::new(0);
static HEADER_LAST_H: AtomicI32 = AtomicI32::new(0);
static OVERLAY_OPEN: AtomicBool = AtomicBool::new(false);
static HEADER_OVERLAY_OPEN: AtomicBool = AtomicBool::new(false);
static FILE_DIALOG_OPEN: AtomicBool = AtomicBool::new(false);
static FRONTEND_READY: AtomicBool = AtomicBool::new(false);
static HEADER_READY: AtomicBool = AtomicBool::new(false);
static DOCK_HOVERED: AtomicBool = AtomicBool::new(false);
static HEADER_HOVERED: AtomicBool = AtomicBool::new(false);
// 0 = bottom, 1 = top, 2 = left, 3 = right
static DOCK_EDGE: AtomicU8 = AtomicU8::new(0);
static DOCK_SCALE_PCT: AtomicU32 = AtomicU32::new(100);
static HEADER_SCALE_PCT: AtomicU32 = AtomicU32::new(100);
static HEADER_CENTER_W: AtomicI32 = AtomicI32::new(260);
static HEADER_RIGHT_W: AtomicI32 = AtomicI32::new(440);
static HEADER_ISLAND_RECTS: OnceLock<Mutex<Vec<[f64; 4]>>> = OnceLock::new();

fn header_island_rects() -> &'static Mutex<Vec<[f64; 4]>> {
    HEADER_ISLAND_RECTS.get_or_init(|| Mutex::new(Vec::new()))
}

#[tauri::command]
fn load_dock_state(db: State<'_, Arc<Database>>) -> Result<Option<String>, String> {
    db.get_state("dock_layout_v1")
}

#[tauri::command]
fn save_dock_state(db: State<'_, Arc<Database>>, payload: String) -> Result<(), String> {
    db.set_state("dock_layout_v1", &payload)
}

#[tauri::command]
fn load_kv_state(db: State<'_, Arc<Database>>, key: String) -> Result<Option<String>, String> {
    db.get_state(&key)
}

#[tauri::command]
fn save_kv_state(
    db: State<'_, Arc<Database>>,
    key: String,
    payload: String,
) -> Result<(), String> {
    db.set_state(&key, &payload)
}

#[tauri::command]
async fn pick_wallpaper_file(kind: String) -> Result<Option<String>, String> {
    #[cfg(windows)]
    {
        struct FileDialogGuard;
        impl Drop for FileDialogGuard {
            fn drop(&mut self) {
                FILE_DIALOG_OPEN.store(false, Ordering::SeqCst);
            }
        }

        FILE_DIALOG_OPEN.store(true, Ordering::SeqCst);
        let _guard = FileDialogGuard;

        let is_video = kind.eq_ignore_ascii_case("video");
        let filter = if is_video {
            "Video & Animated (*.mp4;*.webm;*.mov;*.gif)|*.mp4;*.webm;*.mov;*.gif|All files (*.*)|*.*"
        } else {
            "Images (*.png;*.jpg;*.jpeg;*.webp;*.bmp)|*.png;*.jpg;*.jpeg;*.webp;*.bmp|All files (*.*)|*.*"
        };

        let result = tauri::async_runtime::spawn_blocking(move || {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            let script = format!(
                "Add-Type -AssemblyName System.Windows.Forms; $owner = New-Object System.Windows.Forms.Form; $owner.TopMost = $true; $f = New-Object System.Windows.Forms.OpenFileDialog; $f.Filter = '{filter}'; if ($f.ShowDialog($owner) -eq 'OK') {{ Write-Output $f.FileName }}; $owner.Dispose()"
            );
            let output = Command::new("powershell")
                .args(["-NoProfile", "-STA", "-Command", &script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| e.to_string())?;
            let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if text.is_empty() {
                Ok(None)
            } else {
                Ok(Some(text))
            }
        })
        .await
        .map_err(|e| e.to_string())?;
        return result;
    }
    #[cfg(not(windows))]
    Ok(None)
}

#[tauri::command]
fn set_still_wallpaper(path: String) -> Result<(), String> {
    win32::wallpaper::set_still_wallpaper(&path)
}

#[tauri::command]
async fn set_live_wallpaper(app: AppHandle, active: bool, source: String) -> Result<(), String> {
    win32::wallpaper::set_live_wallpaper(&app, active, source).await
}

#[tauri::command]
async fn sync_wallpaper_canvas(app: AppHandle, has_widgets: bool) -> Result<(), String> {
    win32::wallpaper::sync_wallpaper_canvas(&app, has_widgets).await
}

#[tauri::command]
fn open_file_location(target: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        return win32::launcher::open_file_location(&target);
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
fn open_uninstall_settings() -> Result<(), String> {
    #[cfg(windows)]
    {
        return win32::launcher::open_uninstall_settings();
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
fn launch_app_target(target: String, args: Vec<String>) -> Result<String, String> {
    #[cfg(windows)]
    {
        return win32::launcher::launch_target(&target, &args);
    }
    #[cfg(not(windows))]
    {
        let _ = (target, args);
        Ok("launched".to_string())
    }
}

#[tauri::command]
async fn get_running_apps() -> Vec<String> {
    #[cfg(windows)]
    {
        return tauri::async_runtime::spawn_blocking(win32::launcher::list_running_process_names)
            .await
            .unwrap_or_default();
    }
    #[cfg(not(windows))]
    Vec::new()
}

#[tauri::command]
async fn pick_executable_file(app: AppHandle) -> Result<Option<String>, String> {
    #[cfg(windows)]
    {
        struct FileDialogGuard;
        impl Drop for FileDialogGuard {
            fn drop(&mut self) {
                FILE_DIALOG_OPEN.store(false, Ordering::SeqCst);
            }
        }

        FILE_DIALOG_OPEN.store(true, Ordering::SeqCst);
        let _guard = FileDialogGuard;

        let result = tauri::async_runtime::spawn_blocking(|| {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            let script = r#"Add-Type -AssemblyName System.Windows.Forms; $owner = New-Object System.Windows.Forms.Form; $owner.TopMost = $true; $f = New-Object System.Windows.Forms.OpenFileDialog; $f.Filter = 'Applications (*.exe;*.lnk;*.bat;*.cmd)|*.exe;*.lnk;*.bat;*.cmd|All files (*.*)|*.*'; if ($f.ShowDialog($owner) -eq 'OK') { Write-Output $f.FileName }; $owner.Dispose()"#;
            let output = Command::new("powershell")
                .args(["-NoProfile", "-STA", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| e.to_string())?;
            let path = String::from_utf8_lossy(&output.stdout)
                .trim()
                .trim_matches('"')
                .to_string();
            if path.is_empty() {
                return Ok(None);
            }
            Ok(Some(path))
        })
        .await
        .map_err(|e| e.to_string())?;

        if let Some(window) = app.get_webview_window("dock") {
            let _ = window.set_focus();
        }
        return result;
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        Ok(None)
    }
}

#[tauri::command]
async fn get_desktop_apps() -> Vec<win32::desktop::DesktopAppItem> {
    #[cfg(windows)]
    {
        return tauri::async_runtime::spawn_blocking(win32::desktop::scan_desktop_apps)
            .await
            .unwrap_or_default();
    }
    #[cfg(not(windows))]
    Vec::new()
}

#[tauri::command]
async fn resolve_app_icon(target: String) -> Option<String> {
    #[cfg(windows)]
    {
        return tauri::async_runtime::spawn_blocking(move || {
            win32::icons::resolve_app_icon_data_url(&target)
        })
        .await
        .unwrap_or(None);
    }
    #[cfg(not(windows))]
    None
}

// --- Phase 2 Native Telemetry & Hardware Commands ---

#[tauri::command]
async fn get_now_playing() -> MediaState {
    #[cfg(windows)]
    {
        return tauri::async_runtime::spawn_blocking(media::get_media_state)
            .await
            .unwrap_or_default();
    }
    #[cfg(not(windows))]
    MediaState::default()
}

#[tauri::command]
async fn control_media(action: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        return tauri::async_runtime::spawn_blocking(move || media::send_media_command(&action))
            .await
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
fn get_hardware_toggles() -> HardwareState {
    #[cfg(windows)]
    {
        return hardware::get_hardware_state();
    }
    #[cfg(not(windows))]
    HardwareState::default()
}

#[tauri::command]
fn set_hardware_toggle(target: String, enabled: bool) -> Result<HardwareState, String> {
    #[cfg(windows)]
    {
        match target.as_str() {
            "wifi" => hardware::toggle_radio("wifi", enabled)?,
            "bluetooth" => hardware::toggle_radio("bluetooth", enabled)?,
            "mic" => hardware::set_mic_muted(enabled)?,
            "keepAwake" => hardware::set_keep_awake(enabled)?,
            "desktopIcons" => {
                hardware::toggle_desktop_icons()?;
            }
            "dnd" => hardware::set_dnd_enabled(enabled)?,
            _ => return Err(format!("Unknown toggle target: {}", target)),
        }
        return Ok(hardware::get_hardware_state());
    }
    #[cfg(not(windows))]
    Ok(HardwareState::default())
}

#[tauri::command]
fn get_wifi_networks() -> Vec<WifiNetworkItem> {
    #[cfg(windows)]
    {
        return hardware::list_wifi_networks();
    }
    #[cfg(not(windows))]
    Vec::new()
}

#[tauri::command]
async fn connect_wifi(ssid: String, password: Option<String>) -> Result<(), String> {
    #[cfg(windows)]
    {
        return tauri::async_runtime::spawn_blocking(move || {
            hardware::connect_wifi_network(&ssid, password.as_deref())
        })
        .await
        .map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
fn get_bluetooth_devices() -> Vec<BluetoothDeviceItem> {
    #[cfg(windows)]
    {
        return hardware::list_bluetooth_devices();
    }
    #[cfg(not(windows))]
    Vec::new()
}

#[tauri::command]
async fn toggle_bt_device(address: String, connect: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        return tauri::async_runtime::spawn_blocking(move || {
            hardware::toggle_bluetooth_device(&address, connect)
        })
        .await
        .map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
async fn get_volume() -> VolumeState {
    #[cfg(windows)]
    {
        return tauri::async_runtime::spawn_blocking(volume::get_volume_state)
            .await
            .unwrap_or_default();
    }
    #[cfg(not(windows))]
    VolumeState::default()
}

#[tauri::command]
async fn set_volume(percent: Option<u32>, muted: Option<bool>) -> Result<VolumeState, String> {
    #[cfg(windows)]
    {
        return tauri::async_runtime::spawn_blocking(move || volume::set_volume_state(percent, muted))
            .await
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    Ok(VolumeState::default())
}

#[tauri::command]
async fn get_notifications() -> NotificationsPayload {
    #[cfg(windows)]
    {
        return tauri::async_runtime::spawn_blocking(notifications::get_notifications_payload)
            .await
            .unwrap_or_default();
    }
    #[cfg(not(windows))]
    NotificationsPayload::default()
}

#[tauri::command]
async fn dismiss_notification(id: u32) -> Result<(), String> {
    #[cfg(windows)]
    {
        return tauri::async_runtime::spawn_blocking(move || notifications::remove_notification(id))
            .await
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
fn open_action_center() -> Result<(), String> {
    #[cfg(windows)]
    {
        return notifications::open_windows_action_center();
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
fn get_screen_time(db: State<'_, Arc<Database>>) -> screentime::ScreenTimePayload {
    #[cfg(windows)]
    {
        return screentime::get_today_screentime(&db);
    }
    #[cfg(not(windows))]
    screentime::ScreenTimePayload {
        total_seconds: 0,
        apps: Vec::new(),
    }
}

#[tauri::command]
fn get_disk_storage() -> Vec<DriveInfo> {
    #[cfg(windows)]
    {
        return storage::get_drives_telemetry();
    }
    #[cfg(not(windows))]
    Vec::new()
}

#[tauri::command]
fn get_systray_items() -> Vec<SysTrayItem> {
    #[cfg(windows)]
    {
        return systray::enumerate_systray_icons();
    }
    #[cfg(not(windows))]
    Vec::new()
}

#[tauri::command]
fn click_systray_item(
    hwnd: isize,
    uid: u32,
    callback_message: u32,
    right_click: bool,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        return systray::trigger_systray_click(hwnd, uid, callback_message, right_click);
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
async fn get_calendar_events(
    db: State<'_, Arc<Database>>,
    year: Option<i32>,
    month: Option<u32>,
) -> Result<CalendarMonthPayload, String> {
    #[cfg(windows)]
    {
        let (def_y, def_m) = calendar::current_year_month();
        let y = year.unwrap_or(def_y);
        let m = month.unwrap_or(def_m).clamp(1, 12);
        return Ok(calendar::get_month_payload(&db, y, m).await);
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
fn create_calendar_event(
    db: State<'_, Arc<Database>>,
    title: String,
    date: String,
    start_time: String,
    end_time: String,
    category: String,
    join_url: Option<String>,
) -> Result<CalendarEventItem, String> {
    #[cfg(windows)]
    {
        return calendar::create_local_event(
            &db,
            title,
            date,
            start_time,
            end_time,
            category,
            join_url,
        );
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
fn update_calendar_event(
    db: State<'_, Arc<Database>>,
    id: String,
    status: Option<String>,
    date: Option<String>,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        return calendar::update_local_event(&db, &id, status, date);
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
fn delete_calendar_event(db: State<'_, Arc<Database>>, id: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        return calendar::delete_local_event(&db, &id);
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
async fn import_calendar_ics(
    db: State<'_, Arc<Database>>,
    ics_text: String,
    year: i32,
    month: u32,
) -> Result<CalendarMonthPayload, String> {
    #[cfg(windows)]
    {
        let imported = calendar::import_ics_text(&db, &ics_text)?;
        if imported == 0 {
            return Err("No valid calendar events found in the ICS file".into());
        }
        return Ok(calendar::get_month_payload(&db, year, month.clamp(1, 12)).await);
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
async fn set_calendar_ics_url(
    db: State<'_, Arc<Database>>,
    url: String,
    year: i32,
    month: u32,
) -> Result<CalendarMonthPayload, String> {
    #[cfg(windows)]
    {
        calendar::save_ics_url(&db, &url)?;
        return Ok(calendar::get_month_payload(&db, year, month.clamp(1, 12)).await);
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
async fn connect_gmail(
    db: State<'_, Arc<Database>>,
    client_id: String,
    client_secret: Option<String>,
) -> Result<GmailInboxPayload, String> {
    #[cfg(windows)]
    {
        return gmail::connect_oauth_pkce(&db, client_id, client_secret).await;
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
fn disconnect_gmail(db: State<'_, Arc<Database>>) -> Result<(), String> {
    #[cfg(windows)]
    {
        return gmail::disconnect(&db);
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
async fn get_gmail_inbox(
    db: State<'_, Arc<Database>>,
    tab: Option<String>,
) -> Result<GmailInboxPayload, String> {
    #[cfg(windows)]
    {
        return Ok(gmail::fetch_inbox(&db, tab.as_deref().unwrap_or("unread")).await);
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
async fn mark_gmail_read(db: State<'_, Arc<Database>>, id: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        return gmail::mark_message_read(&db, &id).await;
    }
    #[cfg(not(windows))]
    Ok(())
}

#[tauri::command]
async fn get_social_counters(db: State<'_, Arc<Database>>) -> Result<SocialCountersPayload, String> {
    #[cfg(windows)]
    {
        return Ok(social::get_social_payload(&db).await);
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
async fn save_social_config(
    db: State<'_, Arc<Database>>,
    accounts: Vec<SocialAccountConfig>,
    youtube_api_key: Option<String>,
) -> Result<SocialCountersPayload, String> {
    #[cfg(windows)]
    {
        social::save_social_settings(&db, accounts, youtube_api_key)?;
        return Ok(social::get_social_payload(&db).await);
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
async fn get_markets_snapshot(db: State<'_, Arc<Database>>) -> Result<MarketsPayload, String> {
    #[cfg(windows)]
    {
        return Ok(markets::get_markets_payload(&db).await);
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
async fn save_markets_watchlist(
    db: State<'_, Arc<Database>>,
    crypto_ids: Vec<String>,
    stock_symbols: Vec<String>,
) -> Result<MarketsPayload, String> {
    #[cfg(windows)]
    {
        markets::save_watchlist(&db, crypto_ids, stock_symbols)?;
        return Ok(markets::get_markets_payload(&db).await);
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
async fn get_fx_rates(db: State<'_, Arc<Database>>) -> Result<CurrencyRatesPayload, String> {
    #[cfg(windows)]
    {
        return Ok(currency::fetch_fx_rates(&db).await);
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
async fn get_weather(
    db: State<'_, Arc<Database>>,
    city: Option<String>,
    latitude: Option<f64>,
    longitude: Option<f64>,
) -> Result<WeatherPayload, String> {
    #[cfg(windows)]
    {
        let override_city = match (city, latitude, longitude) {
            (Some(c), Some(lat), Some(lon)) => Some((c, lat, lon)),
            _ => None,
        };
        return Ok(weather::fetch_weather(&db, override_city).await);
    }
    #[cfg(not(windows))]
    Err("Unsupported platform".into())
}

#[tauri::command]
async fn search_weather_cities(query: String) -> Vec<WeatherCityOption> {
    #[cfg(windows)]
    {
        return weather::search_cities(&query).await;
    }
    #[cfg(not(windows))]
    Vec::new()
}

// --- Dock Geometry, AppBar & Hit-Test Guard ---

#[tauri::command]
async fn open_widget_gallery_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("gallery") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        #[cfg(windows)]
        if let Ok(raw) = win.hwnd() {
            unsafe {
                windows::Win32::UI::WindowsAndMessaging::SwitchToThisWindow(
                    windows::Win32::Foundation::HWND(raw.0 as *mut _),
                    true,
                );
            }
        }
        return Ok(());
    }

    let win = tauri::WebviewWindowBuilder::new(
        &app,
        "gallery",
        tauri::WebviewUrl::App("index.html".into()),
    )
    .title("AuraDock — Widget Gallery")
    .inner_size(940.0, 660.0)
    .min_inner_size(760.0, 520.0)
    .center()
    .resizable(true)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .build()
    .map_err(|e| e.to_string())?;

    apply_dock_backdrop(&win);
    let _ = win.set_focus();
    Ok(())
}

#[tauri::command]
async fn open_service_login_window(
    app: AppHandle,
    service: String,
    url: String,
    account_key: Option<String>,
    account_label: Option<String>,
) -> Result<(), String> {
    let raw_key = account_key.unwrap_or_else(|| "default".to_string());
    let clean_service: String = service
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let clean_acct: String = raw_key
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();

    let svc_part = if clean_service.is_empty() {
        "service"
    } else {
        &clean_service
    };
    let acct_part = if clean_acct.is_empty() {
        "default"
    } else {
        &clean_acct
    };
    let label = format!("login-{}-{}", svc_part, acct_part);

    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.unminimize();
        let _ = win.maximize();
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(());
    }

    let parsed = url.parse::<tauri::Url>().map_err(|e| e.to_string())?;
    let clean_label = account_label.unwrap_or_default().trim().to_string();
    let title = if !clean_label.is_empty() {
        format!("{} — {}", service, clean_label)
    } else {
        service.clone()
    };

    let session_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("sessions")
        .join(format!("{}_{}", svc_part.to_lowercase(), acct_part.to_lowercase()));
    let _ = std::fs::create_dir_all(&session_dir);

    let is_gmail = service.eq_ignore_ascii_case("gmail");
    let app_for_title = app.clone();
    let acct_for_title = raw_key.clone();

    let mut builder = tauri::WebviewWindowBuilder::new(&app, label, tauri::WebviewUrl::External(parsed))
        .title(title)
        .inner_size(1280.0, 820.0)
        .center()
        .resizable(true)
        .decorations(true)
        .data_directory(session_dir);

    if is_gmail {
        builder = builder.on_document_title_changed(move |_win, doc_title| {
            let trimmed = doc_title.trim();
            if !trimmed.contains("Gmail") && !trimmed.starts_with("Inbox") {
                return;
            }
            let unread = if let Some(start) = trimmed.find('(') {
                if let Some(end) = trimmed[start + 1..].find(')') {
                    trimmed[start + 1..start + 1 + end]
                        .replace(',', "")
                        .trim()
                        .parse::<u32>()
                        .unwrap_or(0)
                } else {
                    0
                }
            } else {
                0
            };
            let _ = app_for_title.emit(
                "gmail-unread-updated",
                serde_json::json!({
                    "accountKey": acct_for_title,
                    "unreadCount": unread,
                }),
            );
        });
    }

    let win = builder.build().map_err(|e| e.to_string())?;

    #[cfg(windows)]
    if let Ok(raw_hwnd) = win.hwnd() {
        use windows::Win32::{
            Foundation::HWND,
            Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE},
        };
        let dark: i32 = 1;
        unsafe {
            let _ = DwmSetWindowAttribute(
                HWND(raw_hwnd.0 as *mut _),
                DWMWA_USE_IMMERSIVE_DARK_MODE,
                &dark as *const i32 as *const _,
                std::mem::size_of::<i32>() as u32,
            );
        }
    }

    let _ = win.maximize();
    let _ = win.set_focus();
    Ok(())
}

#[tauri::command]
fn set_dock_overlay_open(open: bool) {
    OVERLAY_OPEN.store(open, Ordering::SeqCst);
}

static CONTROLS_OVERLAY_OPEN: AtomicBool = AtomicBool::new(false);
static TOP_APPBAR_RESERVED: AtomicBool = AtomicBool::new(true);

#[tauri::command]
fn set_header_overlay_open(open: bool) {
    HEADER_OVERLAY_OPEN.store(open, Ordering::SeqCst);
}

#[tauri::command]
fn set_controls_overlay_open(open: bool) {
    CONTROLS_OVERLAY_OPEN.store(open, Ordering::SeqCst);
}

static WALLPAPER_WIDGET_RECTS: std::sync::OnceLock<std::sync::Mutex<Vec<[f64; 4]>>> =
    std::sync::OnceLock::new();

fn wallpaper_widget_rects() -> &'static std::sync::Mutex<Vec<[f64; 4]>> {
    WALLPAPER_WIDGET_RECTS.get_or_init(|| std::sync::Mutex::new(Vec::new()))
}

#[tauri::command]
fn sync_header_island_rects(rects: Vec<[f64; 4]>) {
    if let Ok(mut guard) = header_island_rects().lock() {
        *guard = rects;
    }
}

static WALLPAPER_DRAGGING: AtomicBool = AtomicBool::new(false);

#[tauri::command]
fn set_wallpaper_dragging(dragging: bool) {
    WALLPAPER_DRAGGING.store(dragging, Ordering::SeqCst);
}

#[tauri::command]
fn sync_wallpaper_widget_rects(rects: Vec<[f64; 4]>) {
    if let Ok(mut guard) = wallpaper_widget_rects().lock() {
        *guard = rects;
    }
}

#[tauri::command]
fn open_windows_start_menu() -> Result<(), String> {
    win32::power::open_windows_start_menu()
}

#[tauri::command]
fn get_active_app() -> win32::active_app::ActiveAppInfo {
    win32::active_app::get_active_app()
}

#[tauri::command]
fn send_app_menu_shortcut(action: String) -> Result<(), String> {
    win32::active_app::send_app_menu_shortcut(&action)
}

#[tauri::command]
fn list_open_windows() -> Vec<win32::window_list::OpenWindowItem> {
    win32::window_list::list_open_windows()
}

#[tauri::command]
fn focus_or_restore_window(hwnd: isize) -> Result<(), String> {
    win32::window_list::focus_or_restore_window(hwnd)
}

#[tauri::command]
fn minimize_window(hwnd: isize) -> Result<(), String> {
    win32::window_list::minimize_window(hwnd)
}

#[tauri::command]
fn get_recycle_bin_status() -> win32::recycle_bin::RecycleBinStatus {
    win32::recycle_bin::get_recycle_bin_status()
}

#[tauri::command]
fn open_recycle_bin() -> Result<(), String> {
    win32::recycle_bin::open_recycle_bin()
}

#[tauri::command]
fn empty_recycle_bin() -> Result<(), String> {
    win32::recycle_bin::empty_recycle_bin()
}

#[tauri::command]
async fn get_installed_apps(
    db: State<'_, Arc<Database>>,
    force_refresh: Option<bool>,
) -> Result<Vec<win32::app_catalog::InstalledAppEntry>, String> {
    let db_clone = db.inner().clone();
    let refresh = force_refresh.unwrap_or(false);
    tokio::task::spawn_blocking(move || win32::app_catalog::get_installed_apps(&db_clone, refresh))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn toggle_launchpad(app: AppHandle) {
    win32::hotkey::toggle_launchpad_window(&app);
}

#[tauri::command]
fn hide_launchpad(app: AppHandle) {
    win32::hotkey::hide_launchpad_window(&app);
}

#[tauri::command]
fn update_top_appbar_reservation(app: AppHandle, reserve: bool) {
    TOP_APPBAR_RESERVED.store(reserve, Ordering::SeqCst);
    if let Some(header) = app.get_webview_window("header") {
        if let Ok(raw_hwnd) = header.hwnd() {
            let scale = header.scale_factor().unwrap_or(1.0);
            let thickness = (30.0 * scale).round() as i32;
            win32::appbar::register_or_update_appbar(
                raw_hwnd.0 as isize,
                thickness,
                "top",
                reserve,
            );
        }
    }
}

#[tauri::command]
fn toggle_command_bar(app: AppHandle) {
    win32::hotkey::toggle_command_window(&app);
}

#[tauri::command]
fn hide_command_bar(app: AppHandle) {
    win32::hotkey::hide_command_window(&app);
}

#[tauri::command]
fn search_indexed_apps(
    db: State<'_, Arc<Database>>,
    query: String,
) -> Vec<telemetry::indexer::IndexedAppItem> {
    #[cfg(windows)]
    {
        return telemetry::indexer::search_indexed_apps(&db, &query);
    }
    #[cfg(not(windows))]
    Vec::new()
}

#[tauri::command]
fn rebuild_app_index(
    db: State<'_, Arc<Database>>,
) -> Vec<telemetry::indexer::IndexedAppItem> {
    #[cfg(windows)]
    {
        return telemetry::indexer::rebuild_app_index(&db);
    }
    #[cfg(not(windows))]
    Vec::new()
}

#[tauri::command]
fn search_local_files(query: String) -> Vec<telemetry::indexer::IndexedFileItem> {
    #[cfg(windows)]
    {
        return telemetry::indexer::search_local_files(&query);
    }
    #[cfg(not(windows))]
    Vec::new()
}

#[tauri::command]
fn get_ai_config(db: State<'_, Arc<Database>>) -> telemetry::ai_router::AiConfigPublic {
    telemetry::ai_router::get_ai_config_public(&db)
}

#[tauri::command]
fn save_ai_config(
    db: State<'_, Arc<Database>>,
    provider: String,
    api_key: Option<String>,
    model: String,
    endpoint: String,
) -> Result<telemetry::ai_router::AiConfigPublic, String> {
    telemetry::ai_router::save_ai_config(&db, provider, api_key, model, endpoint)
}

#[tauri::command]
async fn parse_ai_intent(
    db: State<'_, Arc<Database>>,
    prompt: String,
) -> Result<telemetry::ai_router::AiIntentResult, String> {
    telemetry::ai_router::parse_ai_intent(&db, &prompt).await
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateCheckResult {
    current_version: String,
    latest_version: String,
    update_available: bool,
    release_url: String,
}

#[tauri::command]
async fn check_app_updates(app: AppHandle) -> Result<UpdateCheckResult, String> {
    let current = app.package_info().version.to_string();
    let client = reqwest::Client::builder()
        .user_agent("AuraDock-Updater/1.0")
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get("https://api.github.com/repos/Hyavasti/AuraDock/releases/latest")
        .send()
        .await;

    if let Ok(r) = resp {
        if r.status().is_success() {
            if let Ok(json) = r.json::<serde_json::Value>().await {
                let tag = json["tag_name"]
                    .as_str()
                    .unwrap_or(&current)
                    .trim_start_matches('v')
                    .to_string();
                let url = json["html_url"]
                    .as_str()
                    .unwrap_or("https://github.com/Hyavasti/AuraDock/releases")
                    .to_string();
                return Ok(UpdateCheckResult {
                    update_available: tag != current && !tag.is_empty(),
                    current_version: current,
                    latest_version: if tag.is_empty() { "0.1.0".into() } else { tag },
                    release_url: url,
                });
            }
        }
    }

    Ok(UpdateCheckResult {
        current_version: current.clone(),
        latest_version: current,
        update_available: false,
        release_url: "https://github.com/Hyavasti/AuraDock/releases".to_string(),
    })
}

#[tauri::command]
fn mark_header_ready(app: AppHandle) {
    HEADER_READY.store(true, Ordering::SeqCst);
    if let Some(window) = app.get_webview_window("header") {
        let _ = window.show();
        #[cfg(windows)]
        if let Ok(raw_hwnd) = window.hwnd() {
            use windows::Win32::{
                Foundation::HWND,
                UI::WindowsAndMessaging::{
                    SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER,
                    SWP_NOSIZE, SWP_SHOWWINDOW,
                },
            };
            unsafe {
                let _ = SetWindowPos(
                    HWND(raw_hwnd.0 as *mut _),
                    HWND_TOPMOST,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_SHOWWINDOW,
                );
            }
            let scale = window.scale_factor().unwrap_or(1.0);
            let thickness = (30.0 * scale).round() as i32;
            TOP_APPBAR_RESERVED.store(true, Ordering::SeqCst);
            win32::appbar::register_or_update_appbar(
                raw_hwnd.0 as isize,
                thickness,
                "top",
                true,
            );
        }
    }
}

#[tauri::command]
fn sync_header_geometry(
    app: AppHandle,
    width_logical: f64,
    height_logical: f64,
    edge_offset: f64,
    center_width_logical: Option<f64>,
    right_width_logical: Option<f64>,
    header_scale: Option<f64>,
) -> Result<(), String> {
    if let Some(cw) = center_width_logical {
        HEADER_CENTER_W.store((cw.clamp(120.0, 600.0)).round() as i32, Ordering::SeqCst);
    }
    if let Some(rw) = right_width_logical {
        HEADER_RIGHT_W.store((rw.clamp(200.0, 900.0)).round() as i32, Ordering::SeqCst);
    }
    if let Some(hs) = header_scale {
        let pct = (hs.clamp(0.75, 1.35) * 100.0).round() as u32;
        HEADER_SCALE_PCT.store(pct, Ordering::SeqCst);
    }
    let window = app
        .get_webview_window("header")
        .ok_or_else(|| "Header window missing".to_string())?;

    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "No active monitor".to_string())?;

    let scale = monitor.scale_factor();
    let screen_size = monitor.size();
    let screen_pos = monitor.position();

    let max_logical_w = screen_size.width as f64 / scale;
    let max_logical_h = screen_size.height as f64 / scale;

    let clamped_w = width_logical.min(max_logical_w).max(360.0);
    let clamped_h = height_logical.min(max_logical_h).max(64.0);

    let phys_w = (clamped_w * scale).round() as i32;
    let phys_h = (clamped_h * scale).round() as i32;
    let top_margin = (edge_offset.clamp(0.0, 32.0) * scale).round() as i32;

    let x = screen_pos.x + ((screen_size.width as i32 - phys_w) / 2);
    let y = screen_pos.y + top_margin;

    let changed = HEADER_LAST_X.swap(x, Ordering::SeqCst) != x
        || HEADER_LAST_Y.swap(y, Ordering::SeqCst) != y
        || HEADER_LAST_W.swap(phys_w, Ordering::SeqCst) != phys_w
        || HEADER_LAST_H.swap(phys_h, Ordering::SeqCst) != phys_h;

    if changed {
        #[cfg(windows)]
        if let Ok(raw_hwnd) = window.hwnd() {
            use windows::Win32::{
                Foundation::HWND,
                UI::WindowsAndMessaging::{
                    SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOOWNERZORDER,
                },
            };
            unsafe {
                let _ = SetWindowPos(
                    HWND(raw_hwnd.0 as *mut _),
                    HWND_TOPMOST,
                    x,
                    y,
                    phys_w,
                    phys_h,
                    SWP_NOACTIVATE | SWP_NOOWNERZORDER,
                );
            }
        }
    }

    Ok(())
}

#[tauri::command]
fn heartbeat_ping() {
    win32::hang_guard::record_heartbeat();
}

#[tauri::command]
fn mark_dock_ready(app: AppHandle) {
    FRONTEND_READY.store(true, Ordering::SeqCst);
    win32::hang_guard::record_heartbeat();
    set_windows_taskbar_visible(false);

    if let Some(window) = app.get_webview_window("dock") {
        let _ = window.show();
        #[cfg(windows)]
        if let Ok(raw_hwnd) = window.hwnd() {
            win32::hang_guard::set_dock_hwnd(raw_hwnd.0 as isize);
            use windows::Win32::{
                Foundation::HWND,
                UI::WindowsAndMessaging::{
                    SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER,
                    SWP_NOSIZE, SWP_SHOWWINDOW,
                },
            };
            unsafe {
                let _ = SetWindowPos(
                    HWND(raw_hwnd.0 as *mut _),
                    HWND_TOPMOST,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_SHOWWINDOW,
                );
            }
            let scale = window.scale_factor().unwrap_or(1.0);
            let thickness = (30.0 * scale).round() as i32;
            TOP_APPBAR_RESERVED.store(true, Ordering::SeqCst);
            win32::appbar::register_or_update_appbar(
                raw_hwnd.0 as isize,
                thickness,
                "top",
                true,
            );
        }
    }
}

#[tauri::command]
fn drag_dock_to_cursor(app: AppHandle, cursor_x: f64, cursor_y: f64) -> Result<(), String> {
    let window = app
        .get_webview_window("dock")
        .ok_or_else(|| "Dock window missing".to_string())?;

    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "No active monitor".to_string())?;

    let scale = monitor.scale_factor();
    let screen_size = monitor.size();
    let screen_pos = monitor.position();

    let phys_cx = (cursor_x * scale).round() as i32;
    let phys_cy = (cursor_y * scale).round() as i32;

    let dist_left = (phys_cx - screen_pos.x).max(0);
    let dist_right = (screen_pos.x + screen_size.width as i32 - phys_cx).max(0);
    let dist_top = (phys_cy - screen_pos.y).max(0);
    let dist_bottom = (screen_pos.y + screen_size.height as i32 - phys_cy).max(0);

    let min_horiz = dist_left.min(dist_right);
    let min_vert = dist_top.min(dist_bottom);

    let (w, h, offset_x, offset_y) = if min_horiz < min_vert {
        let w = (360.0 * scale).round() as i32;
        let h = (480.0 * scale).round() as i32;
        let ox = if dist_left <= dist_right {
            (34.0 * scale).round() as i32
        } else {
            w - (34.0 * scale).round() as i32
        };
        (w, h, ox, h / 2)
    } else {
        let w = (520.0 * scale).round() as i32;
        let h = (460.0 * scale).round() as i32;
        let oy = if dist_top <= dist_bottom {
            (34.0 * scale).round() as i32
        } else {
            h - (34.0 * scale).round() as i32
        };
        (w, h, w / 2, oy)
    };

    let x = phys_cx - offset_x;
    let y = phys_cy - offset_y;

    LAST_X.store(x, Ordering::SeqCst);
    LAST_Y.store(y, Ordering::SeqCst);
    LAST_W.store(w, Ordering::SeqCst);
    LAST_H.store(h, Ordering::SeqCst);

    #[cfg(windows)]
    if let Ok(raw_hwnd) = window.hwnd() {
        use windows::Win32::{
            Foundation::HWND,
            UI::WindowsAndMessaging::{
                SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOOWNERZORDER,
            },
        };
        unsafe {
            let _ = SetWindowPos(
                HWND(raw_hwnd.0 as *mut _),
                HWND_TOPMOST,
                x,
                y,
                w,
                h,
                SWP_NOACTIVATE | SWP_NOOWNERZORDER,
            );
        }
    }

    Ok(())
}

#[tauri::command]
fn snap_dock_to_cursor(
    app: AppHandle,
    cursor_x: f64,
    cursor_y: f64,
    _edge_offset: f64,
) -> Result<String, String> {
    let window = app
        .get_webview_window("dock")
        .ok_or_else(|| "Dock window missing".to_string())?;

    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "No active monitor".to_string())?;

    let scale = monitor.scale_factor();
    let screen_size = monitor.size();
    let screen_pos = monitor.position();

    let phys_cx = (cursor_x * scale).round() as i32;
    let phys_cy = (cursor_y * scale).round() as i32;

    let dist_left = (phys_cx - screen_pos.x).max(0);
    let dist_right = (screen_pos.x + screen_size.width as i32 - phys_cx).max(0);
    let dist_top = (phys_cy - screen_pos.y).max(0);
    let dist_bottom = (screen_pos.y + screen_size.height as i32 - phys_cy).max(0);

    let min_all = dist_left.min(dist_right).min(dist_top).min(dist_bottom);

    let rel_x = ((phys_cx - screen_pos.x) as f64 / screen_size.width as f64).clamp(0.0, 1.0);
    let rel_y = ((phys_cy - screen_pos.y) as f64 / screen_size.height as f64).clamp(0.0, 1.0);

    let snapped = if min_all == dist_top {
        if rel_x < 0.33 {
            "top-left"
        } else if rel_x > 0.67 {
            "top-right"
        } else {
            "top"
        }
    } else if min_all == dist_left {
        if rel_y < 0.33 {
            "left-top"
        } else if rel_y > 0.67 {
            "left-bottom"
        } else {
            "left"
        }
    } else if min_all == dist_right {
        if rel_y < 0.33 {
            "right-top"
        } else if rel_y > 0.67 {
            "right-bottom"
        } else {
            "right"
        }
    } else if rel_x < 0.33 {
        "bottom-left"
    } else if rel_x > 0.67 {
        "bottom-right"
    } else {
        "bottom"
    };

    Ok(snapped.to_string())
}

#[tauri::command]
fn sync_dock_geometry(
    app: AppHandle,
    width_logical: f64,
    height_logical: f64,
    position: String,
    edge_offset: f64,
    axis_offset: f64,
    dock_scale: f64,
) -> Result<(), String> {
    let clamped_pct = (dock_scale.clamp(0.75, 1.35) * 100.0).round() as u32;
    DOCK_SCALE_PCT.store(clamped_pct, Ordering::SeqCst);

    let window = app
        .get_webview_window("dock")
        .ok_or_else(|| "Dock window missing".to_string())?;

    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "No active monitor".to_string())?;

    let scale = monitor.scale_factor();
    let screen_size = monitor.size();
    let screen_pos = monitor.position();

    let max_logical_w = (screen_size.width as f64 / scale) - 16.0;
    let max_logical_h = (screen_size.height as f64 / scale) - 16.0;

    let clamped_w_logical = width_logical.min(max_logical_w).max(240.0);
    let clamped_h_logical = height_logical.min(max_logical_h).max(74.0);

    let phys_w = (clamped_w_logical * scale).round() as i32;
    let phys_h = (clamped_h_logical * scale).round() as i32;

    let clamped_edge = (edge_offset.clamp(4.0, 48.0) * scale).round() as i32;
    let safe_margin = (8.0 * scale).round() as i32;

    let mut parts = position.split('-');
    let base_edge = parts.next().unwrap_or("bottom");
    let sub_align = parts.next().unwrap_or("center");

    let (min_shift, max_shift) = match sub_align {
        "left" | "top" => (0.0, 120.0),
        "right" | "bottom" => (-120.0, 0.0),
        _ => (-120.0, 120.0),
    };
    let shift = (axis_offset.clamp(min_shift, max_shift) * scale).round() as i32;

    let edge_code = match base_edge {
        "top" => 1,
        "left" => 2,
        "right" => 3,
        _ => 0,
    };
    DOCK_EDGE.store(edge_code, Ordering::SeqCst);

    let compute_horizontal_x = || {
        let min_x = screen_pos.x + safe_margin;
        let max_x = (screen_pos.x + screen_size.width as i32 - phys_w - safe_margin).max(min_x);
        let anchor_x = match sub_align {
            "left" => min_x,
            "right" => max_x,
            _ => screen_pos.x + ((screen_size.width as i32 - phys_w) / 2),
        };
        (anchor_x + shift).clamp(min_x, max_x)
    };

    let compute_vertical_y = || {
        let min_y = screen_pos.y + safe_margin;
        let max_y = (screen_pos.y + screen_size.height as i32 - phys_h - safe_margin).max(min_y);
        let anchor_y = match sub_align {
            "top" => min_y,
            "bottom" => max_y,
            _ => screen_pos.y + ((screen_size.height as i32 - phys_h) / 2),
        };
        (anchor_y + shift).clamp(min_y, max_y)
    };

    let (x, y) = match base_edge {
        "top" => (compute_horizontal_x(), screen_pos.y + clamped_edge),
        "left" => (screen_pos.x + clamped_edge, compute_vertical_y()),
        "right" => (
            screen_pos.x + screen_size.width as i32 - phys_w - clamped_edge,
            compute_vertical_y(),
        ),
        _ => (
            compute_horizontal_x(),
            screen_pos.y + screen_size.height as i32 - phys_h - clamped_edge,
        ),
    };

    let changed = LAST_X.swap(x, Ordering::SeqCst) != x
        || LAST_Y.swap(y, Ordering::SeqCst) != y
        || LAST_W.swap(phys_w, Ordering::SeqCst) != phys_w
        || LAST_H.swap(phys_h, Ordering::SeqCst) != phys_h;

    if changed {
        #[cfg(windows)]
        if let Ok(raw_hwnd) = window.hwnd() {
            use windows::Win32::{
                Foundation::HWND,
                UI::WindowsAndMessaging::{
                    SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOOWNERZORDER,
                },
            };
            unsafe {
                let _ = SetWindowPos(
                    HWND(raw_hwnd.0 as *mut _),
                    HWND_TOPMOST,
                    x,
                    y,
                    phys_w,
                    phys_h,
                    SWP_NOACTIVATE | SWP_NOOWNERZORDER,
                );
            }
        }
    }

    Ok(())
}

#[tauri::command]
fn update_appbar_reservation(
    app: AppHandle,
    reserve_appbar: bool,
    position: String,
    edge_offset: f64,
    dock_scale: f64,
) -> Result<(), String> {
    let window = app
        .get_webview_window("dock")
        .ok_or_else(|| "Dock window missing".to_string())?;

    let scale = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .map(|m| m.scale_factor())
        .unwrap_or(1.0);

    let clamped_edge = edge_offset.clamp(4.0, 48.0);
    let ratio = dock_scale.clamp(0.75, 1.35);
    let reserved_px = (((62.0 * ratio) + 6.0 + clamped_edge) * scale).round() as i32;
    let base_edge = position.split('-').next().unwrap_or("bottom");

    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        register_or_update_appbar(hwnd.0 as isize, reserved_px, base_edge, reserve_appbar);
    }

    Ok(())
}

#[tauri::command]
fn quit_dock_cleanly(app: AppHandle) {
    #[cfg(windows)]
    if let Some(window) = app.get_webview_window("dock") {
        if let Ok(hwnd) = window.hwnd() {
            unregister_appbar(hwnd.0 as isize);
        }
    }
    set_windows_taskbar_visible(true);
    app.exit(0);
}

#[tauri::command]
fn system_power_action(action: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        return win32::power::execute_power_action(&action);
    }
    #[cfg(not(windows))]
    {
        let _ = action;
        Ok(())
    }
}

fn spawn_cursor_hit_test_guard(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last_dock_ignore: Option<bool> = None;
        let mut last_header_ignore: Option<bool> = None;
        let mut last_controls_ignore: Option<bool> = None;
        let mut last_wallpaper_ignore: Option<bool> = None;
        let mut last_fullscreen_hidden: Option<bool> = None;
        let mut was_mouse_down = false;

        loop {
            std::thread::sleep(Duration::from_millis(35));
            #[cfg(windows)]
            {
                use windows::Win32::{
                    Foundation::{HWND, POINT, RECT},
                    Graphics::Gdi::{
                        GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
                    },
                    UI::{
                        Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON},
                        WindowsAndMessaging::{GetCursorPos, GetWindowRect, IsWindowVisible},
                    },
                };

                unsafe fn get_monitor_rect(hwnd: HWND, fallback: RECT) -> RECT {
                    let hmon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
                    let mut mi = MONITORINFO {
                        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                        ..Default::default()
                    };
                    if GetMonitorInfoW(hmon, &mut mi).as_bool() {
                        mi.rcMonitor
                    } else {
                        fallback
                    }
                }

                win32::power::track_start_menu_foreground();
                win32::launcher::track_foreground_app_window();
                let mut pt = POINT { x: 0, y: 0 };
                let got_cursor = unsafe { GetCursorPos(&mut pt).is_ok() };
                let (mouse_down, ctrl_shift_q) = unsafe {
                    let ctrl_down = (GetAsyncKeyState(0x11) as u16 & 0x8000) != 0;
                    let shift_down = (GetAsyncKeyState(0x10) as u16 & 0x8000) != 0;
                    let q_down = (GetAsyncKeyState(0x51) as u16 & 0x8000) != 0;
                    let l_down = (GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000) != 0;
                    let r_down = (GetAsyncKeyState(VK_RBUTTON.0 as i32) as u16 & 0x8000) != 0;
                    (l_down || r_down, ctrl_down && shift_down && q_down)
                };

                if ctrl_shift_q {
                    if let Some(window) = app.get_webview_window("dock") {
                        if let Ok(raw_hwnd) = window.hwnd() {
                            unregister_appbar(raw_hwnd.0 as isize);
                        }
                    }
                    set_windows_taskbar_visible(true);
                    std::process::exit(0);
                }

                let just_clicked = mouse_down && !was_mouse_down;
                was_mouse_down = mouse_down;

                // Hide top bar, controls pill, and dock when an external app/video enters true fullscreen
                let is_fullscreen_active = {
                    use windows::Win32::UI::WindowsAndMessaging::{
                        GetClassNameW, GetForegroundWindow, GetWindowThreadProcessId, IsIconic,
                    };
                    let fg = unsafe { GetForegroundWindow() };
                    let mut fs = false;
                    if !fg.0.is_null() {
                        let mut fg_pid: u32 = 0;
                        unsafe { GetWindowThreadProcessId(fg, Some(&mut fg_pid)) };
                        if fg_pid != 0 && fg_pid != std::process::id() && !unsafe { IsIconic(fg).as_bool() } {
                            let mut cls_buf = [0u16; 64];
                            let cls_len = unsafe { GetClassNameW(fg, &mut cls_buf) };
                            let cls = String::from_utf16_lossy(&cls_buf[..cls_len.max(0) as usize]);
                            if cls != "Progman" && cls != "WorkerW" && cls != "Shell_TrayWnd" {
                                let mut fg_rect = RECT::default();
                                if unsafe { GetWindowRect(fg, &mut fg_rect).is_ok() } {
                                    let mon = unsafe { get_monitor_rect(fg, fg_rect) };
                                    fs = fg_rect.left <= mon.left
                                        && fg_rect.top <= mon.top
                                        && fg_rect.right >= mon.right
                                        && fg_rect.bottom >= mon.bottom;
                                }
                            }
                        }
                    }
                    fs
                };

                if last_fullscreen_hidden != Some(is_fullscreen_active) {
                    last_fullscreen_hidden = Some(is_fullscreen_active);
                    for label in ["header", "controls", "dock"] {
                        if let Some(w) = app.get_webview_window(label) {
                            if is_fullscreen_active {
                                let _ = w.hide();
                            } else {
                                let _ = w.show();
                            }
                        }
                    }
                }

                if is_fullscreen_active {
                    continue;
                }

                if let Some(window) = app.get_webview_window("dock") {
                    let overlay_open = OVERLAY_OPEN.load(Ordering::SeqCst);
                    let edge = DOCK_EDGE.load(Ordering::SeqCst);
                    let frontend_ready = FRONTEND_READY.load(Ordering::SeqCst);
                    let mut should_ignore = true;

                    if let Ok(raw_hwnd) = window.hwnd() {
                        let scale = window.scale_factor().unwrap_or(1.0);
                        let dock_ratio = (DOCK_SCALE_PCT.load(Ordering::SeqCst) as f64) / 100.0;
                        let strip_thickness =
                            (((62.0 * dock_ratio) + 28.0) * scale).round() as i32;
                        let edge_trigger = (10.0 * scale).round() as i32;
                        let mut rect = RECT::default();
                        let hwnd_win32 = HWND(raw_hwnd.0 as *mut _);
                        let is_visible = unsafe { IsWindowVisible(hwnd_win32).as_bool() };

                        if frontend_ready
                            && is_visible
                            && got_cursor
                            && unsafe { GetWindowRect(hwnd_win32, &mut rect).is_ok() }
                        {
                            let mon = unsafe { get_monitor_rect(hwnd_win32, rect) };
                            let inside_window = pt.x >= rect.left
                                && pt.x <= rect.right
                                && pt.y >= rect.top
                                && pt.y <= rect.bottom;

                            if overlay_open
                                && just_clicked
                                && !inside_window
                                && !FILE_DIALOG_OPEN.load(Ordering::SeqCst)
                            {
                                OVERLAY_OPEN.store(false, Ordering::SeqCst);
                                let _ = app.emit("dismiss-overlays", ());
                            }

                            let in_dock_strip = match edge {
                                1 => {
                                    pt.x >= rect.left
                                        && pt.x <= rect.right
                                        && pt.y >= mon.top
                                        && pt.y <= (rect.top + strip_thickness)
                                }
                                2 => {
                                    pt.x >= mon.left
                                        && pt.x <= (rect.left + strip_thickness)
                                        && pt.y >= rect.top
                                        && pt.y <= rect.bottom
                                }
                                3 => {
                                    pt.x >= (rect.right - strip_thickness)
                                        && pt.x <= mon.right
                                        && pt.y >= rect.top
                                        && pt.y <= rect.bottom
                                }
                                _ => {
                                    pt.x >= rect.left
                                        && pt.x <= rect.right
                                        && pt.y >= (rect.bottom - strip_thickness)
                                        && pt.y <= mon.bottom
                                }
                            };

                            let in_edge_trigger = match edge {
                                1 => {
                                    pt.x >= rect.left
                                        && pt.x <= rect.right
                                        && pt.y >= mon.top
                                        && pt.y <= (mon.top + edge_trigger)
                                }
                                2 => {
                                    pt.x >= mon.left
                                        && pt.x <= (mon.left + edge_trigger)
                                        && pt.y >= rect.top
                                        && pt.y <= rect.bottom
                                }
                                3 => {
                                    pt.x >= (mon.right - edge_trigger)
                                        && pt.x <= mon.right
                                        && pt.y >= rect.top
                                        && pt.y <= rect.bottom
                                }
                                _ => {
                                    pt.x >= rect.left
                                        && pt.x <= rect.right
                                        && pt.y >= (mon.bottom - edge_trigger)
                                        && pt.y <= mon.bottom
                                }
                            };

                            let was_hovered = DOCK_HOVERED.load(Ordering::SeqCst);
                            let now_hovered = if was_hovered {
                                in_dock_strip
                            } else {
                                in_edge_trigger
                            };
                            if now_hovered != was_hovered {
                                DOCK_HOVERED.store(now_hovered, Ordering::SeqCst);
                                let _ = app.emit("dock-hover", now_hovered);
                            }

                            if OVERLAY_OPEN.load(Ordering::SeqCst) {
                                should_ignore = false;
                            } else if now_hovered {
                                should_ignore = !in_dock_strip;
                            } else {
                                // When hidden, remain completely click-through so apps behind are never blocked
                                should_ignore = true;
                            }
                        }
                    }

                    if last_dock_ignore != Some(should_ignore) {
                        last_dock_ignore = Some(should_ignore);
                        let _ = window.set_ignore_cursor_events(should_ignore);
                    }
                }

                if let Some(header) = app.get_webview_window("header") {
                    let header_overlay = HEADER_OVERLAY_OPEN.load(Ordering::SeqCst);
                    let header_ready = HEADER_READY.load(Ordering::SeqCst);
                    let mut should_ignore = true;

                    if let Ok(raw_hwnd) = header.hwnd() {
                        let scale = header.scale_factor().unwrap_or(1.0);
                        let menu_bar_height = (30.0 * scale).round() as i32;
                        let mut rect = RECT::default();
                        let hwnd_win32 = HWND(raw_hwnd.0 as *mut _);
                        let is_visible = unsafe { IsWindowVisible(hwnd_win32).as_bool() };

                        if header_ready
                            && is_visible
                            && got_cursor
                            && unsafe { GetWindowRect(hwnd_win32, &mut rect).is_ok() }
                        {
                            let mon = unsafe { get_monitor_rect(hwnd_win32, rect) };
                            let left_zone_end = mon.left + (420.0 * scale).round() as i32;
                            let right_zone_start = mon.right - (540.0 * scale).round() as i32;
                            let in_interactive_menu_zone = pt.y >= mon.top
                                && pt.y <= (mon.top + menu_bar_height)
                                && ((pt.x >= mon.left && pt.x <= left_zone_end)
                                    || (pt.x >= right_zone_start && pt.x <= mon.right));

                            if header_overlay && just_clicked && !in_interactive_menu_zone {
                                // Allow clicks inside dropdown area; dismiss if outside header window
                                let inside_window = pt.x >= rect.left
                                    && pt.x <= rect.right
                                    && pt.y >= rect.top
                                    && pt.y <= rect.bottom;
                                if !inside_window {
                                    HEADER_OVERLAY_OPEN.store(false, Ordering::SeqCst);
                                    let _ = app.emit("dismiss-header-overlays", ());
                                }
                            }

                            if !HEADER_HOVERED.load(Ordering::SeqCst) {
                                HEADER_HOVERED.store(true, Ordering::SeqCst);
                                let _ = app.emit("header-hover", true);
                            }

                            should_ignore = !(header_overlay || in_interactive_menu_zone);
                        }
                    }

                    if last_header_ignore != Some(should_ignore) {
                        last_header_ignore = Some(should_ignore);
                        let _ = header.set_ignore_cursor_events(should_ignore);
                    }
                }

                if let Some(ctrl) = app.get_webview_window("controls") {
                    let ctrl_overlay = CONTROLS_OVERLAY_OPEN.load(Ordering::SeqCst);
                    let mut ctrl_ignore = true;
                    if let Ok(raw_hwnd) = ctrl.hwnd() {
                        let scale = ctrl.scale_factor().unwrap_or(1.0);
                        let mut rect = RECT::default();
                        let hwnd_win32 = HWND(raw_hwnd.0 as *mut _);
                        if got_cursor && unsafe { GetWindowRect(hwnd_win32, &mut rect).is_ok() } {
                            let pill_w = (210.0 * scale).round() as i32;
                            let pill_h = (48.0 * scale).round() as i32;
                            let in_pill = pt.x >= (rect.right - pill_w)
                                && pt.x <= rect.right
                                && pt.y >= (rect.bottom - pill_h)
                                && pt.y <= rect.bottom;
                            if ctrl_overlay && just_clicked {
                                let inside_ctrl = pt.x >= rect.left
                                    && pt.x <= rect.right
                                    && pt.y >= rect.top
                                    && pt.y <= rect.bottom;
                                if !inside_ctrl {
                                    CONTROLS_OVERLAY_OPEN.store(false, Ordering::SeqCst);
                                    let _ = app.emit("dismiss-controls-overlays", ());
                                }
                            }
                            ctrl_ignore = !(ctrl_overlay || in_pill);
                        }
                    }
                    if last_controls_ignore != Some(ctrl_ignore) {
                        last_controls_ignore = Some(ctrl_ignore);
                        let _ = ctrl.set_ignore_cursor_events(ctrl_ignore);
                    }
                }

                // Selective click-through for Desktop Widgets on the "wallpaper" canvas
                if let Some(wp) = app.get_webview_window("wallpaper") {
                    let mut wp_ignore = !WALLPAPER_DRAGGING.load(Ordering::SeqCst);
                    if wp_ignore {
                        if let (Ok(wp_pos), Ok(scale)) = (wp.inner_position(), wp.scale_factor()) {
                            let rects = wallpaper_widget_rects()
                                .lock()
                                .map(|g| g.clone())
                                .unwrap_or_default();
                            let hit_widget = rects.iter().any(|r| {
                                let left = wp_pos.x + (r[0] * scale).round() as i32;
                                let top = wp_pos.y + (r[1] * scale).round() as i32;
                                let right = wp_pos.x + (r[2] * scale).round() as i32;
                                let bottom = wp_pos.y + (r[3] * scale).round() as i32;
                                pt.x >= left && pt.x <= right && pt.y >= top && pt.y <= bottom
                            });
                            if hit_widget {
                                wp_ignore = false;
                            }
                        }
                    }
                    if last_wallpaper_ignore != Some(wp_ignore) {
                        last_wallpaper_ignore = Some(wp_ignore);
                        let _ = wp.set_ignore_cursor_events(wp_ignore);
                    }
                } else {
                    last_wallpaper_ignore = None;
                }
            }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data = app.path().app_data_dir()?;
            let db = Arc::new(Database::init(app_data).expect("Failed to initialize SQLite"));
            app.manage(db.clone());

            #[cfg(windows)]
            {
                let db_screentime = db.clone();
                screentime::spawn_screentime_tracker(db_screentime);
                let db_index = db.clone();
                std::thread::spawn(move || {
                    let _ = telemetry::indexer::load_or_build_app_index(&db_index);
                });
            }

            spawn_taskbar_watchdog();
            start_taskbar_guard();
            win32::hang_guard::spawn_hang_guard();
            win32::hotkey::spawn_global_hotkey(app.handle().clone());
            win32::active_app::spawn_active_app_tracker(app.handle().clone());
            win32::minimize_fx::spawn_minimize_fx_hook(app.handle().clone());

            if let Some(window) = app.get_webview_window("dock") {
                let _ = window.set_ignore_cursor_events(true);
                apply_dock_backdrop(&window);
                let _ = sync_dock_geometry(
                    app.handle().clone(),
                    640.0,
                    420.0,
                    "bottom".to_string(),
                    10.0,
                    0.0,
                    1.0,
                );
            }

            if let Some(header) = app.get_webview_window("header") {
                let _ = header.set_ignore_cursor_events(true);
                apply_dock_backdrop(&header);
                let _ = sync_header_geometry(
                    app.handle().clone(),
                    9999.0,
                    430.0,
                    0.0,
                    Some(260.0),
                    Some(440.0),
                    Some(1.0),
                );
            }

            if let Some(ctrl) = app.get_webview_window("controls") {
                let _ = ctrl.set_ignore_cursor_events(true);
                apply_dock_backdrop(&ctrl);
                if let Ok(Some(mon)) = ctrl.primary_monitor() {
                    let s = mon.scale_factor();
                    let p = mon.position();
                    let sz = mon.size();
                    let w = (380.0 * s).round() as i32;
                    let h = (420.0 * s).round() as i32;
                    let x = p.x + sz.width as i32 - w;
                    let y = p.y + sz.height as i32 - h;
                    let _ = ctrl.set_position(tauri::PhysicalPosition::new(x, y));
                }
            }

            spawn_cursor_hit_test_guard(app.handle().clone());

            Ok(())
        })
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::ScaleFactorChanged { .. } => {
                LAST_X.store(i32::MIN, Ordering::SeqCst);
                LAST_Y.store(i32::MIN, Ordering::SeqCst);
                LAST_W.store(0, Ordering::SeqCst);
                LAST_H.store(0, Ordering::SeqCst);
                HEADER_LAST_X.store(i32::MIN, Ordering::SeqCst);
                HEADER_LAST_Y.store(i32::MIN, Ordering::SeqCst);
                HEADER_LAST_W.store(0, Ordering::SeqCst);
                HEADER_LAST_H.store(0, Ordering::SeqCst);
                let _ = window.app_handle().emit("display-metrics-changed", ());
            }
            tauri::WindowEvent::Focused(false) => {
                if window.label() == "command" {
                    let _ = window.hide();
                }
            }
            tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed => {
                if window.label() == "dock" {
                    #[cfg(windows)]
                    if let Ok(hwnd) = window.hwnd() {
                        unregister_appbar(hwnd.0 as isize);
                    }
                    set_windows_taskbar_visible(true);
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            load_dock_state,
            save_dock_state,
            load_kv_state,
            save_kv_state,
            launch_app_target,
            open_file_location,
            open_uninstall_settings,
            pick_wallpaper_file,
            set_still_wallpaper,
            set_live_wallpaper,
            get_running_apps,
            pick_executable_file,
            get_desktop_apps,
            resolve_app_icon,
            get_now_playing,
            control_media,
            get_hardware_toggles,
            set_hardware_toggle,
            get_wifi_networks,
            connect_wifi,
            get_bluetooth_devices,
            toggle_bt_device,
            get_volume,
            set_volume,
            get_notifications,
            dismiss_notification,
            open_action_center,
            get_screen_time,
            get_disk_storage,
            get_systray_items,
            click_systray_item,
            get_fx_rates,
            connect_gmail,
            disconnect_gmail,
            get_gmail_inbox,
            mark_gmail_read,
            get_social_counters,
            save_social_config,
            get_markets_snapshot,
            save_markets_watchlist,
            get_calendar_events,
            create_calendar_event,
            update_calendar_event,
            delete_calendar_event,
            set_calendar_ics_url,
            import_calendar_ics,
            get_weather,
            search_weather_cities,
            set_dock_overlay_open,
            set_header_overlay_open,
            set_controls_overlay_open,
            open_widget_gallery_window,
            open_service_login_window,
            heartbeat_ping,
            sync_header_island_rects,
            sync_wallpaper_widget_rects,
            set_wallpaper_dragging,
            sync_wallpaper_canvas,
            mark_dock_ready,
            mark_header_ready,
            drag_dock_to_cursor,
            snap_dock_to_cursor,
            sync_dock_geometry,
            sync_header_geometry,
            update_appbar_reservation,
            quit_dock_cleanly,
            system_power_action,
            open_windows_start_menu,
            toggle_command_bar,
            hide_command_bar,
            get_active_app,
            send_app_menu_shortcut,
            list_open_windows,
            focus_or_restore_window,
            minimize_window,
            get_recycle_bin_status,
            open_recycle_bin,
            empty_recycle_bin,
            get_installed_apps,
            toggle_launchpad,
            hide_launchpad,
            update_top_appbar_reservation,
            search_indexed_apps,
            rebuild_app_index,
            search_local_files,
            get_ai_config,
            save_ai_config,
            parse_ai_intent,
            check_app_updates,
        ])
        .run(tauri::generate_context!())
        .expect("error while running AuraDock");
}