use crate::win32::taskbar::set_windows_taskbar_visible;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

static LAST_HEARTBEAT_MS: AtomicU64 = AtomicU64::new(0);
static GUARD_ARMED: AtomicBool = AtomicBool::new(false);
static DOCK_HWND: AtomicIsize = AtomicIsize::new(0);

const HEARTBEAT_TIMEOUT_MS: u64 = 15_000;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub fn set_dock_hwnd(hwnd: isize) {
    DOCK_HWND.store(hwnd, Ordering::SeqCst);
}

pub fn record_heartbeat() {
    LAST_HEARTBEAT_MS.store(now_ms(), Ordering::SeqCst);
    GUARD_ARMED.store(true, Ordering::SeqCst);
}

#[cfg(windows)]
fn is_dock_window_responsive() -> bool {
    let raw = DOCK_HWND.load(Ordering::SeqCst);
    if raw == 0 {
        return true;
    }

    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        IsWindow, SendMessageTimeoutW, SMTO_ABORTIFHUNG, SMTO_BLOCK, WM_NULL,
    };

    let hwnd = HWND(raw as *mut _);
    unsafe {
        if !IsWindow(hwnd).as_bool() {
            return true;
        }
        let mut result: usize = 0;
        let ok = SendMessageTimeoutW(
            hwnd,
            WM_NULL,
            WPARAM(0),
            LPARAM(0),
            SMTO_ABORTIFHUNG | SMTO_BLOCK,
            2000,
            Some(&mut result),
        );
        ok.0 != 0
    }
}

pub fn spawn_hang_guard() {
    std::thread::spawn(|| {
        loop {
            std::thread::sleep(Duration::from_millis(2000));
            if !GUARD_ARMED.load(Ordering::SeqCst) {
                continue;
            }

            let last = LAST_HEARTBEAT_MS.load(Ordering::SeqCst);
            let elapsed = now_ms().saturating_sub(last);

            if elapsed >= HEARTBEAT_TIMEOUT_MS {
                #[cfg(windows)]
                {
                    // WebView2 throttles JS timers during HMR, occlusion, or heavy GPU work.
                    // Only treat the app as hung if the Win32 message loop also fails to respond.
                    if is_dock_window_responsive() {
                        LAST_HEARTBEAT_MS.store(now_ms(), Ordering::SeqCst);
                        continue;
                    }

                    use windows::core::PCWSTR;
                    use windows::Win32::UI::WindowsAndMessaging::{
                        MessageBoxW, IDYES, MB_ICONWARNING, MB_SETFOREGROUND, MB_SYSTEMMODAL,
                        MB_YESNO,
                    };

                    let title: Vec<u16> = "AuraDock Not Responding\0".encode_utf16().collect();
                    let body: Vec<u16> =
                        "AuraDock is not responding.\n\nDo you want to quit AuraDock and restore the Windows taskbar?\0"
                            .encode_utf16()
                            .collect();

                    let choice = unsafe {
                        MessageBoxW(
                            None,
                            PCWSTR(body.as_ptr()),
                            PCWSTR(title.as_ptr()),
                            MB_YESNO | MB_ICONWARNING | MB_SYSTEMMODAL | MB_SETFOREGROUND,
                        )
                    };

                    if choice == IDYES {
                        set_windows_taskbar_visible(true);
                        std::process::exit(0);
                    } else {
                        // User chose to keep waiting -> reset timer
                        LAST_HEARTBEAT_MS.store(now_ms(), Ordering::SeqCst);
                    }
                }
            }
        }
    });
}
