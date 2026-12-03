use tauri::{AppHandle, Emitter, Manager, PhysicalPosition};

#[cfg(windows)]
use std::sync::atomic::{AtomicBool, Ordering};

#[cfg(windows)]
static HOTKEY_RUNNING: AtomicBool = AtomicBool::new(false);

const COMMAND_WIN_WIDTH: i32 = 680;
const COMMAND_WIN_HEIGHT: i32 = 440;

#[cfg(windows)]
fn position_command_window_on_active_monitor(window: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    let mut pt = POINT { x: 0, y: 0 };
    let _ = unsafe { GetCursorPos(&mut pt) };
    let hmon = unsafe { MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST) };
    let mut mi = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    if unsafe { GetMonitorInfoW(hmon, &mut mi).as_bool() } {
        let work = mi.rcWork;
        let scale = window.scale_factor().unwrap_or(1.0);
        let win_w = (COMMAND_WIN_WIDTH as f64 * scale).round() as i32;
        let win_h = (COMMAND_WIN_HEIGHT as f64 * scale).round() as i32;
        let mon_w = work.right - work.left;
        let mon_h = work.bottom - work.top;

        let x = work.left + ((mon_w - win_w) / 2).max(0);
        // Place in upper third of active monitor
        let y = work.top + ((mon_h - win_h) / 4).max(32);
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
}

pub fn show_command_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("command") {
        #[cfg(windows)]
        position_command_window_on_active_monitor(&window);

        let _ = window.show();
        let _ = window.set_focus();
        let _ = app.emit("command-bar-opened", ());
    }
}

pub fn hide_command_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("command") {
        let _ = window.hide();
    }
}

pub fn toggle_launchpad_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("launchpad") {
        let is_vis = win.is_visible().unwrap_or(false);
        if is_vis {
            let _ = win.hide();
        } else {
            let _ = win.show();
            let _ = win.set_focus();
            let _ = app.emit("launchpad-opened", ());
        }
        return;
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

    if let Ok(win) = tauri::WebviewWindowBuilder::new(
        app,
        "launchpad",
        tauri::WebviewUrl::App("index.html".into()),
    )
    .title("AuraDock Launchpad")
    .position(mon_x, mon_y)
    .inner_size(mon_w, mon_h)
    .transparent(true)
    .background_color(tauri::window::Color(0, 0, 0, 0))
    .resizable(false)
    .decorations(false)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .build()
    {
        let _ = win.set_focus();
        let _ = app.emit("launchpad-opened", ());
    }
}

pub fn hide_launchpad_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("launchpad") {
        let _ = win.hide();
    }
}

pub fn toggle_command_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("command") {
        let is_vis = window.is_visible().unwrap_or(false);
        if is_vis {
            hide_command_window(app);
        } else {
            show_command_window(app);
        }
    }
}

#[cfg(windows)]
pub fn spawn_global_hotkey(app: AppHandle) {
    if HOTKEY_RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }

    std::thread::spawn(move || {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::Input::KeyboardAndMouse::{
            RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_NOREPEAT, VK_F4, VK_SPACE,
        };
        use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, MSG, WM_HOTKEY};

        const HOTKEY_ID: i32 = 0x4144; // "AD" (Alt+Space)
        const LAUNCHPAD_HOTKEY_ID: i32 = 0x4C50; // "LP" (F4)
        let registered = unsafe {
            RegisterHotKey(
                HWND::default(),
                HOTKEY_ID,
                MOD_ALT | MOD_NOREPEAT,
                VK_SPACE.0 as u32,
            )
        };
        let _ = unsafe {
            RegisterHotKey(
                HWND::default(),
                LAUNCHPAD_HOTKEY_ID,
                MOD_NOREPEAT,
                VK_F4.0 as u32,
            )
        };

        if registered.is_err() {
            eprintln!("AuraDock: Alt+Space global hotkey already in use by another app.");
        }

        let mut msg = MSG::default();
        while unsafe { GetMessageW(&mut msg, HWND::default(), 0, 0).as_bool() } {
            if msg.message == WM_HOTKEY {
                let id = msg.wParam.0 as i32;
                if id == HOTKEY_ID {
                    toggle_command_window(&app);
                } else if id == LAUNCHPAD_HOTKEY_ID {
                    toggle_launchpad_window(&app);
                }
            }
        }

        let _ = unsafe { UnregisterHotKey(HWND::default(), HOTKEY_ID) };
        let _ = unsafe { UnregisterHotKey(HWND::default(), LAUNCHPAD_HOTKEY_ID) };
        HOTKEY_RUNNING.store(false, Ordering::SeqCst);
    });
}

#[cfg(not(windows))]
pub fn spawn_global_hotkey(_app: AppHandle) {}
