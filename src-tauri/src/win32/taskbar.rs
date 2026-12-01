use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

static KEEP_TASKBAR_HIDDEN: AtomicBool = AtomicBool::new(false);

#[cfg(windows)]
use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::{BOOL, HWND, LPARAM},
        UI::{
            Shell::{SHAppBarMessage, ABM_GETSTATE, ABM_SETSTATE, ABS_AUTOHIDE, APPBARDATA},
            WindowsAndMessaging::{
                EnumWindows, FindWindowW, GetClassNameW, IsWindowVisible, ShowWindow, SW_HIDE,
                SW_SHOW,
            },
        },
    },
};

#[cfg(windows)]
static ORIGINAL_TASKBAR_STATE: OnceLock<Mutex<Option<usize>>> = OnceLock::new();

#[cfg(windows)]
fn original_taskbar_state() -> &'static Mutex<Option<usize>> {
    ORIGINAL_TASKBAR_STATE.get_or_init(|| Mutex::new(None))
}

#[cfg(windows)]
fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
unsafe extern "system" fn enum_secondary_taskbars(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let show = lparam.0 != 0;
    let mut class_buf = [0u16; 256];
    let len = GetClassNameW(hwnd, &mut class_buf);
    if len > 0 {
        let class_name = String::from_utf16_lossy(&class_buf[..len as usize]);
        if class_name == "Shell_SecondaryTrayWnd" {
            let _ = ShowWindow(hwnd, if show { SW_SHOW } else { SW_HIDE });
        }
    }
    BOOL(1)
}

pub fn set_windows_taskbar_visible(visible: bool) {
    KEEP_TASKBAR_HIDDEN.store(!visible, Ordering::SeqCst);

    #[cfg(windows)]
    unsafe {
        let primary_class = to_wide("Shell_TrayWnd");
        if let Ok(hwnd) = FindWindowW(PCWSTR(primary_class.as_ptr()), PCWSTR::null()) {
            if !hwnd.0.is_null() {
                let mut abd = APPBARDATA {
                    cbSize: std::mem::size_of::<APPBARDATA>() as u32,
                    hWnd: hwnd,
                    ..Default::default()
                };

                if !visible {
                    // Save original taskbar auto-hide state once, then switch Windows taskbar
                    // to ABS_AUTOHIDE so rcWork expands to full monitor without WM_SETTINGCHANGE storms.
                    if let Ok(mut guard) = original_taskbar_state().lock() {
                        if guard.is_none() {
                            let prev_state = SHAppBarMessage(ABM_GETSTATE, &mut abd);
                            *guard = Some(prev_state);
                        }
                    }
                    abd.lParam = LPARAM(ABS_AUTOHIDE as isize);
                    SHAppBarMessage(ABM_SETSTATE, &mut abd);
                    let _ = ShowWindow(hwnd, SW_HIDE);
                } else {
                    if let Ok(mut guard) = original_taskbar_state().lock() {
                        if let Some(prev_state) = guard.take() {
                            abd.lParam = LPARAM(prev_state as isize);
                            SHAppBarMessage(ABM_SETSTATE, &mut abd);
                        }
                    }
                    let _ = ShowWindow(hwnd, SW_SHOW);
                }
            }
        }
        let _ = EnumWindows(
            Some(enum_secondary_taskbars),
            LPARAM(if visible { 1 } else { 0 }),
        );
    }
}

pub fn start_taskbar_guard() {
    std::thread::spawn(|| loop {
        std::thread::sleep(Duration::from_millis(250));
        if KEEP_TASKBAR_HIDDEN.load(Ordering::SeqCst) {
            #[cfg(windows)]
            unsafe {
                let primary_class = to_wide("Shell_TrayWnd");
                if let Ok(hwnd) = FindWindowW(PCWSTR(primary_class.as_ptr()), PCWSTR::null()) {
                    if !hwnd.0.is_null() && IsWindowVisible(hwnd).as_bool() {
                        let _ = ShowWindow(hwnd, SW_HIDE);
                    }
                }
            }
        }
    });
}
