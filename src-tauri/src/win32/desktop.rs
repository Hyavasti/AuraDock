use crate::win32::icons::extract_file_icon_data_url;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopAppItem {
    pub name: String,
    pub target: String,
    pub icon_data_url: Option<String>,
}

pub fn scan_desktop_apps() -> Vec<DesktopAppItem> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Ok(profile) = std::env::var("USERPROFILE") {
        dirs.push(PathBuf::from(profile).join("Desktop"));
    }
    if let Ok(public) = std::env::var("PUBLIC") {
        dirs.push(PathBuf::from(public).join("Desktop"));
    }

    let mut results = Vec::new();
    let mut seen_names = HashSet::new();

    for dir in dirs {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();

            if ext != "lnk" && ext != "exe" && ext != "url" {
                continue;
            }

            let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let name = stem.trim().to_string();
            if name.is_empty() || !seen_names.insert(name.to_ascii_lowercase()) {
                continue;
            }

            let target = path.to_string_lossy().to_string();
            let icon_data_url = extract_file_icon_data_url(&target);
            results.push(DesktopAppItem {
                name,
                target,
                icon_data_url,
            });
        }
    }

    results.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    results
}
