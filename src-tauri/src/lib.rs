pub mod db;
pub mod win32;

use db::store::Database;
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU32, AtomicU8, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use win32::{
    appbar::{register_or_update_appbar, unregister_appbar},
    taskbar::{set_windows_taskbar_visible, start_taskbar_guard},
    vibrancy::apply_dock_backdrop,
    watchdog::spawn_taskbar_watchdog,
};

static LAST_X: AtomicI32 = AtomicI32::new(i32::MIN);
static LAST_Y: AtomicI32 = AtomicI32::new(i32::MIN);
static LAST_W: AtomicI32 = AtomicI32::new(0);
static LAST_H: AtomicI32 = AtomicI32::new(0);
static OVERLAY_OPEN: AtomicBool = AtomicBool::new(false);
// 0 = bottom, 1 = top, 2 = left, 3 = right
static DOCK_EDGE: AtomicU8 = AtomicU8::new(0);
static DOCK_SCALE_PCT: AtomicU32 = AtomicU32::new(100);

#[tauri::command]
fn load_dock_state(db: State<'_, Database>) -> Result<Option<String>, String> {
    db.get_state("dock_layout_v1")
}

#[tauri::command]
fn save_dock_state(db: State<'_, Database>, payload: String) -> Result<(), String> {
    db.set_state("dock_layout_v1", &payload)
}

#[tauri::command]
fn launch_app_target(target: String, args: Vec<String>) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        Command::new("cmd")
            .args(["/C", "start", "", &target])
            .args(&args)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn pick_executable_file() -> Result<Option<String>, String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let script = r#"Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.OpenFileDialog; $f.Filter = 'Applications (*.exe;*.lnk;*.bat;*.cmd)|*.exe;*.lnk;*.bat;*.cmd|All files (*.*)|*.*'; if ($f.ShowDialog() -eq 'OK') { Write-Output $f.FileName }"#;
        let output = Command::new("powershell")
            .args(["-NoProfile", "-STA", "-Command", script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| e.to_string())?;
        let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if path.is_empty() {
            return Ok(None);
        }
        return Ok(Some(path));
    }
    #[cfg(not(windows))]
    Ok(None)
}

#[cfg(windows)]
fn extract_exe_icon_data_url(exe_path: &str) -> Option<String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use std::path::Path;
    use windows::{
        core::PCWSTR,
        Win32::{
            Graphics::Gdi::{
                CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP,
                BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
            },
            UI::{
                Shell::ExtractIconExW,
                WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO},
            },
        },
    };

    if !Path::new(exe_path).exists() {
        return None;
    }

    let wide: Vec<u16> = exe_path.encode_utf16().chain(std::iter::once(0)).collect();
    unsafe {
        let mut large_icon = HICON::default();
        let count = ExtractIconExW(
            PCWSTR(wide.as_ptr()),
            0,
            Some(&mut large_icon),
            None,
            1,
        );
        if count == 0 || large_icon.0.is_null() {
            return None;
        }

        let mut icon_info = ICONINFO::default();
        if GetIconInfo(large_icon, &mut icon_info).is_err() {
            let _ = DestroyIcon(large_icon);
            return None;
        }

        let mut bmp = BITMAP::default();
        GetObjectW(
            icon_info.hbmColor,
            std::mem::size_of::<BITMAP>() as i32,
            Some(&mut bmp as *mut _ as *mut _),
        );

        let width = bmp.bmWidth;
        let height = bmp.bmHeight;
        if width <= 0 || height <= 0 {
            if !icon_info.hbmColor.0.is_null() {
                let _ = DeleteObject(icon_info.hbmColor);
            }
            if !icon_info.hbmMask.0.is_null() {
                let _ = DeleteObject(icon_info.hbmMask);
            }
            let _ = DestroyIcon(large_icon);
            return None;
        }

        let mut bi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height, // top-down
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let mut pixels = vec![0u8; (width * height * 4) as usize];
        let hdc = CreateCompatibleDC(None);
        let lines = GetDIBits(
            hdc,
            icon_info.hbmColor,
            0,
            height as u32,
            Some(pixels.as_mut_ptr() as *mut _),
            &mut bi,
            DIB_RGB_COLORS,
        );
        let _ = DeleteDC(hdc);

        if !icon_info.hbmColor.0.is_null() {
            let _ = DeleteObject(icon_info.hbmColor);
        }
        if !icon_info.hbmMask.0.is_null() {
            let _ = DeleteObject(icon_info.hbmMask);
        }
        let _ = DestroyIcon(large_icon);

        if lines == 0 {
            return None;
        }

        // Convert BGRA -> RGBA
        for chunk in pixels.chunks_exact_mut(4) {
            chunk.swap(0, 2);
        }

        let mut png_bytes: Vec<u8> = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut png_bytes, width as u32, height as u32);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().ok()?;
            writer.write_image_data(&pixels).ok()?;
        }

        Some(format!("data:image/png;base64,{}", STANDARD.encode(png_bytes)))
    }
}

#[tauri::command]
fn resolve_app_icon(target: String) -> Option<String> {
    #[cfg(windows)]
    {
        let trimmed = target.trim().trim_matches('"');
        if std::path::Path::new(trimmed).exists() {
            return extract_exe_icon_data_url(trimmed);
        }
        let lower = trimmed.to_ascii_lowercase();
        if lower.contains("spotify") {
            if let Ok(appdata) = std::env::var("APPDATA") {
                let candidate = format!(r"{}\Spotify\Spotify.exe", appdata);
                if let Some(icon) = extract_exe_icon_data_url(&candidate) {
                    return Some(icon);
                }
            }
        }
        if lower == "chrome.exe" {
            for candidate in [
                r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            ] {
                if let Some(icon) = extract_exe_icon_data_url(candidate) {
                    return Some(icon);
                }
            }
        }
        if lower == "code" || lower == "code.exe" {
            if let Ok(local) = std::env::var("LOCALAPPDATA") {
                let candidate = format!(r"{}\Programs\Microsoft VS Code\Code.exe", local);
                if let Some(icon) = extract_exe_icon_data_url(&candidate) {
                    return Some(icon);
                }
            }
        }
    }
    None
}

#[tauri::command]
fn set_dock_overlay_open(open: bool) {
    OVERLAY_OPEN.store(open, Ordering::SeqCst);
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

fn spawn_cursor_hit_test_guard(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last_ignore: Option<bool> = None;
        let mut was_mouse_down = false;

        loop {
            std::thread::sleep(Duration::from_millis(35));
            #[cfg(windows)]
            if let Some(window) = app.get_webview_window("dock") {
                use windows::Win32::{
                    Foundation::{HWND, POINT, RECT},
                    UI::{
                        Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON},
                        WindowsAndMessaging::{GetCursorPos, GetWindowRect},
                    },
                };

                let overlay_open = OVERLAY_OPEN.load(Ordering::SeqCst);
                let edge = DOCK_EDGE.load(Ordering::SeqCst);
                let mut should_ignore = false;

                if let Ok(raw_hwnd) = window.hwnd() {
                    let scale = window.scale_factor().unwrap_or(1.0);
                    let dock_ratio = (DOCK_SCALE_PCT.load(Ordering::SeqCst) as f64) / 100.0;
                    let strip_thickness = (((62.0 * dock_ratio) + 12.0) * scale).round() as i32;
                    let mut pt = POINT { x: 0, y: 0 };
                    let mut rect = RECT::default();

                    unsafe {
                        let l_down = (GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000) != 0;
                        let r_down = (GetAsyncKeyState(VK_RBUTTON.0 as i32) as u16 & 0x8000) != 0;
                        let mouse_down = l_down || r_down;

                        if GetCursorPos(&mut pt).is_ok()
                            && GetWindowRect(HWND(raw_hwnd.0 as *mut _), &mut rect).is_ok()
                        {
                            let inside_window = pt.x >= rect.left
                                && pt.x <= rect.right
                                && pt.y >= rect.top
                                && pt.y <= rect.bottom;

                            if overlay_open && mouse_down && !was_mouse_down && !inside_window {
                                OVERLAY_OPEN.store(false, Ordering::SeqCst);
                                let _ = app.emit("dismiss-overlays", ());
                            }
                            was_mouse_down = mouse_down;

                            if !OVERLAY_OPEN.load(Ordering::SeqCst) {
                                let in_dock_strip = match edge {
                                    1 => {
                                        pt.x >= rect.left
                                            && pt.x <= rect.right
                                            && pt.y >= rect.top
                                            && pt.y <= (rect.top + strip_thickness)
                                    }
                                    2 => {
                                        pt.x >= rect.left
                                            && pt.x <= (rect.left + strip_thickness)
                                            && pt.y >= rect.top
                                            && pt.y <= rect.bottom
                                    }
                                    3 => {
                                        pt.x >= (rect.right - strip_thickness)
                                            && pt.x <= rect.right
                                            && pt.y >= rect.top
                                            && pt.y <= rect.bottom
                                    }
                                    _ => {
                                        pt.x >= rect.left
                                            && pt.x <= rect.right
                                            && pt.y >= (rect.bottom - strip_thickness)
                                            && pt.y <= rect.bottom
                                    }
                                };
                                should_ignore = !in_dock_strip;
                            }
                        }
                    }
                }

                if last_ignore != Some(should_ignore) {
                    last_ignore = Some(should_ignore);
                    let _ = window.set_ignore_cursor_events(should_ignore);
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
            let db = Database::init(app_data).expect("Failed to initialize SQLite");
            app.manage(db);

            spawn_taskbar_watchdog();
            start_taskbar_guard();
            set_windows_taskbar_visible(false);

            if let Some(window) = app.get_webview_window("dock") {
                apply_dock_backdrop(&window);
                let _ = sync_dock_geometry(
                    app.handle().clone(),
                    560.0,
                    472.0,
                    "bottom".to_string(),
                    10.0,
                    0.0,
                    1.0,
                );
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
                let _ = window.app_handle().emit("display-metrics-changed", ());
            }
            tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed => {
                #[cfg(windows)]
                if let Ok(hwnd) = window.hwnd() {
                    unregister_appbar(hwnd.0 as isize);
                }
                set_windows_taskbar_visible(true);
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            load_dock_state,
            save_dock_state,
            launch_app_target,
            pick_executable_file,
            resolve_app_icon,
            set_dock_overlay_open,
            drag_dock_to_cursor,
            snap_dock_to_cursor,
            sync_dock_geometry,
            update_appbar_reservation,
            quit_dock_cleanly,
        ])
        .run(tauri::generate_context!())
        .expect("error while running AuraDock");
}