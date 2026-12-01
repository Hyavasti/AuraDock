use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;
use windows::{
    core::PCWSTR,
    Win32::{
        Graphics::Gdi::{
            CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP,
            BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        },
        Storage::FileSystem::FILE_ATTRIBUTE_NORMAL,
        System::Com::{CoInitializeEx, COINIT_MULTITHREADED},
        UI::{
            Shell::{ExtractIconExW, SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON},
            WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO},
        },
    },
};

const CREATE_NO_WINDOW: u32 = 0x08000000;

fn hicon_to_png_data_url(hicon: HICON) -> Option<String> {
    if hicon.0.is_null() {
        return None;
    }

    unsafe {
        let mut icon_info = ICONINFO::default();
        if GetIconInfo(hicon, &mut icon_info).is_err() {
            return None;
        }

        let target_bmp = if !icon_info.hbmColor.0.is_null() {
            icon_info.hbmColor
        } else {
            icon_info.hbmMask
        };

        let mut bmp = BITMAP::default();
        GetObjectW(
            target_bmp,
            std::mem::size_of::<BITMAP>() as i32,
            Some(&mut bmp as *mut _ as *mut _),
        );

        let width = bmp.bmWidth;
        let height = if icon_info.hbmColor.0.is_null() {
            bmp.bmHeight / 2
        } else {
            bmp.bmHeight
        };

        if width <= 0 || height <= 0 {
            if !icon_info.hbmColor.0.is_null() {
                let _ = DeleteObject(icon_info.hbmColor);
            }
            if !icon_info.hbmMask.0.is_null() {
                let _ = DeleteObject(icon_info.hbmMask);
            }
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
        let lines = if !icon_info.hbmColor.0.is_null() {
            GetDIBits(
                hdc,
                icon_info.hbmColor,
                0,
                height as u32,
                Some(pixels.as_mut_ptr() as *mut _),
                &mut bi,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };
        let _ = DeleteDC(hdc);

        if !icon_info.hbmColor.0.is_null() {
            let _ = DeleteObject(icon_info.hbmColor);
        }
        if !icon_info.hbmMask.0.is_null() {
            let _ = DeleteObject(icon_info.hbmMask);
        }

        if lines == 0 {
            return None;
        }

        // Convert BGRA -> RGBA and ensure legacy 0-alpha icons remain visible
        let has_alpha = pixels.chunks_exact(4).any(|c| c[3] != 0);
        for chunk in pixels.chunks_exact_mut(4) {
            chunk.swap(0, 2);
            if !has_alpha {
                chunk[3] = 255;
            }
        }

        let mut png_bytes: Vec<u8> = Vec::new();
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

pub fn extract_file_icon_data_url(file_path: &str) -> Option<String> {
    let path = Path::new(file_path);
    if !path.exists() {
        return None;
    }

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    // Never extract generic blank-page icons from .cmd/.bat scripts
    if ext == "cmd" || ext == "bat" {
        return None;
    }

    let wide: Vec<u16> = file_path.encode_utf16().chain(std::iter::once(0)).collect();
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

        // 1. For .exe/.ico/.dll, prefer ExtractIconExW first so we only get embedded app icons
        if ext != "lnk" {
            let mut large_icon = HICON::default();
            let count = ExtractIconExW(PCWSTR(wide.as_ptr()), 0, Some(&mut large_icon), None, 1);
            if count > 0 && !large_icon.0.is_null() {
                let data_url = hicon_to_png_data_url(large_icon);
                let _ = DestroyIcon(large_icon);
                if data_url.is_some() {
                    return data_url;
                }
            }
        }

        // 2. For .lnk shortcuts (or .exe fallback), use SHGetFileInfoW
        if ext == "lnk" || ext == "exe" {
            let mut shfi = SHFILEINFOW::default();
            let res = SHGetFileInfoW(
                PCWSTR(wide.as_ptr()),
                FILE_ATTRIBUTE_NORMAL,
                Some(&mut shfi),
                std::mem::size_of::<SHFILEINFOW>() as u32,
                SHGFI_ICON | SHGFI_LARGEICON,
            );
            if res != 0 && !shfi.hIcon.0.is_null() {
                let data_url = hicon_to_png_data_url(shfi.hIcon);
                let _ = DestroyIcon(shfi.hIcon);
                if data_url.is_some() {
                    return data_url;
                }
            }
        }
    }
    None
}

fn find_via_where(cmd: &str) -> Option<String> {
    let query = if cmd.to_ascii_lowercase().ends_with(".exe") {
        cmd.to_string()
    } else {
        format!("{}.exe", cmd)
    };

    for target in [&query, cmd] {
        let Ok(out) = Command::new("where.exe")
            .arg(target)
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        else {
            continue;
        };
        if !out.status.success() {
            continue;
        }
        let text = String::from_utf8_lossy(&out.stdout);
        for line in text.lines() {
            let candidate = line.trim();
            let lower = candidate.to_ascii_lowercase();
            if lower.ends_with(".exe") && Path::new(candidate).exists() {
                return Some(candidate.to_string());
            }
            // e.g. "...\Microsoft VS Code\bin\code.cmd" -> "...\Microsoft VS Code\Code.exe"
            if (lower.ends_with(".cmd") || lower.ends_with(".bat")) && Path::new(candidate).exists()
            {
                if let Some(parent) = Path::new(candidate).parent().and_then(|p| p.parent()) {
                    if let Ok(entries) = std::fs::read_dir(parent) {
                        for entry in entries.flatten() {
                            let p = entry.path();
                            if p.extension()
                                .and_then(|e| e.to_str())
                                .map(|e| e.eq_ignore_ascii_case("exe"))
                                .unwrap_or(false)
                            {
                                return Some(p.to_string_lossy().to_string());
                            }
                        }
                    }
                }
            }
        }
    }
    None
}

fn find_via_app_paths(exe_name: &str) -> Option<String> {
    let name = if exe_name.to_ascii_lowercase().ends_with(".exe") {
        exe_name.to_string()
    } else {
        format!("{}.exe", exe_name)
    };

    for root in [
        format!(r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{}", name),
        format!(r"HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{}", name),
    ] {
        if let Ok(out) = Command::new("reg")
            .args(["query", &root, "/ve"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            if out.status.success() {
                let stdout = String::from_utf8_lossy(&out.stdout);
                for line in stdout.lines() {
                    if let Some(idx) = line.find("REG_SZ") {
                        let raw = line[idx + 6..].trim().trim_matches('"');
                        if Path::new(raw).exists() {
                            return Some(raw.to_string());
                        }
                    }
                }
            }
        }
    }
    None
}

pub fn resolve_app_icon_data_url(target: &str) -> Option<String> {
    let trimmed = target.trim().trim_matches('"');
    if trimmed.is_empty() {
        return None;
    }

    // 1. Direct file path (.exe, .lnk, etc.)
    if Path::new(trimmed).exists() {
        if let Some(icon) = extract_file_icon_data_url(trimmed) {
            return Some(icon);
        }
    }

    // 2. Known URIs & common installation paths
    let lower = trimmed.to_ascii_lowercase();
    if lower.contains("spotify") {
        for base in [std::env::var("APPDATA"), std::env::var("LOCALAPPDATA")]
            .into_iter()
            .flatten()
        {
            for rel in [r"Spotify\Spotify.exe", r"Microsoft\WindowsApps\Spotify.exe"] {
                let candidate = format!(r"{}\{}", base, rel);
                if let Some(icon) = extract_file_icon_data_url(&candidate) {
                    return Some(icon);
                }
            }
        }
    }

    let mut candidates: Vec<String> = Vec::new();
    if lower == "code" || lower == "code.exe" {
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            candidates.push(format!(r"{}\Programs\Microsoft VS Code\Code.exe", local));
        }
        candidates.push(r"C:\Program Files\Microsoft VS Code\Code.exe".into());
    }
    if lower == "chrome.exe" || lower == "chrome" {
        candidates.push(r"C:\Program Files\Google\Chrome\Application\chrome.exe".into());
        candidates.push(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe".into());
    }
    if lower == "msedge.exe" || lower == "msedge" {
        candidates.push(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe".into());
        candidates.push(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe".into());
    }
    if lower == "studio64.exe" || lower.contains("android studio") {
        candidates.push(r"C:\Program Files\Android\Android Studio\bin\studio64.exe".into());
        candidates.push(r"C:\Program Files (x86)\Android\Android Studio\bin\studio64.exe".into());
    }
    if lower.contains("steam") {
        candidates.push(r"C:\Program Files (x86)\Steam\steam.exe".into());
        candidates.push(r"C:\Program Files\Steam\steam.exe".into());
    }

    for c in &candidates {
        if let Some(icon) = extract_file_icon_data_url(c) {
            return Some(icon);
        }
    }

    // 3. PATH / System32 lookup via where.exe
    if !trimmed.contains(':') {
        if let Some(found) = find_via_where(trimmed) {
            if let Some(icon) = extract_file_icon_data_url(&found) {
                return Some(icon);
            }
        }
        // 4. Windows Registry App Paths lookup
        if let Some(found) = find_via_app_paths(trimmed) {
            if let Some(icon) = extract_file_icon_data_url(&found) {
                return Some(icon);
            }
        }
    }

    None
}
