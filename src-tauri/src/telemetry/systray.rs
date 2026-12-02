use crate::telemetry::SysTrayItem;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::collections::HashSet;
use windows::core::PCWSTR;
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, WPARAM};
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
};
use windows::Win32::System::Diagnostics::Debug::ReadProcessMemory;
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Memory::{
    VirtualAllocEx, VirtualFreeEx, MEM_COMMIT, MEM_RELEASE, MEM_RESERVE, PAGE_READWRITE,
};
use windows::Win32::System::Threading::{
    OpenProcess, PROCESS_VM_OPERATION, PROCESS_VM_READ, PROCESS_VM_WRITE,
};
use windows::Win32::UI::Controls::{TBBUTTON, TB_BUTTONCOUNT, TB_GETBUTTON};
use windows::Win32::UI::WindowsAndMessaging::{
    CopyIcon, DestroyIcon, FindWindowExW, FindWindowW, GetIconInfo, GetWindowThreadProcessId,
    PostMessageW, SendMessageW, HICON, ICONINFO, WM_LBUTTONUP, WM_RBUTTONUP,
};

#[repr(C)]
struct TrayData {
    hwnd: isize,
    uid: u32,
    callback_message: u32,
    reserved: [u32; 2],
    hicon: isize,
}

fn find_all_tray_toolbars() -> Vec<HWND> {
    let mut toolbars = Vec::new();
    unsafe {
        let tray_cls: Vec<u16> = "Shell_TrayWnd\0".encode_utf16().collect();
        let notify_cls: Vec<u16> = "TrayNotifyWnd\0".encode_utf16().collect();
        let syspager_cls: Vec<u16> = "SysPager\0".encode_utf16().collect();
        let toolbar_cls: Vec<u16> = "ToolbarWindow32\0".encode_utf16().collect();
        let overflow_cls: Vec<u16> = "NotifyIconOverflowWindow\0".encode_utf16().collect();

        if let Ok(tray) = FindWindowW(PCWSTR(tray_cls.as_ptr()), PCWSTR::null()) {
            if !tray.0.is_null() {
                if let Ok(notify) =
                    FindWindowExW(tray, None, PCWSTR(notify_cls.as_ptr()), PCWSTR::null())
                {
                    if let Ok(pager) =
                        FindWindowExW(notify, None, PCWSTR(syspager_cls.as_ptr()), PCWSTR::null())
                    {
                        if let Ok(tb) = FindWindowExW(
                            pager,
                            None,
                            PCWSTR(toolbar_cls.as_ptr()),
                            PCWSTR::null(),
                        ) {
                            if !tb.0.is_null() {
                                toolbars.push(tb);
                            }
                        }
                    }
                    if let Ok(tb_direct) = FindWindowExW(
                        notify,
                        None,
                        PCWSTR(toolbar_cls.as_ptr()),
                        PCWSTR::null(),
                    ) {
                        if !tb_direct.0.is_null() {
                            toolbars.push(tb_direct);
                        }
                    }
                }
            }
        }

        if let Ok(overflow) = FindWindowW(PCWSTR(overflow_cls.as_ptr()), PCWSTR::null()) {
            if !overflow.0.is_null() {
                if let Ok(tb) =
                    FindWindowExW(overflow, None, PCWSTR(toolbar_cls.as_ptr()), PCWSTR::null())
                {
                    if !tb.0.is_null() {
                        toolbars.push(tb);
                    }
                }
            }
        }
    }
    toolbars
}

fn hicon_to_data_url(raw_hicon: isize) -> Option<String> {
    if raw_hicon == 0 {
        return None;
    }
    unsafe {
        let copied = CopyIcon(HICON(raw_hicon as *mut _)).ok()?;
        let mut icon_info = ICONINFO::default();
        if GetIconInfo(copied, &mut icon_info).is_err() {
            let _ = DestroyIcon(copied);
            return None;
        }

        let mut bmp = BITMAP::default();
        GetObjectW(
            icon_info.hbmColor,
            std::mem::size_of::<BITMAP>() as i32,
            Some(&mut bmp as *mut _ as *mut _),
        );

        let width = bmp.bmWidth;
        let height = bmp.bmHeight;
        if width <= 0 || height <= 0 {
            if !icon_info.hbmColor.0.is_null() {
                let _ = DeleteObject(icon_info.hbmColor);
            }
            if !icon_info.hbmMask.0.is_null() {
                let _ = DeleteObject(icon_info.hbmMask);
            }
            let _ = DestroyIcon(copied);
            return None;
        }

        let mut bi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let mut pixels = vec![0u8; (width * height * 4) as usize];
        let hdc = CreateCompatibleDC(None);
        let lines = GetDIBits(
            hdc,
            icon_info.hbmColor,
            0,
            height as u32,
            Some(pixels.as_mut_ptr() as *mut _),
            &mut bi,
            DIB_RGB_COLORS,
        );
        let _ = DeleteDC(hdc);

        if !icon_info.hbmColor.0.is_null() {
            let _ = DeleteObject(icon_info.hbmColor);
        }
        if !icon_info.hbmMask.0.is_null() {
            let _ = DeleteObject(icon_info.hbmMask);
        }
        let _ = DestroyIcon(copied);

        if lines == 0 {
            return None;
        }

        for chunk in pixels.chunks_exact_mut(4) {
            chunk.swap(0, 2);
        }

        let mut png_bytes = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut png_bytes, width as u32, height as u32);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().ok()?;
            writer.write_image_data(&pixels).ok()?;
        }

        Some(format!("data:image/png;base64,{}", STANDARD.encode(png_bytes)))
    }
}

fn process_name_for_pid(target_pid: u32) -> String {
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return "Background App".into();
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if Process32FirstW(snap, &mut entry).is_ok() {
            loop {
                if entry.th32ProcessID == target_pid {
                    let end = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(0);
                    let raw = String::from_utf16_lossy(&entry.szExeFile[..end]);
                    let _ = CloseHandle(snap);
                    return raw.strip_suffix(".exe").unwrap_or(&raw).to_string();
                }
                if Process32NextW(snap, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
        "System Service".into()
    }
}

pub fn enumerate_systray_icons() -> Vec<SysTrayItem> {
    let mut items = Vec::new();
    let mut seen = HashSet::new();

    for toolbar in find_all_tray_toolbars() {
        unsafe {
            let mut explorer_pid: u32 = 0;
            GetWindowThreadProcessId(toolbar, Some(&mut explorer_pid));
            if explorer_pid == 0 {
                continue;
            }

            let count = SendMessageW(toolbar, TB_BUTTONCOUNT, WPARAM(0), LPARAM(0)).0 as usize;
            if count == 0 || count > 64 {
                continue;
            }

            let Ok(proc_handle) = OpenProcess(
                PROCESS_VM_OPERATION | PROCESS_VM_READ | PROCESS_VM_WRITE,
                false,
                explorer_pid,
            ) else {
                continue;
            };

            let remote_buf = VirtualAllocEx(
                proc_handle,
                None,
                std::mem::size_of::<TBBUTTON>() + 512,
                MEM_COMMIT | MEM_RESERVE,
                PAGE_READWRITE,
            );
            if remote_buf.is_null() {
                let _ = CloseHandle(proc_handle);
                continue;
            }

            for idx in 0..count {
                let ok = SendMessageW(
                    toolbar,
                    TB_GETBUTTON,
                    WPARAM(idx),
                    LPARAM(remote_buf as isize),
                )
                .0 != 0;
                if !ok {
                    continue;
                }

                let mut btn: TBBUTTON = std::mem::zeroed();
                let mut bytes_read = 0usize;
                if ReadProcessMemory(
                    proc_handle,
                    remote_buf,
                    &mut btn as *mut _ as *mut _,
                    std::mem::size_of::<TBBUTTON>(),
                    Some(&mut bytes_read),
                )
                .is_err()
                    || btn.dwData == 0
                {
                    continue;
                }

                let mut tray_data: TrayData = std::mem::zeroed();
                if ReadProcessMemory(
                    proc_handle,
                    btn.dwData as *const _,
                    &mut tray_data as *mut _ as *mut _,
                    std::mem::size_of::<TrayData>(),
                    Some(&mut bytes_read),
                )
                .is_ok()
                    && tray_data.hwnd != 0
                {
                    let id = format!("{}_{}", tray_data.hwnd, tray_data.uid);
                    if !seen.insert(id.clone()) {
                        continue;
                    }
                    let mut owner_pid = 0u32;
                    GetWindowThreadProcessId(
                        HWND(tray_data.hwnd as *mut _),
                        Some(&mut owner_pid),
                    );
                    let tooltip = process_name_for_pid(owner_pid);
                    let lower = tooltip.to_ascii_lowercase();
                    if lower == "explorer" || lower == "shellexperiencehost" {
                        continue;
                    }
                    let icon_data_url = hicon_to_data_url(tray_data.hicon);
                    items.push(SysTrayItem {
                        id,
                        tooltip,
                        hwnd: tray_data.hwnd,
                        uid: tray_data.uid,
                        callback_message: tray_data.callback_message,
                        icon_data_url,
                    });
                }
            }

            let _ = VirtualFreeEx(proc_handle, remote_buf, 0, MEM_RELEASE);
            let _ = CloseHandle(proc_handle);
        }
    }

    if items.is_empty() {
        items = collect_win11_running_tray_apps();
    }

    items
}

fn collect_win11_running_tray_apps() -> Vec<SysTrayItem> {
    use std::os::windows::process::CommandExt;
    use std::path::Path;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let running: HashSet<String> = crate::win32::launcher::list_running_process_names()
        .into_iter()
        .collect();
    if running.is_empty() {
        return Vec::new();
    }

    let Ok(out) = Command::new("reg")
        .args(["query", r"HKCU\Control Panel\NotifyIconSettings", "/s"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }

    let text = String::from_utf8_lossy(&out.stdout);
    let mut items = Vec::new();
    let mut seen_exes = HashSet::new();

    let mut cur_exe: Option<String> = None;
    let mut cur_tooltip: Option<String> = None;

    let flush = |exe_opt: &mut Option<String>,
                 tip_opt: &mut Option<String>,
                 items: &mut Vec<SysTrayItem>,
                 seen: &mut HashSet<String>| {
        if let Some(exe) = exe_opt.take() {
            let clean_exe = exe.trim().trim_matches('"').to_string();
            let lower = clean_exe.to_ascii_lowercase();
            let file_name = Path::new(&lower)
                .file_name()
                .and_then(|f| f.to_str())
                .unwrap_or_default()
                .to_string();
            if !file_name.is_empty()
                && running.contains(&file_name)
                && !file_name.contains("auradock")
                && seen.insert(lower)
            {
                let label = tip_opt
                    .take()
                    .filter(|t| !t.trim().is_empty())
                    .unwrap_or_else(|| {
                        Path::new(&clean_exe)
                            .file_stem()
                            .and_then(|s| s.to_str())
                            .unwrap_or("App")
                            .to_string()
                    });
                let icon_data_url = crate::win32::icons::resolve_app_icon_data_url(&clean_exe);
                items.push(SysTrayItem {
                    id: format!("win11-tray::{}", clean_exe),
                    tooltip: label,
                    hwnd: 0,
                    uid: items.len() as u32,
                    callback_message: 0,
                    icon_data_url,
                });
            }
        }
        *tip_opt = None;
    };

    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("HKEY_") {
            flush(&mut cur_exe, &mut cur_tooltip, &mut items, &mut seen_exes);
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix("ExecutablePath") {
            if let Some(val) = rest.split("REG_SZ").nth(1).or_else(|| rest.split("REG_EXPAND_SZ").nth(1)) {
                cur_exe = Some(val.trim().to_string());
            }
        } else if let Some(rest) = trimmed.strip_prefix("InitialTooltip") {
            if let Some(val) = rest.split("REG_SZ").nth(1) {
                cur_tooltip = Some(val.trim().to_string());
            }
        }
    }
    flush(&mut cur_exe, &mut cur_tooltip, &mut items, &mut seen_exes);

    items
}

pub fn trigger_systray_click(
    hwnd: isize,
    uid: u32,
    callback_message: u32,
    right_click: bool,
) -> Result<(), String> {
    unsafe {
        let target = HWND(hwnd as *mut _);
        let event = if right_click { WM_RBUTTONUP } else { WM_LBUTTONUP };
        let _ = PostMessageW(
            target,
            callback_message,
            WPARAM(uid as usize),
            LPARAM(event as isize),
        );
    }
    Ok(())
}