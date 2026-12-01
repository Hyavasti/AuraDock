use crate::win32::taskbar::set_windows_taskbar_visible;
use std::os::windows::process::CommandExt;
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x08000000;

pub fn execute_power_action(action: &str) -> Result<(), String> {
    match action {
        "sleep" => {
            #[cfg(windows)]
            {
                use windows::Win32::System::Power::SetSuspendState;
                let ok = unsafe { SetSuspendState(false, false, false) };
                if !ok.as_bool() {
                    return Err("Failed to put device to sleep".into());
                }
            }
            Ok(())
        }
        "restart" => {
            set_windows_taskbar_visible(true);
            Command::new("shutdown")
                .args(["/r", "/t", "0"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| e.to_string())?;
            Ok(())
        }
        "shutdown" => {
            set_windows_taskbar_visible(true);
            Command::new("shutdown")
                .args(["/s", "/t", "0"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| e.to_string())?;
            Ok(())
        }
        _ => Err(format!("Unsupported power action: {}", action)),
    }
}
