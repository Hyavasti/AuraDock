use serde::Serialize;
use std::sync::OnceLock;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MinimizeFxPayload {
    pub hwnd: isize,
    pub title: String,
    pub rect: [i32; 4], // [x, y, width, height]
}

static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();

#[cfg(windows)]
unsafe extern "system" fn minimize_event_proc(
    _hook: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
    _event: u32,
    hwnd: windows::Win32::Foundation::HWND,
    id_object: i32,
    _id_child: i32,
    _id_event_thread: u32,
    _dwms_event_time: u32,
) {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowRect, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
    };

    if id_object != 0 || hwnd.0.is_null() {
        return;
    }

    let mut pid: u32 = 0;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == 0 || pid == std::process::id() {
        return;
    }

    let mut rect = RECT::default();
    if GetWindowRect(hwnd, &mut rect).is_err() {
        return;
    }
    let w = rect.right - rect.left;
    let h = rect.bottom - rect.top;
    if w < 80 || h < 50 {
        return;
    }

    let len = GetWindowTextLengthW(hwnd);
    let title = if len > 0 {
        let mut buf = vec![0u16; (len + 1) as usize];
        let n = GetWindowTextW(hwnd, &mut buf);
        String::from_utf16_lossy(&buf[..n.max(0) as usize])
    } else {
        String::new()
    };

    if let Some(app) = APP_HANDLE.get() {
        let _ = app.emit(
            "window-minimize-fx",
            MinimizeFxPayload {
                hwnd: hwnd.0 as isize,
                title,
                rect: [rect.left, rect.top, w, h],
            },
        );
    }
}

pub fn spawn_minimize_fx_hook(app: AppHandle) {
    let _ = APP_HANDLE.set(app);
    #[cfg(windows)]
    std::thread::spawn(|| {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::Accessibility::SetWinEventHook;
        use windows::Win32::UI::WindowsAndMessaging::{
            DispatchMessageW, GetMessageW, TranslateMessage, EVENT_SYSTEM_MINIMIZESTART, MSG,
            WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
        };

        unsafe {
            let _hook = SetWinEventHook(
                EVENT_SYSTEM_MINIMIZESTART,
                EVENT_SYSTEM_MINIMIZESTART,
                None,
                Some(minimize_event_proc),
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
