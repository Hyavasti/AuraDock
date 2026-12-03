use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager};

static LIVE_WALLPAPER_ACTIVE: AtomicBool = AtomicBool::new(false);
static DESKTOP_WIDGETS_ACTIVE: AtomicBool = AtomicBool::new(false);

#[cfg(windows)]
pub fn set_still_wallpaper(path: &str) -> Result<(), String> {
    use windows::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SPI_SETDESKWALLPAPER,
    };

    let clean = path.trim().trim_matches('"');
    if clean.is_empty() || !Path::new(clean).exists() {
        return Err("Wallpaper image file not found".into());
    }

    let wide: Vec<u16> = clean.encode_utf16().chain(std::iter::once(0)).collect();
    let ok = unsafe {
        SystemParametersInfoW(
            SPI_SETDESKWALLPAPER,
            0,
            Some(wide.as_ptr() as *mut _),
            SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
        )
    };
    if ok.is_err() {
        return Err("Failed to set Windows desktop wallpaper".into());
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn set_still_wallpaper(_path: &str) -> Result<(), String> {
    Err("Unsupported platform".into())
}

#[cfg(windows)]
fn position_wallpaper_window(app: &AppHandle, window: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, GWL_STYLE, HWND_BOTTOM,
        SWP_FRAMECHANGED, SWP_NOACTIVATE, WS_CAPTION, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
        WS_POPUP, WS_THICKFRAME,
    };

    let (mon_x, mon_y, mon_w, mon_h) = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| {
            let p = m.position();
            let s = m.size();
            (p.x, p.y, s.width as i32, s.height as i32)
        })
        .unwrap_or((0, 0, 1920, 1080));

    if let Ok(raw) = window.hwnd() {
        let hwnd = HWND(raw.0 as *mut _);
        unsafe {
            // Strip any residual DWM frame/border styles so the window covers 100% edge-to-edge.
            let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
            let clean_style = (style & !(WS_CAPTION.0 as isize) & !(WS_THICKFRAME.0 as isize))
                | (WS_POPUP.0 as isize);
            SetWindowLongPtrW(hwnd, GWL_STYLE, clean_style);

            let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            SetWindowLongPtrW(
                hwnd,
                GWL_EXSTYLE,
                ex_style | (WS_EX_TOOLWINDOW.0 as isize) | (WS_EX_NOACTIVATE.0 as isize),
            );

            let _ = SetWindowPos(
                hwnd,
                HWND_BOTTOM,
                mon_x,
                mon_y,
                mon_w,
                mon_h,
                SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }
}

pub async fn sync_wallpaper_canvas(app: &AppHandle, has_widgets: bool) -> Result<(), String> {
    DESKTOP_WIDGETS_ACTIVE.store(has_widgets, Ordering::SeqCst);
    ensure_or_close_wallpaper_window(app, None).await
}

pub async fn set_live_wallpaper(app: &AppHandle, active: bool, source: String) -> Result<(), String> {
    LIVE_WALLPAPER_ACTIVE.store(active, Ordering::SeqCst);
    ensure_or_close_wallpaper_window(app, if active { Some(source) } else { Some(String::new()) }).await
}

async fn ensure_or_close_wallpaper_window(
    app: &AppHandle,
    live_source_event: Option<String>,
) -> Result<(), String> {
    let keep_open = LIVE_WALLPAPER_ACTIVE.load(Ordering::SeqCst)
        || DESKTOP_WIDGETS_ACTIVE.load(Ordering::SeqCst);

    if !keep_open {
        if let Some(win) = app.get_webview_window("wallpaper") {
            let _ = win.close();
        }
        return Ok(());
    }

    if let Some(win) = app.get_webview_window("wallpaper") {
        let was_visible = win.is_visible().unwrap_or(false);
        if !was_visible {
            let _ = win.show();
            #[cfg(windows)]
            position_wallpaper_window(app, &win);
        }
        if let Some(src) = live_source_event {
            let _ = app.emit("live-wallpaper-updated", src);
        }
        return Ok(());
    }

    let (mon_x, mon_y, mon_w, mon_h) = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| {
            let s = m.scale_factor();
            let p = m.position();
            (
                p.x as f64 / s,
                p.y as f64 / s,
                m.size().width as f64 / s,
                m.size().height as f64 / s,
            )
        })
        .unwrap_or((0.0, 0.0, 1920.0, 1080.0));

    let win = tauri::WebviewWindowBuilder::new(
        app,
        "wallpaper",
        tauri::WebviewUrl::App("index.html".into()),
    )
    .title("AuraDock Live Wallpaper")
    .position(mon_x, mon_y)
    .inner_size(mon_w, mon_h)
    .transparent(true)
    .background_color(tauri::window::Color(0, 0, 0, 0))
    .resizable(false)
    .decorations(false)
    .shadow(false)
    .skip_taskbar(true)
    .focused(false)
    .build()
    .map_err(|e| e.to_string())?;

    let _ = win.set_ignore_cursor_events(true);
    #[cfg(windows)]
    position_wallpaper_window(app, &win);
    if let Some(src) = live_source_event {
        let _ = app.emit("live-wallpaper-updated", src);
    }
    Ok(())
}
