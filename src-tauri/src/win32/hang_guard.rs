use crate::win32::taskbar::set_windows_taskbar_visible;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

static LAST_HEARTBEAT_MS: AtomicU64 = AtomicU64::new(0);
static GUARD_ARMED: AtomicBool = AtomicBool::new(false);

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub fn record_heartbeat() {
    LAST_HEARTBEAT_MS.store(now_ms(), Ordering::SeqCst);
    GUARD_ARMED.store(true, Ordering::SeqCst);
}

pub fn spawn_hang_guard() {
    std::thread::spawn(|| {
        loop {
            std::thread::sleep(Duration::from_millis(1000));
            if !GUARD_ARMED.load(Ordering::SeqCst) {
                continue;
            }

            let last = LAST_HEARTBEAT_MS.load(Ordering::SeqCst);
            let elapsed = now_ms().saturating_sub(last);

            if elapsed >= 5000 {
                #[cfg(windows)]
                {
                    use windows::core::PCWSTR;
                    use windows::Win32::UI::WindowsAndMessaging::{
                        MessageBoxW, IDYES, MB_ICONWARNING, MB_SETFOREGROUND, MB_SYSTEMMODAL,
                        MB_YESNO,
                    };

                    let title: Vec<u16> = "AuraDock Not Responding\0".encode_utf16().collect();
                    let body: Vec<u16> =
                        "AuraDock has not responded for more than 5 seconds.\n\nDo you want to quit AuraDock and restore the Windows taskbar?\0"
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
