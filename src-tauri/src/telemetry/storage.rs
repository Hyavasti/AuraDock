use crate::telemetry::DriveInfo;
use windows::core::PCWSTR;
use windows::Win32::Storage::FileSystem::{
    GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDriveStringsW, GetVolumeInformationW,
};

const DRIVE_FIXED: u32 = 3;

pub fn get_drives_telemetry() -> Vec<DriveInfo> {
    let mut drives = Vec::new();
    unsafe {
        let mut buffer = [0u16; 256];
        let len = GetLogicalDriveStringsW(Some(&mut buffer)) as usize;
        if len == 0 {
            return drives;
        }

        let mut start = 0;
        while start < len {
            let end = buffer[start..len]
                .iter()
                .position(|&c| c == 0)
                .map(|p| start + p)
                .unwrap_or(len);
            if end == start {
                break;
            }
            let root_slice = &buffer[start..=end];
            let root_str = String::from_utf16_lossy(&buffer[start..end]);
            start = end + 1;

            if GetDriveTypeW(PCWSTR(root_slice.as_ptr())) != DRIVE_FIXED {
                continue;
            }

            let mut free_bytes_avail = 0u64;
            let mut total_bytes = 0u64;
            let mut total_free_bytes = 0u64;

            if GetDiskFreeSpaceExW(
                PCWSTR(root_slice.as_ptr()),
                Some(&mut free_bytes_avail),
                Some(&mut total_bytes),
                Some(&mut total_free_bytes),
            )
            .is_ok()
                && total_bytes > 0
            {
                let mut vol_name = [0u16; 128];
                let _ = GetVolumeInformationW(
                    PCWSTR(root_slice.as_ptr()),
                    Some(&mut vol_name),
                    None,
                    None,
                    None,
                    None,
                );
                let label_end = vol_name.iter().position(|&c| c == 0).unwrap_or(0);
                let label_raw = String::from_utf16_lossy(&vol_name[..label_end]);
                let label = if label_raw.is_empty() {
                    "Local Disk".to_string()
                } else {
                    label_raw
                };

                let gb = 1_073_741_824.0_f64;
                let total_gb = (total_bytes as f64 / gb * 10.0).round() / 10.0;
                let free_gb = (free_bytes_avail as f64 / gb * 10.0).round() / 10.0;
                let used_gb = ((total_gb - free_gb).max(0.0) * 10.0).round() / 10.0;
                let percent_used = ((used_gb / total_gb) * 1000.0).round() / 10.0;
                let is_low = free_gb < 25.0 || percent_used > 88.0;

                drives.push(DriveInfo {
                    letter: root_str.trim_end_matches('\\').to_string(),
                    label,
                    total_gb,
                    used_gb,
                    free_gb,
                    percent_used,
                    is_low,
                });
            }
        }
    }
    drives
}