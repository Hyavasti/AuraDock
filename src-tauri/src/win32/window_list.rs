use crate::win32::icons::extract_file_icon_data_url;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenWindowItem {
    pub hwnd: isize,
    pub title: String,
    pub process_name: String,
    pub minimized: bool,
    pub thumbnail_data_url: Option<String>,
    pub icon_data_url: Option<String>,
}

static THUMB_CACHE: OnceLock<Mutex<HashMap<isize, String>>> = OnceLock::new();
static ICON_CACHE: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();

fn thumb_cache() -> &'static Mutex<HashMap<isize, String>> {
    THUMB_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn icon_cache() -> &'static Mutex<HashMap<String, String>> {
    ICON_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

#[cfg(windows)]
extern "system" {
    fn PrintWindow(hwnd: *mut core::ffi::c_void, hdc_blt: *mut core::ffi::c_void, n_flags: u32)
        -> i32;
}

#[cfg(windows)]
fn capture_window_thumbnail(hwnd_raw: isize) -> Option<String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use windows::Win32::Foundation::{HWND, RECT};
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
        ReleaseDC, SelectObject, SetStretchBltMode, StretchBlt, BITMAPINFO, BITMAPINFOHEADER,
        BI_RGB, DIB_RGB_COLORS, HALFTONE, SRCCOPY,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetWindowRect, IsIconic};

    const PW_RENDERFULLCONTENT: u32 = 2;

    let hwnd = HWND(hwnd_raw as *mut _);
    unsafe {
        if IsIconic(hwnd).as_bool() {
            return None;
        }
        let mut rect = RECT::default();
        if GetWindowRect(hwnd, &mut rect).is_err() {
            return None;
        }
        let src_w = (rect.right - rect.left).max(1);
        let src_h = (rect.bottom - rect.top).max(1);
        if src_w < 80 || src_h < 60 {
            return None;
        }

        let hdc_screen = GetDC(HWND::default());
        if hdc_screen.0.is_null() {
            return None;
        }

        let hdc_full = CreateCompatibleDC(hdc_screen);
        let hbm_full = CreateCompatibleBitmap(hdc_screen, src_w, src_h);
        if hdc_full.0.is_null() || hbm_full.0.is_null() {
            if !hbm_full.0.is_null() {
                let _ = DeleteObject(hbm_full);
            }
            if !hdc_full.0.is_null() {
                let _ = DeleteDC(hdc_full);
            }
            let _ = ReleaseDC(HWND::default(), hdc_screen);
            return None;
        }

        let old_full = SelectObject(hdc_full, hbm_full);
        let printed = PrintWindow(hwnd.0, hdc_full.0, PW_RENDERFULLCONTENT) != 0;

        let dst_w: i32 = 160;
        let dst_h: i32 = ((src_h as f64 / src_w as f64) * dst_w as f64)
            .round()
            .clamp(72.0, 120.0) as i32;

        let hdc_thumb = CreateCompatibleDC(hdc_screen);
        let hbm_thumb = CreateCompatibleBitmap(hdc_screen, dst_w, dst_h);

        let mut rgba = vec![0u8; (dst_w * dst_h * 4) as usize];
        let mut got_bits = false;

        if printed && !hdc_thumb.0.is_null() && !hbm_thumb.0.is_null() {
            let old_thumb = SelectObject(hdc_thumb, hbm_thumb);
            let _ = SetStretchBltMode(hdc_thumb, HALFTONE);
            let stretched = StretchBlt(
                hdc_thumb, 0, 0, dst_w, dst_h, hdc_full, 0, 0, src_w, src_h, SRCCOPY,
            )
            .as_bool();

            if stretched {
                let mut bmi = BITMAPINFO {
                    bmiHeader: BITMAPINFOHEADER {
                        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                        biWidth: dst_w,
                        biHeight: -dst_h,
                        biPlanes: 1,
                        biBitCount: 32,
                        biCompression: BI_RGB.0,
                        ..Default::default()
                    },
                    ..Default::default()
                };
                got_bits = GetDIBits(
                    hdc_thumb,
                    hbm_thumb,
                    0,
                    dst_h as u32,
                    Some(rgba.as_mut_ptr() as *mut _),
                    &mut bmi,
                    DIB_RGB_COLORS,
                ) > 0;
            }
            SelectObject(hdc_thumb, old_thumb);
        }

        if !hbm_thumb.0.is_null() {
            let _ = DeleteObject(hbm_thumb);
        }
        if !hdc_thumb.0.is_null() {
            let _ = DeleteDC(hdc_thumb);
        }
        SelectObject(hdc_full, old_full);
        let _ = DeleteObject(hbm_full);
        let _ = DeleteDC(hdc_full);
        let _ = ReleaseDC(HWND::default(), hdc_screen);

        if !got_bits {
            return None;
        }

        // Check that the captured thumbnail isn't completely black/empty
        let mut non_black = 0usize;
        for chunk in rgba.chunks_exact_mut(4) {
            chunk.swap(0, 2); // BGRA -> RGBA
            if chunk[0] > 4 || chunk[1] > 4 || chunk[2] > 4 {
                non_black += 1;
            }
            chunk[3] = 255;
        }
        if non_black < 20 {
            return None;
        }

        let mut png_bytes: Vec<u8> = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut png_bytes, dst_w as u32, dst_h as u32);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().ok()?;
            writer.write_image_data(&rgba).ok()?;
        }

        Some(format!("data:image/png;base64,{}", STANDARD.encode(png_bytes)))
    }
}

pub fn list_open_windows() -> Vec<OpenWindowItem> {
    #[cfg(windows)]
    {
        use windows::core::PWSTR;
        use windows::Win32::Foundation::{CloseHandle, BOOL, HWND, LPARAM, RECT};
        use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
        use windows::Win32::System::Threading::{
            OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
            PROCESS_QUERY_LIMITED_INFORMATION,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            EnumWindows, GetWindowLongW, GetWindowRect, GetWindowTextLengthW, GetWindowTextW,
            GetWindowThreadProcessId, IsIconic, IsWindowVisible, GWL_EXSTYLE, WS_EX_TOOLWINDOW,
        };

        struct RawWindow {
            item: OpenWindowItem,
            exe_path: String,
        }

        unsafe extern "system" fn enum_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
            let list = &mut *(lparam.0 as *mut Vec<RawWindow>);
            if !IsWindowVisible(hwnd).as_bool() {
                return BOOL(1);
            }
            let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE);
            if (ex_style & WS_EX_TOOLWINDOW.0 as i32) != 0 {
                return BOOL(1);
            }

            let mut cloaked: u32 = 0;
            let _ = DwmGetWindowAttribute(
                hwnd,
                DWMWA_CLOAKED,
                &mut cloaked as *mut u32 as *mut _,
                std::mem::size_of::<u32>() as u32,
            );
            if cloaked != 0 {
                return BOOL(1);
            }

            let title_len = GetWindowTextLengthW(hwnd);
            if title_len <= 0 {
                return BOOL(1);
            }
            let mut buf = vec![0u16; (title_len + 1) as usize];
            let copied = GetWindowTextW(hwnd, &mut buf);
            let title = String::from_utf16_lossy(&buf[..copied.max(0) as usize]);
            if title.is_empty() || title == "Program Manager" {
                return BOOL(1);
            }

            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == 0 || pid == std::process::id() {
                return BOOL(1);
            }

            let minimized = IsIconic(hwnd).as_bool();
            if !minimized {
                let mut r = RECT::default();
                if GetWindowRect(hwnd, &mut r).is_ok()
                    && ((r.right - r.left) < 80 || (r.bottom - r.top) < 40)
                {
                    return BOOL(1);
                }
            }

            let mut process_name = String::new();
            let mut exe_path = String::new();
            if let Ok(proc_h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                let mut path_buf = vec![0u16; 512];
                let mut sz = path_buf.len() as u32;
                if QueryFullProcessImageNameW(
                    proc_h,
                    PROCESS_NAME_WIN32,
                    PWSTR(path_buf.as_mut_ptr()),
                    &mut sz,
                )
                .is_ok()
                {
                    exe_path = String::from_utf16_lossy(&path_buf[..sz as usize]);
                    if let Some(name) = std::path::Path::new(&exe_path).file_name() {
                        process_name = name.to_string_lossy().to_string();
                    }
                }
                let _ = CloseHandle(proc_h);
            }

            list.push(RawWindow {
                item: OpenWindowItem {
                    hwnd: hwnd.0 as isize,
                    title,
                    process_name,
                    minimized,
                    thumbnail_data_url: None,
                    icon_data_url: None,
                },
                exe_path,
            });
            BOOL(1)
        }

        let mut raw_items: Vec<RawWindow> = Vec::new();
        unsafe {
            let _ = EnumWindows(Some(enum_cb), LPARAM(&mut raw_items as *mut _ as isize));
        }

        raw_items.sort_by_key(|w| (!w.item.minimized, w.item.title.clone()));
        raw_items.truncate(8);

        let mut items: Vec<OpenWindowItem> = Vec::with_capacity(raw_items.len());
        for mut rw in raw_items {
            if !rw.exe_path.is_empty() {
                let cached_icon = icon_cache()
                    .lock()
                    .ok()
                    .and_then(|g| g.get(&rw.exe_path).cloned());
                if let Some(ic) = cached_icon {
                    rw.item.icon_data_url = Some(ic);
                } else if let Some(fresh_ic) = extract_file_icon_data_url(&rw.exe_path) {
                    if let Ok(mut g) = icon_cache().lock() {
                        g.insert(rw.exe_path.clone(), fresh_ic.clone());
                    }
                    rw.item.icon_data_url = Some(fresh_ic);
                }
            }

            if !rw.item.minimized {
                if let Some(fresh) = capture_window_thumbnail(rw.item.hwnd) {
                    if let Ok(mut g) = thumb_cache().lock() {
                        if g.len() > 32 {
                            g.clear();
                        }
                        g.insert(rw.item.hwnd, fresh.clone());
                    }
                    rw.item.thumbnail_data_url = Some(fresh);
                }
            }

            if rw.item.thumbnail_data_url.is_none() {
                rw.item.thumbnail_data_url = thumb_cache()
                    .lock()
                    .ok()
                    .and_then(|g| g.get(&rw.item.hwnd).cloned());
            }

            items.push(rw.item);
        }

        return items;
    }
    #[cfg(not(windows))]
    Vec::new()
}

pub fn focus_or_restore_window(hwnd_raw: isize) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{
            IsIconic, IsWindow, SetForegroundWindow, ShowWindow, SW_RESTORE,
        };
        let hwnd = HWND(hwnd_raw as *mut _);
        unsafe {
            if !IsWindow(hwnd).as_bool() {
                return Err("Window no longer exists".into());
            }
            if IsIconic(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_RESTORE);
            }
            let _ = SetForegroundWindow(hwnd);
        }
    }
    Ok(())
}

pub fn minimize_window(hwnd_raw: isize) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{IsWindow, ShowWindow, SW_MINIMIZE};
        let hwnd = HWND(hwnd_raw as *mut _);
        unsafe {
            if IsWindow(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_MINIMIZE);
            }
        }
    }
    Ok(())
}
