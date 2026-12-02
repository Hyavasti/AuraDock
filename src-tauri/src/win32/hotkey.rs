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
            RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_NOREPEAT, VK_SPACE,
        };
        use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, MSG, WM_HOTKEY};

        const HOTKEY_ID: i32 = 0x4144; // "AD"
        let registered = unsafe {
            RegisterHotKey(
                HWND::default(),
                HOTKEY_ID,
                MOD_ALT | MOD_NOREPEAT,
                VK_SPACE.0 as u32,
            )
        };

        if registered.is_err() {
            eprintln!("AuraDock: Alt+Space global hotkey already in use by another app.");
            HOTKEY_RUNNING.store(false, Ordering::SeqCst);
            return;
        }

        let mut msg = MSG::default();
        while unsafe { GetMessageW(&mut msg, HWND::default(), 0, 0).as_bool() } {
            if msg.message == WM_HOTKEY && msg.wParam.0 as i32 == HOTKEY_ID {
                toggle_command_window(&app);
            }
        }

        let _ = unsafe { UnregisterHotKey(HWND::default(), HOTKEY_ID) };
        HOTKEY_RUNNING.store(false, Ordering::SeqCst);
    });
}

#[cfg(not(windows))]
pub fn spawn_global_hotkey(_app: AppHandle) {}
