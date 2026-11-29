#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() >= 3 && args[1] == "--watchdog" {
        if let Ok(parent_pid) = args[2].parse::<u32>() {
            aura_dock_lib::win32::watchdog::run_watchdog_loop(parent_pid);
            return;
        }
    }

    aura_dock_lib::run();
}