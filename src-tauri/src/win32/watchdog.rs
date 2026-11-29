use crate::win32::taskbar::set_windows_taskbar_visible;
use std::process::{Command, Stdio};

pub fn spawn_taskbar_watchdog() {
    if let Ok(exe_path) = std::env::current_exe() {
        let pid = std::process::id();
        let _ = Command::new(exe_path)
            .arg("--watchdog")
            .arg(pid.to_string())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
    }
}

pub fn run_watchdog_loop(parent_pid: u32) {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::{
            Foundation::CloseHandle,
            System::Threading::{OpenProcess, WaitForSingleObject, INFINITE, PROCESS_SYNCHRONIZE},
        };

        if let Ok(handle) = OpenProcess(PROCESS_SYNCHRONIZE, false, parent_pid) {
            if !handle.is_invalid() {
                WaitForSingleObject(handle, INFINITE);
                let _ = CloseHandle(handle);
            }
        }
    }

    // Main dock process exited or crashed -> guarantee Windows taskbar restoration
    set_windows_taskbar_visible(true);
}