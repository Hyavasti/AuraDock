use std::collections::HashSet;
use std::path::Path;
use windows::core::{PWSTR, PCWSTR};
use windows::Win32::Foundation::{BOOL, CloseHandle, HWND, LPARAM};
use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{
    AttachThreadInput, GetCurrentProcessId, GetCurrentThreadId, OpenProcess,
    QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetForegroundWindow, GetWindowLongW, GetWindowTextLengthW,
    GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow, ShowWindow,
    GWL_EXSTYLE, SW_RESTORE, SW_SHOWNORMAL, WS_EX_TOOLWINDOW,
};

fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn expected_exe_names(target: &str) -> Vec<String> {
    let clean = target.trim().trim_matches('"').to_ascii_lowercase();
    let mut names = Vec::new();

    if clean.contains("spotify") {
        names.push("spotify.exe".to_string());
    } else if clean.contains("steam") {
        names.push("steam.exe".to_string());
    } else if clean.contains("xbox") {
        names.push("xboxapp.exe".to_string());
    } else if clean == "code" || clean.ends_with("\\code.exe") || clean.ends_with("/code.exe") {
        names.push("code.exe".to_string());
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
    self_pid: u32,
    found: Option<HWND>,
}

unsafe extern "system" fn enum_app_window(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let state = &mut *(lparam.0 as *mut EnumSearch);

    if !IsWindowVisible(hwnd).as_bool() {
        return BOOL(1);
    }
    let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
        return BOOL(1);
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
        if state.targets.iter().any(|t| t == &exe_name) {
            state.found = Some(hwnd);
            return BOOL(0);
        }
    }

    BOOL(1)
}

fn focus_existing_app_window(target: &str) -> bool {
    let targets = expected_exe_names(target);
    if targets.is_empty() {
        return false;
    }

    unsafe {
        let mut search = EnumSearch {
            targets,
            self_pid: GetCurrentProcessId(),
            found: None,
        };
        let _ = EnumWindows(Some(enum_app_window), LPARAM(&mut search as *mut _ as isize));

        if let Some(hwnd) = search.found {
            if IsIconic(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_RESTORE);
            }

            let fg = GetForegroundWindow();
            let fg_tid = if !fg.0.is_null() {
                GetWindowThreadProcessId(fg, None)
            } else {
                0
            };
            let cur_tid = GetCurrentThreadId();
            let attached = fg_tid != 0 && fg_tid != cur_tid
                && AttachThreadInput(cur_tid, fg_tid, true).as_bool();

            let _ = SetForegroundWindow(hwnd);

            if attached {
                let _ = AttachThreadInput(cur_tid, fg_tid, false);
            }
            return true;
        }
    }
    false
}

pub fn launch_target(target: &str, args: &[String]) -> Result<(), String> {
    let trimmed = target.trim().trim_matches('"');
    if trimmed.is_empty() {
        return Err("Empty launch target".into());
    }

    // If the app already has an open/minimized window, restore & focus it instead of starting a new session
    if args.is_empty() && focus_existing_app_window(trimmed) {
        return Ok(());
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
