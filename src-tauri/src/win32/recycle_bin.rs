use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecycleBinStatus {
    pub item_count: u64,
    pub size_bytes: u64,
}

pub fn get_recycle_bin_status() -> RecycleBinStatus {
    #[cfg(windows)]
    {
        use windows::Win32::UI::Shell::{SHQueryRecycleBinW, SHQUERYRBINFO};
        let mut info = SHQUERYRBINFO {
            cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32,
            ..Default::default()
        };
        let ok = unsafe { SHQueryRecycleBinW(None, &mut info) };
        if ok.is_ok() {
            return RecycleBinStatus {
                item_count: info.i64NumItems.max(0) as u64,
                size_bytes: info.i64Size.max(0) as u64,
            };
        }
    }
    RecycleBinStatus {
        item_count: 0,
        size_bytes: 0,
    }
}

pub fn open_recycle_bin() -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::core::PCWSTR;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let verb: Vec<u16> = "open\0".encode_utf16().collect();
        let target: Vec<u16> = "shell:RecycleBinFolder\0".encode_utf16().collect();
        let res = unsafe {
            ShellExecuteW(
                None,
                PCWSTR(verb.as_ptr()),
                PCWSTR(target.as_ptr()),
                None,
                None,
                SW_SHOWNORMAL,
            )
        };
        if (res.0 as isize) <= 32 {
            return Err("Failed to open Recycle Bin".into());
        }
    }
    Ok(())
}

pub fn empty_recycle_bin() -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::Shell::SHEmptyRecycleBinW;
        let res = unsafe { SHEmptyRecycleBinW(None, None, 0) };
        if res.is_err() {
            // Cancelled by user or already empty; don't hard-error
            return Ok(());
        }
    }
    Ok(())
}
