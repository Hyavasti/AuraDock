use std::collections::HashSet;
use std::path::Path;
use std::sync::atomic::{AtomicIsize, Ordering};
use windows::core::{Interface, PCWSTR, PWSTR};
use windows::Win32::Foundation::{BOOL, CloseHandle, HWND, LPARAM};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, IPersistFile, CLSCTX_INPROC_SERVER,
    COINIT_APARTMENTTHREADED, STGM_READ,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{
    AttachThreadInput, GetCurrentProcessId, GetCurrentThreadId, OpenProcess,
    QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Shell::{IShellLinkW, ShellExecuteW, ShellLink};
use windows::Win32::UI::WindowsAndMessaging::{
    BringWindowToTop, EnumWindows, GetForegroundWindow, GetWindow, GetWindowLongW,
    GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
    SetForegroundWindow, ShowWindow, SwitchToThisWindow, GW_OWNER, GWL_EXSTYLE, SW_MINIMIZE,
    SW_RESTORE, SW_SHOW, SW_SHOWNORMAL, WS_EX_TOOLWINDOW,
};

static LAST_NON_DOCK_FG_HWND: AtomicIsize = AtomicIsize::new(0);

pub fn track_foreground_app_window() {
    unsafe {
        let fg = GetForegroundWindow();
        if fg.0.is_null() {
            return;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(fg, Some(&mut pid));
        if pid != 0 && pid != GetCurrentProcessId() {
            LAST_NON_DOCK_FG_HWND.store(fg.0 as isize, Ordering::SeqCst);
        }
    }
}

fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn resolve_lnk_exe_name(lnk_path: &str) -> Option<String> {
    let wide = to_wide(lnk_path);
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        let persist: IPersistFile = link.cast().ok()?;
        persist.Load(PCWSTR(wide.as_ptr()), STGM_READ).ok()?;
        let mut out_buf = [0u16; 520];
        let mut fd = Default::default();
        if link.GetPath(&mut out_buf, &mut fd, 0).is_ok() {
            let len = out_buf.iter().position(|&c| c == 0).unwrap_or(out_buf.len());
            let resolved = String::from_utf16_lossy(&out_buf[..len]);
            let lower = resolved.trim().to_ascii_lowercase();
            if let Some(file) = Path::new(&lower).file_name().and_then(|f| f.to_str()) {
                if file.ends_with(".exe") {
                    return Some(file.to_string());
                }
            }
        }
    }
    None
}

fn expected_title_tokens(target: &str) -> Vec<String> {
    let clean = target.trim().trim_matches('"').to_ascii_lowercase();
    let mut tokens = Vec::new();
    if clean == "ms-settings:" {
        tokens.push("settings".to_string());
    } else if clean.starts_with("shell:appsfolder\\") {
        let app_id = clean.trim_start_matches("shell:appsfolder\\");
        let pkg = app_id.split('_').next().unwrap_or(app_id);
        let short = pkg
            .trim_start_matches("microsoft.")
            .trim_start_matches("windows");
        for part in short.split(['.', '-', ' ']) {
            if part.len() >= 4 {
                tokens.push(part.to_string());
            }
        }
    }
    tokens
}

fn expected_exe_names(target: &str) -> Vec<String> {
    let raw_trimmed = target.trim().trim_matches('"');
    let clean = raw_trimmed.to_ascii_lowercase();
    let mut names = Vec::new();

    if clean.ends_with(".lnk") && Path::new(raw_trimmed).exists() {
        if let Some(real_exe) = resolve_lnk_exe_name(raw_trimmed) {
            names.push(real_exe);
        }
    }

    if clean.contains("spotify") {
        names.push("spotify.exe".to_string());
    } else if clean.contains("steam") {
        names.push("steam.exe".to_string());
    } else if clean.contains("xbox") {
        names.push("xboxapp.exe".to_string());
    } else if clean.contains("visual studio code") || clean == "code" || clean.ends_with("\\code.exe") || clean.ends_with("/code.exe") {
        names.push("code.exe".to_string());
    } else if clean.contains("edge") || clean.contains("msedge") {
        names.push("msedge.exe".to_string());
    } else if clean.contains("chrome") {
        names.push("chrome.exe".to_string());
    } else if clean.contains("discord") {
        names.push("discord.exe".to_string());
    } else if clean.contains("word") {
        names.push("winword.exe".to_string());
    } else if clean.contains("excel") {
        names.push("excel.exe".to_string());
    } else if clean.contains("powerpoint") {
        names.push("powerpnt.exe".to_string());
    } else if clean == "ms-settings:" {
        names.push("systemsettings.exe".to_string());
        names.push("applicationframehost.exe".to_string());
    } else if clean.starts_with("shell:appsfolder\\") {
        let app_id = clean.trim_start_matches("shell:appsfolder\\");
        if let Some(exe) = app_id.split('\\').next_back() {
            if exe.ends_with(".exe") {
                names.push(exe.to_string());
            }
        }
        names.push("applicationframehost.exe".to_string());
    } else if let Some(file) = Path::new(&clean).file_name().and_then(|f| f.to_str()) {
        if file.ends_with(".exe") {
            names.push(file.to_string());
        } else if file.ends_with(".lnk") {
            let stem = file.trim_end_matches(".lnk").replace(' ', "");
            if !stem.is_empty() {
                names.push(format!("{}.exe", stem));
            }
        } else if !clean.contains(':') {
            names.push(format!("{}.exe", file));
        }
    }

    names
}

fn get_process_exe_name(pid: u32) -> Option<String> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 512];
        let mut size = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut size,
        )
        .is_ok();
        let _ = CloseHandle(handle);
        if !ok || size == 0 {
            return None;
        }
        let full = String::from_utf16_lossy(&buf[..size as usize]);
        Path::new(&full)
            .file_name()
            .and_then(|f| f.to_str())
            .map(|s| s.to_ascii_lowercase())
    }
}

struct EnumSearch {
    targets: Vec<String>,
    title_tokens: Vec<String>,
    self_pid: u32,
    found: Option<HWND>,
}

fn get_window_title_lower(hwnd: HWND) -> String {
    unsafe {
        let mut buf = [0u16; 256];
        let len = GetWindowTextW(hwnd, &mut buf);
        if len <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..len as usize]).to_ascii_lowercase()
    }
}

unsafe extern "system" fn enum_app_window(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let state = &mut *(lparam.0 as *mut EnumSearch);

    if !IsWindowVisible(hwnd).as_bool() && !IsIconic(hwnd).as_bool() {
        return BOOL(1);
    }
    let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
        return BOOL(1);
    }
    if let Ok(owner) = GetWindow(hwnd, GW_OWNER) {
        if !owner.0.is_null() {
            return BOOL(1);
        }
    }
    if GetWindowTextLengthW(hwnd) == 0 {
        return BOOL(1);
    }

    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == 0 || pid == state.self_pid {
        return BOOL(1);
    }

    if let Some(exe_name) = get_process_exe_name(pid) {
        if exe_name == "applicationframehost.exe" && !state.title_tokens.is_empty() {
            let title = get_window_title_lower(hwnd);
            if state.title_tokens.iter().any(|tok| title.contains(tok)) {
                state.found = Some(hwnd);
                return BOOL(0);
            }
        } else if state.targets.iter().any(|t| t == &exe_name) {
            state.found = Some(hwnd);
            return BOOL(0);
        } else if !state.title_tokens.is_empty() {
            let stem = exe_name.trim_end_matches(".exe");
            if state.title_tokens.iter().any(|tok| stem.contains(tok)) {
                state.found = Some(hwnd);
                return BOOL(0);
            }
        }
    }

    BOOL(1)
}

fn hwnd_matches_app(hwnd: HWND, targets: &[String], title_tokens: &[String]) -> bool {
    unsafe {
        if !IsWindowVisible(hwnd).as_bool() && !IsIconic(hwnd).as_bool() {
            return false;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 || pid == GetCurrentProcessId() {
            return false;
        }
        if let Some(exe_name) = get_process_exe_name(pid) {
            if exe_name == "applicationframehost.exe" && !title_tokens.is_empty() {
                let title = get_window_title_lower(hwnd);
                return title_tokens.iter().any(|tok| title.contains(tok));
            }
            if targets.iter().any(|t| t == &exe_name) {
                return true;
            }
            if !title_tokens.is_empty() {
                let stem = exe_name.trim_end_matches(".exe");
                return title_tokens.iter().any(|tok| stem.contains(tok));
            }
        }
    }
    false
}

fn focus_existing_app_window(target: &str) -> Option<&'static str> {
    let targets = expected_exe_names(target);
    let title_tokens = expected_title_tokens(target);
    if targets.is_empty() && title_tokens.is_empty() {
        return None;
    }

    unsafe {
        // Check the last active foreground window first so multi-window apps (e.g. Android Studio, Edge) minimize reliably
        let last_fg_raw = LAST_NON_DOCK_FG_HWND.load(Ordering::SeqCst);
        if last_fg_raw != 0 {
            let fg_hwnd = HWND(last_fg_raw as *mut _);
            if !IsIconic(fg_hwnd).as_bool() && hwnd_matches_app(fg_hwnd, &targets, &title_tokens) {
                let _ = ShowWindow(fg_hwnd, SW_MINIMIZE);
                LAST_NON_DOCK_FG_HWND.store(0, Ordering::SeqCst);
                return Some("minimized");
            }
        }

        let mut search = EnumSearch {
            targets,
            title_tokens,
            self_pid: GetCurrentProcessId(),
            found: None,
        };
        let _ = EnumWindows(Some(enum_app_window), LPARAM(&mut search as *mut _ as isize));

        if let Some(hwnd) = search.found {
            if !IsIconic(hwnd).as_bool() && (hwnd.0 as isize) == last_fg_raw {
                let _ = ShowWindow(hwnd, SW_MINIMIZE);
                LAST_NON_DOCK_FG_HWND.store(0, Ordering::SeqCst);
                return Some("minimized");
            }

            let fg = GetForegroundWindow();
            let fg_tid = if !fg.0.is_null() {
                GetWindowThreadProcessId(fg, None)
            } else {
                0
            };
            let target_tid = GetWindowThreadProcessId(hwnd, None);
            let cur_tid = GetCurrentThreadId();
            let attached_fg = fg_tid != 0
                && fg_tid != cur_tid
                && AttachThreadInput(cur_tid, fg_tid, true).as_bool();
            let attached_tgt = target_tid != 0
                && target_tid != cur_tid
                && target_tid != fg_tid
                && AttachThreadInput(cur_tid, target_tid, true).as_bool();

            if IsIconic(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_RESTORE);
            } else {
                let _ = ShowWindow(hwnd, SW_SHOW);
            }
            SwitchToThisWindow(hwnd, true);
            let _ = BringWindowToTop(hwnd);
            let _ = SetForegroundWindow(hwnd);

            if attached_tgt {
                let _ = AttachThreadInput(cur_tid, target_tid, false);
            }
            if attached_fg {
                let _ = AttachThreadInput(cur_tid, fg_tid, false);
            }
            return Some("restored");
        }
    }
    None
}

pub fn launch_target(target: &str, args: &[String]) -> Result<String, String> {
    let trimmed = target.trim().trim_matches('"');
    if trimmed.is_empty() {
        return Err("Empty launch target".into());
    }

    // If the app already has an open/minimized window, restore or minimize it instead of starting a new session
    if args.is_empty() {
        if let Some(action) = focus_existing_app_window(trimmed) {
            return Ok(action.to_string());
        }
    }

    if trimmed.starts_with("shell:") {
        std::process::Command::new("explorer.exe")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("Failed to launch {}: {}", trimmed, e))?;
        return Ok("launched".to_string());
    }

    let op = to_wide("open");
    let file = to_wide(trimmed);

    let args_joined = args.join(" ");
    let params_wide = if args_joined.is_empty() {
        None
    } else {
        Some(to_wide(&args_joined))
    };

    let dir_wide = if Path::new(trimmed).exists() {
        Path::new(trimmed)
            .parent()
            .and_then(|p| p.to_str())
            .map(to_wide)
    } else {
        None
    };

    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let res = ShellExecuteW(
            None,
            PCWSTR(op.as_ptr()),
            PCWSTR(file.as_ptr()),
            params_wide
                .as_ref()
                .map(|v| PCWSTR(v.as_ptr()))
                .unwrap_or(PCWSTR::null()),
            dir_wide
                .as_ref()
                .map(|v| PCWSTR(v.as_ptr()))
                .unwrap_or(PCWSTR::null()),
            SW_SHOWNORMAL,
        );
        if (res.0 as isize) <= 32 {
            return Err(format!("Failed to launch {} (code {})", trimmed, res.0 as isize));
        }
    }
    Ok("launched".to_string())
}

pub fn open_file_location(target: &str) -> Result<(), String> {
    let trimmed = target.trim().trim_matches('"');
    if trimmed.is_empty() {
        return Err("Empty path".into());
    }
    if trimmed.starts_with("shell:") {
        std::process::Command::new("explorer.exe")
            .arg("shell:AppsFolder")
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    if Path::new(trimmed).exists() {
        std::process::Command::new("explorer.exe")
            .arg(format!("/select,{}", trimmed))
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    Err("File location not found on disk".into())
}

pub fn open_uninstall_settings() -> Result<(), String> {
    std::process::Command::new("explorer.exe")
        .arg("ms-settings:appsfeatures")
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn list_running_process_names() -> Vec<String> {
    let mut set = HashSet::new();
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return Vec::new();
        };
        if snapshot.is_invalid() {
            return Vec::new();
        }

        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };

        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                let end = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let exe = String::from_utf16_lossy(&entry.szExeFile[..end])
                    .trim()
                    .to_ascii_lowercase();
                if !exe.is_empty() {
                    set.insert(exe);
                }
                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snapshot);
    }
    set.into_iter().collect()
}
