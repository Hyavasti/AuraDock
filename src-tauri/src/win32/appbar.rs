#[cfg(windows)]
use windows::Win32::{
    Foundation::{HWND, RECT},
    UI::{
        Shell::{
            SHAppBarMessage, ABE_BOTTOM, ABE_LEFT, ABE_RIGHT, ABE_TOP, ABM_NEW, ABM_QUERYPOS,
            ABM_REMOVE, ABM_SETPOS, APPBARDATA,
        },
        WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN},
    },
};

pub fn register_or_update_appbar(
    raw_hwnd: isize,
    thickness_px: i32,
    position: &str,
    reserve: bool,
) {
    #[cfg(windows)]
    unsafe {
        let hwnd = HWND(raw_hwnd as *mut _);
        let mut abd = APPBARDATA {
            cbSize: std::mem::size_of::<APPBARDATA>() as u32,
            hWnd: hwnd,
            ..Default::default()
        };

        if !reserve {
            SHAppBarMessage(ABM_REMOVE, &mut abd);
            return;
        }

        let screen_w = GetSystemMetrics(SM_CXSCREEN);
        let screen_h = GetSystemMetrics(SM_CYSCREEN);

        abd.uEdge = match position {
            "top" => ABE_TOP,
            "left" => ABE_LEFT,
            "right" => ABE_RIGHT,
            _ => ABE_BOTTOM,
        };

        abd.rc = match position {
            "top" => RECT {
                left: 0,
                top: 0,
                right: screen_w,
                bottom: thickness_px,
            },
            "left" => RECT {
                left: 0,
                top: 0,
                right: thickness_px,
                bottom: screen_h,
            },
            "right" => RECT {
                left: screen_w - thickness_px,
                top: 0,
                right: screen_w,
                bottom: screen_h,
            },
            _ => RECT {
                left: 0,
                top: screen_h - thickness_px,
                right: screen_w,
                bottom: screen_h,
            },
        };

        SHAppBarMessage(ABM_NEW, &mut abd);
        SHAppBarMessage(ABM_QUERYPOS, &mut abd);

        match position {
            "top" => abd.rc.bottom = abd.rc.top + thickness_px,
            "left" => abd.rc.right = abd.rc.left + thickness_px,
            "right" => abd.rc.left = abd.rc.right - thickness_px,
            _ => abd.rc.top = abd.rc.bottom - thickness_px,
        }

        SHAppBarMessage(ABM_SETPOS, &mut abd);
    }
}

pub fn unregister_appbar(raw_hwnd: isize) {
    #[cfg(windows)]
    unsafe {
        let mut abd = APPBARDATA {
            cbSize: std::mem::size_of::<APPBARDATA>() as u32,
            hWnd: HWND(raw_hwnd as *mut _),
            ..Default::default()
        };
        SHAppBarMessage(ABM_REMOVE, &mut abd);
    }
}