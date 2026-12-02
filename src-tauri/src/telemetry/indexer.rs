use crate::db::store::Database;
use crate::win32::icons::resolve_app_icon_data_url;
use serde::{Deserialize, Serialize};
use std::collections::{HashSet, VecDeque};
use std::fs;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::UNIX_EPOCH;

const APP_INDEX_KV_KEY: &str = "app_index_v5";
const CREATE_NO_WINDOW: u32 = 0x08000000;
static MEMORY_APP_INDEX: OnceLock<Mutex<Vec<IndexedAppItem>>> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexedAppItem {
    pub id: String,
    pub name: String,
    pub target: String,
    pub icon_data_url: Option<String>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexedFileItem {
    pub name: String,
    pub path: String,
    pub extension: String,
    pub size_bytes: u64,
    pub modified_epoch: u64,
    pub preview_snippet: Option<String>,
}

fn memory_cache() -> &'static Mutex<Vec<IndexedAppItem>> {
    MEMORY_APP_INDEX.get_or_init(|| Mutex::new(Vec::new()))
}

fn is_clutter_entry(lower_name: &str, full_path_lower: &str) -> bool {
    const CLUTTER_NAMES: &[&str] = &[
        "uninstall",
        "readme",
        "release notes",
        "documentation",
        "manual",
        "application verifier",
        "administrative tools",
        "check for updates",
        "about java",
        "configure java",
        "visit ",
        "help",
        "license",
        "website",
        "update",
        "helper",
    ];
    if CLUTTER_NAMES.iter().any(|k| lower_name.contains(k)) {
        return true;
    }
    full_path_lower.contains("administrative tools")
        || full_path_lower.contains("windows kits")
        || full_path_lower.contains("microsoft sdk")
}

fn collect_shortcut_dirs() -> Vec<(PathBuf, &'static str, usize)> {
    let mut dirs = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        dirs.push((
            PathBuf::from(appdata).join("Microsoft\\Windows\\Start Menu\\Programs"),
            "start_menu",
            4,
        ));
    }
    if let Ok(pd) = std::env::var("ProgramData") {
        dirs.push((
            PathBuf::from(pd).join("Microsoft\\Windows\\Start Menu\\Programs"),
            "start_menu",
            4,
        ));
    }
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        dirs.push((PathBuf::from(local_app).join("Programs"), "installed", 2));
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        dirs.push((PathBuf::from(profile).join("Desktop"), "desktop", 2));
    }
    if let Ok(public) = std::env::var("PUBLIC") {
        dirs.push((PathBuf::from(public).join("Desktop"), "desktop", 2));
    }
    dirs
}

fn scan_dir_for_apps(
    dir: &Path,
    source: &str,
    max_depth: usize,
    out: &mut Vec<IndexedAppItem>,
    seen: &mut HashSet<String>,
) {
    let mut queue = VecDeque::new();
    queue.push_back((dir.to_path_buf(), 0usize));

    while let Some((cur, depth)) = queue.pop_front() {
        if depth > max_depth || out.len() >= 400 {
            continue;
        }
        let Ok(entries) = fs::read_dir(&cur) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                queue.push_back((path, depth + 1));
                continue;
            }
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if ext != "lnk" && ext != "exe" {
                continue;
            }
            let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let name = stem.trim().to_string();
            if name.is_empty() {
                continue;
            }
            let lower_name = name.to_ascii_lowercase();
            let target = path.to_string_lossy().to_string();
            if is_clutter_entry(&lower_name, &target.to_ascii_lowercase()) {
                continue;
            }
            if !seen.insert(lower_name.clone()) {
                continue;
            }
            let icon_data_url = resolve_app_icon_data_url(&target);
            out.push(IndexedAppItem {
                id: format!("app-{}", lower_name.replace(' ', "-")),
                name,
                target,
                icon_data_url,
                source: source.to_string(),
            });
        }
    }
}

#[derive(Deserialize)]
struct StartAppJson {
    #[serde(rename = "Name")]
    name: Option<String>,
    #[serde(rename = "AppID")]
    app_id: Option<String>,
}

fn scan_windows_start_apps(out: &mut Vec<IndexedAppItem>, seen: &mut HashSet<String>) {
    let output = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let Ok(out_bytes) = output else {
        return;
    };
    if !out_bytes.status.success() {
        return;
    }
    let raw = String::from_utf8_lossy(&out_bytes.stdout);
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return;
    }

    let parsed: Vec<StartAppJson> = if trimmed.starts_with('[') {
        serde_json::from_str(trimmed).unwrap_or_default()
    } else if let Ok(single) = serde_json::from_str::<StartAppJson>(trimmed) {
        vec![single]
    } else {
        Vec::new()
    };

    for item in parsed {
        let Some(name) = item.name.map(|s| s.trim().to_string()) else {
            continue;
        };
        let Some(app_id) = item.app_id.map(|s| s.trim().to_string()) else {
            continue;
        };
        if name.is_empty() || app_id.is_empty() {
            continue;
        }
        let lower = name.to_ascii_lowercase();
        if is_clutter_entry(&lower, &app_id.to_ascii_lowercase()) {
            continue;
        }
        if !seen.insert(lower.clone()) {
            continue;
        }

        let shell_target = format!("shell:AppsFolder\\{}", app_id);
        let icon_data_url = resolve_app_icon_data_url(&shell_target).or_else(|| {
            if app_id.to_ascii_lowercase().ends_with(".exe") {
                resolve_app_icon_data_url(&app_id)
            } else {
                None
            }
        });

        out.push(IndexedAppItem {
            id: format!("startapp-{}", lower.replace(' ', "-")),
            name,
            target: shell_target,
            icon_data_url,
            source: "windows_apps".to_string(),
        });
    }
}

pub fn rebuild_app_index(db: &Database) -> Vec<IndexedAppItem> {
    let mut apps = Vec::new();
    let mut seen = HashSet::new();
    for (dir, source, max_depth) in collect_shortcut_dirs() {
        if dir.exists() {
            scan_dir_for_apps(&dir, source, max_depth, &mut apps, &mut seen);
        }
    }
    scan_windows_start_apps(&mut apps, &mut seen);
    apps.sort_by(|a, b| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()));
    if let Ok(mut guard) = memory_cache().lock() {
        *guard = apps.clone();
    }
    if let Ok(json) = serde_json::to_string(&apps) {
        let _ = db.set_state(APP_INDEX_KV_KEY, &json);
    }
    apps
}

pub fn load_or_build_app_index(db: &Database) -> Vec<IndexedAppItem> {
    if let Ok(guard) = memory_cache().lock() {
        if !guard.is_empty() {
            return guard.clone();
        }
    }
    if let Ok(Some(raw)) = db.get_state(APP_INDEX_KV_KEY) {
        if let Ok(parsed) = serde_json::from_str::<Vec<IndexedAppItem>>(&raw) {
            if !parsed.is_empty() {
                if let Ok(mut guard) = memory_cache().lock() {
                    *guard = parsed.clone();
                }
                return parsed;
            }
        }
    }
    rebuild_app_index(db)
}

pub fn search_indexed_apps(db: &Database, query: &str) -> Vec<IndexedAppItem> {
    let apps = load_or_build_app_index(db);
    let q = query.trim().to_ascii_lowercase();
    if q.is_empty() {
        return apps.into_iter().take(16).collect();
    }

    let mut scored: Vec<(i32, IndexedAppItem)> = apps
        .into_iter()
        .filter_map(|app| {
            let lower = app.name.to_ascii_lowercase();
            if lower == q {
                Some((100, app))
            } else if lower.starts_with(&q) {
                Some((80, app))
            } else if lower.contains(&q) {
                Some((50, app))
            } else {
                None
            }
        })
        .collect();

    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.name.cmp(&b.1.name)));
    scored.into_iter().take(16).map(|(_, a)| a).collect()
}

fn read_text_snippet(path: &Path, ext: &str) -> Option<String> {
    const TEXT_EXTS: &[&str] = &[
        "txt", "md", "json", "ts", "tsx", "js", "jsx", "rs", "py", "csv", "log", "toml", "yaml",
        "yml", "css", "html",
    ];
    if !TEXT_EXTS.contains(&ext) {
        return None;
    }
    let mut file = fs::File::open(path).ok()?;
    let mut buf = [0u8; 512];
    let n = file.read(&mut buf).ok()?;
    if n == 0 {
        return None;
    }
    let text = String::from_utf8_lossy(&buf[..n]).trim().to_string();
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

pub fn search_local_files(query: &str) -> Vec<IndexedFileItem> {
    let q = query.trim().to_ascii_lowercase();
    if q.is_empty() {
        return Vec::new();
    }

    let mut roots = Vec::new();
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let base = PathBuf::from(profile);
        roots.push(base.join("Desktop"));
        roots.push(base.join("Downloads"));
        roots.push(base.join("Documents"));
        roots.push(base.join("Pictures"));
    }

    let mut scored: Vec<(i32, IndexedFileItem)> = Vec::new();

    for root in roots {
        if !root.exists() {
            continue;
        }
        let mut visited = 0usize;
        let mut queue = VecDeque::new();
        queue.push_back((root, 0usize));

        while let Some((dir, depth)) = queue.pop_front() {
            if depth > 3 || visited > 1500 || scored.len() >= 40 {
                continue;
            }
            let Ok(entries) = fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                visited += 1;
                if visited > 1500 || scored.len() >= 40 {
                    break;
                }
                let path = entry.path();
                let is_dir = path.is_dir();
                let Some(name) = path.file_name().and_then(|n| n.to_str()).map(String::from) else {
                    continue;
                };
                if name.starts_with('.') || name == "node_modules" || name == "target" {
                    continue;
                }
                if is_dir {
                    queue.push_back((path.clone(), depth + 1));
                }

                let lower = name.to_ascii_lowercase();
                let score = if lower == q {
                    100
                } else if lower.starts_with(&q) {
                    75
                } else if lower.contains(&q) {
                    45
                } else {
                    continue;
                };

                let ext = if is_dir {
                    "folder".to_string()
                } else {
                    path.extension()
                        .and_then(|e| e.to_str())
                        .map(|s| s.to_ascii_lowercase())
                        .unwrap_or_default()
                };
                let meta = entry.metadata().ok();
                let size_bytes = if is_dir {
                    0
                } else {
                    meta.as_ref().map(|m| m.len()).unwrap_or(0)
                };
                let modified_epoch = meta
                    .as_ref()
                    .and_then(|m| m.modified().ok())
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                let preview_snippet = if is_dir {
                    None
                } else {
                    read_text_snippet(&path, &ext)
                };

                scored.push((
                    score,
                    IndexedFileItem {
                        name,
                        path: path.to_string_lossy().to_string(),
                        extension: ext,
                        size_bytes,
                        modified_epoch,
                        preview_snippet,
                    },
                ));
            }
        }
    }

    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.name.cmp(&b.1.name)));
    scored.into_iter().take(15).map(|(_, f)| f).collect()
}
