use crate::db::store::Database;
use crate::win32::icons::resolve_app_icon_data_url;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;

const LAUNCHPAD_CATALOG_KV: &str = "auradock_launchpad_catalog_v1";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledAppEntry {
    pub id: String,
    pub name: String,
    pub target: String,
    pub icon_data_url: Option<String>,
    pub category: String,
}

fn should_skip_shortcut(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.contains("uninstall")
        || lower.contains("readme")
        || lower.contains("help")
        || lower.contains("manual")
        || lower.contains("website")
        || lower.contains("release notes")
        || lower.contains("license")
}

fn scan_shortcuts_recursive(
    dir: &Path,
    out: &mut Vec<InstalledAppEntry>,
    seen: &mut HashSet<String>,
) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            scan_shortcuts_recursive(&path, out, seen);
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();
        if ext != "lnk" && ext != "url" {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if should_skip_shortcut(stem) {
            continue;
        }
        let norm = stem.to_lowercase();
        if !seen.insert(norm.clone()) {
            continue;
        }
        let target = path.to_string_lossy().to_string();
        let icon_data_url = resolve_app_icon_data_url(&target);
        out.push(InstalledAppEntry {
            id: format!("lp-{}", norm.replace(' ', "-")),
            name: stem.to_string(),
            target,
            icon_data_url,
            category: "Applications".to_string(),
        });
    }
}

pub fn get_installed_apps(db: &Database, force_refresh: bool) -> Vec<InstalledAppEntry> {
    if !force_refresh {
        if let Ok(Some(raw)) = db.get_state(LAUNCHPAD_CATALOG_KV) {
            if let Ok(cached) = serde_json::from_str::<Vec<InstalledAppEntry>>(&raw) {
                if !cached.is_empty() {
                    return cached;
                }
            }
        }
    }

    let mut out: Vec<InstalledAppEntry> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    if let Ok(prog_data) = std::env::var("ProgramData") {
        let p = Path::new(&prog_data)
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs");
        scan_shortcuts_recursive(&p, &mut out, &mut seen);
    }

    if let Ok(app_data) = std::env::var("APPDATA") {
        let p = Path::new(&app_data)
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs");
        scan_shortcuts_recursive(&p, &mut out, &mut seen);
    }

    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out.truncate(70);

    if let Ok(json) = serde_json::to_string(&out) {
        let _ = db.set_state(LAUNCHPAD_CATALOG_KV, &json);
    }

    out
}
