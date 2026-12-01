use crate::db::store::{AppUsageRow, Database};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Arc;
use windows::core::PWSTR;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenTimePayload {
    pub total_seconds: u64,
    pub apps: Vec<AppUsageRow>,
}

pub fn today_key() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

pub fn sample_foreground_app() -> Option<(String, String)> {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.0.is_null() {
            return None;
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return None;
        }
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 512];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_ok();
        let _ = CloseHandle(handle);
        if !ok || len == 0 {
            return None;
        }
        let full_path = String::from_utf16_lossy(&buf[..len as usize]);
        let exe_name = Path::new(&full_path)
            .file_name()?
            .to_string_lossy()
            .to_lowercase();

        if exe_name == "lockapp.exe" || exe_name == "shellexperiencehost.exe" {
            return None;
        }

        let display_name = prettify_exe_name(&exe_name);
        Some((exe_name, display_name))
    }
}

fn prettify_exe_name(exe: &str) -> String {
    let stem = exe.strip_suffix(".exe").unwrap_or(exe);
    match stem {
        "code" => "VS Code".into(),
        "chrome" => "Google Chrome".into(),
        "msedge" => "Microsoft Edge".into(),
        "firefox" => "Firefox".into(),
        "explorer" => "File Explorer".into(),
        "windowsterminal" => "Windows Terminal".into(),
        "auradock" | "aura-dock" => "AuraDock".into(),
        other => {
            let mut chars = other.chars();
            match chars.next() {
                None => String::new(),
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
            }
        }
    }
}

pub fn spawn_screentime_tracker(db: Arc<Database>) {
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(5));
        loop {
            interval.tick().await;
            if let Some((exe, display)) = sample_foreground_app() {
                let _ = db.increment_screen_time(&today_key(), &exe, &display, 5);
            }
        }
    });
}

pub fn get_today_screentime(db: &Database) -> ScreenTimePayload {
    let (total_seconds, apps) = db
        .get_daily_screen_time(&today_key())
        .unwrap_or((0, Vec::new()));
    ScreenTimePayload {
        total_seconds,
        apps,
    }
}