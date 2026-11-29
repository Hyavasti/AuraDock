use tauri::WebviewWindow;

pub fn apply_dock_backdrop(window: &WebviewWindow) {
    let _ = window.set_skip_taskbar(true);
}