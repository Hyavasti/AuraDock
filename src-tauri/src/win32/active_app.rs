use serde::Serialize;
use std::sync::atomic::{AtomicIsize, Ordering};
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveAppInfo {
    pub app_name: String,
    pub window_title: String,
    pub pid: u32,
    pub process_name: String,
    pub hwnd: isize,
}

static LAST_EXTERNAL_HWND: AtomicIsize = AtomicIsize::new(0);
static ACTIVE_APP_STATE: OnceLock<Mutex<ActiveAppInfo>> = OnceLock::new();
static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();

fn state_lock() -> &'static Mutex<ActiveAppInfo> {
    ACTIVE_APP_STATE.get_or_init(|| {
        Mutex::new(ActiveAppInfo {
            app_name: "Finder".to_string(),
            window_title: "Desktop".to_string(),
            pid: 0,
            process_name: "explorer.exe".to_string(),
            hwnd: 0,
        })
    })
}

fn friendly_app_name(process_name: &str, window_title: &str) -> String {
    let lower = process_name.to_lowercase();
    match lower.as_str() {
        "explorer.exe" => "Finder".to_string(),
        "chrome.exe" => "Google Chrome".to_string(),
        "msedge.exe" => "Microsoft Edge".to_string(),
        "firefox.exe" => "Firefox".to_string(),
        "code.exe" => "VS Code".to_string(),
        "spotify.exe" => "Spotify".to_string(),
        "windowsterminal.exe" | "wt.exe" => "Terminal".to_string(),
        "powershell.exe" | "pwsh.exe" => "PowerShell".to_string(),
        "discord.exe" => "Discord".to_string(),
        "slack.exe" => "Slack".to_string(),
        "notepad.exe" => "Notes".to_string(),
        "" => {
            if window_title.is_empty() {
                "Finder".to_string()
            } else {
                window_title.to_string()
            }
        }
        _ => {
            let stem = lower.strip_suffix(".exe").unwrap_or(&lower);
            let mut chars = stem.chars();
            match chars.next() {
                None => "Finder".to_string(),
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
            }
        }
    }
}

#[cfg(windows)]
fn inspect_hwnd(hwnd_raw: isize) -> Option<ActiveAppInfo> {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::{CloseHandle, HWND};
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsWindow,
    };

    if hwnd_raw == 0 {
        return None;
    }
    let hwnd = HWND(hwnd_raw as *mut _);
    unsafe {
        if !IsWindow(hwnd).as_bool() {
            return None;
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 || pid == std::process::id() {
            return None;
        }

        let title_len = GetWindowTextLengthW(hwnd);
        let window_title = if title_len > 0 {
            let mut buf = vec![0u16; (title_len + 1) as usize];
            let copied = GetWindowTextW(hwnd, &mut buf);
            String::from_utf16_lossy(&buf[..copied.max(0) as usize])
        } else {
            String::new()
        };

        let mut process_name = String::new();
        if let Ok(proc_handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            let mut path_buf = vec![0u16; 512];
            let mut size = path_buf.len() as u32;
            if QueryFullProcessImageNameW(
                proc_handle,
                PROCESS_NAME_WIN32,
                PWSTR(path_buf.as_mut_ptr()),
                &mut size,
            )
            .is_ok()
            {
                let full = String::from_utf16_lossy(&path_buf[..size as usize]);
                if let Some(file_name) = std::path::Path::new(&full).file_name() {
                    process_name = file_name.to_string_lossy().to_string();
                }
            }
            let _ = CloseHandle(proc_handle);
        }

        let app_name = friendly_app_name(&process_name, &window_title);
        Some(ActiveAppInfo {
            app_name,
            window_title,
            pid,
            process_name,
            hwnd: hwnd_raw,
        })
    }
}

#[cfg(windows)]
fn update_from_hwnd(hwnd_raw: isize) {
    if let Some(info) = inspect_hwnd(hwnd_raw) {
        LAST_EXTERNAL_HWND.store(hwnd_raw, Ordering::SeqCst);
        if let Ok(mut guard) = state_lock().lock() {
            *guard = info.clone();
        }
        if let Some(app) = APP_HANDLE.get() {
            let _ = app.emit("active-app-changed", info);
        }
    }
}

#[cfg(windows)]
unsafe extern "system" fn win_event_proc(
    _hook: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
    _event: u32,
    hwnd: windows::Win32::Foundation::HWND,
    id_object: i32,
    _id_child: i32,
    _id_event_thread: u32,
    _dwms_event_time: u32,
) {
    if id_object != 0 {
        return;
    }
    let raw = hwnd.0 as isize;
    if raw != 0 {
        update_from_hwnd(raw);
    }
}

pub fn spawn_active_app_tracker(app: AppHandle) {
    let _ = APP_HANDLE.set(app);
    #[cfg(windows)]
    std::thread::spawn(|| {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::Accessibility::SetWinEventHook;
        use windows::Win32::UI::WindowsAndMessaging::{
            DispatchMessageW, GetForegroundWindow, GetMessageW, TranslateMessage,
            EVENT_OBJECT_NAMECHANGE, EVENT_SYSTEM_FOREGROUND, MSG, WINEVENT_OUTOFCONTEXT,
            WINEVENT_SKIPOWNPROCESS,
        };

        unsafe {
            let initial = GetForegroundWindow();
            if !initial.0.is_null() {
                update_from_hwnd(initial.0 as isize);
            }

            let _h1 = SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_FOREGROUND,
                None,
                Some(win_event_proc),
                0,
                0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
            );
            let _h2 = SetWinEventHook(
                EVENT_OBJECT_NAMECHANGE,
                EVENT_OBJECT_NAMECHANGE,
                None,
                Some(win_event_proc),
                0,
                0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
            );

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, HWND::default(), 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    });
}

pub fn get_active_app() -> ActiveAppInfo {
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
        let fg = unsafe { GetForegroundWindow() };
        if !fg.0.is_null() {
            if let Some(info) = inspect_hwnd(fg.0 as isize) {
                LAST_EXTERNAL_HWND.store(fg.0 as isize, Ordering::SeqCst);
                if let Ok(mut guard) = state_lock().lock() {
                    *guard = info.clone();
                }
                return info;
            }
        }
    }
    state_lock()
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| ActiveAppInfo {
            app_name: "Finder".to_string(),
            window_title: "Desktop".to_string(),
            pid: 0,
            process_name: "explorer.exe".to_string(),
            hwnd: 0,
        })
}

#[cfg(windows)]
fn send_key_combo(modifier_vk: u16, key_vk: u16) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY,
    };

    let make_input = |vk: u16, flags: u32| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(vk),
                wScan: 0,
                dwFlags: windows::Win32::UI::Input::KeyboardAndMouse::KEYBD_EVENT_FLAGS(flags),
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };

    let inputs = [
        make_input(modifier_vk, 0),
        make_input(key_vk, 0),
        make_input(key_vk, KEYEVENTF_KEYUP.0),
        make_input(modifier_vk, KEYEVENTF_KEYUP.0),
    ];

    unsafe {
        let _ = SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

pub fn send_app_menu_shortcut(action: &str) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::Input::KeyboardAndMouse::{
            VK_CONTROL, VK_F4, VK_LEFT, VK_LWIN, VK_MENU, VK_RIGHT,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            IsIconic, IsWindow, IsZoomed, SetForegroundWindow, ShowWindow, SW_MAXIMIZE,
            SW_MINIMIZE, SW_RESTORE,
        };

        let raw = LAST_EXTERNAL_HWND.load(Ordering::SeqCst);
        if raw != 0 {
            let hwnd = HWND(raw as *mut _);
            unsafe {
                if IsWindow(hwnd).as_bool() {
                    if IsIconic(hwnd).as_bool() {
                        let _ = ShowWindow(hwnd, SW_RESTORE);
                    }
                    let _ = SetForegroundWindow(hwnd);

                    match action {
                        "minimize" => {
                            let _ = ShowWindow(hwnd, SW_MINIMIZE);
                            return Ok(());
                        }
                        "maximize" => {
                            let cmd = if IsZoomed(hwnd).as_bool() {
                                SW_RESTORE
                            } else {
                                SW_MAXIMIZE
                            };
                            let _ = ShowWindow(hwnd, cmd);
                            return Ok(());
                        }
                        _ => {}
                    }
                }
            }
        }

        std::thread::sleep(std::time::Duration::from_millis(30));

        match action {
            "new" => send_key_combo(VK_CONTROL.0, 0x4E),       // Ctrl+N
            "close" => send_key_combo(VK_CONTROL.0, 0x57),     // Ctrl+W
            "undo" => send_key_combo(VK_CONTROL.0, 0x5A),      // Ctrl+Z
            "copy" => send_key_combo(VK_CONTROL.0, 0x43),      // Ctrl+C
            "paste" => send_key_combo(VK_CONTROL.0, 0x56),     // Ctrl+V
            "find" => send_key_combo(VK_CONTROL.0, 0x46),      // Ctrl+F
            "select_all" => send_key_combo(VK_CONTROL.0, 0x41),// Ctrl+A
            "quit" => send_key_combo(VK_MENU.0, VK_F4.0),      // Alt+F4
            "tile_left" => send_key_combo(VK_LWIN.0, VK_LEFT.0),
            "tile_right" => send_key_combo(VK_LWIN.0, VK_RIGHT.0),
            _ => {}
        }
    }
    Ok(())
}
