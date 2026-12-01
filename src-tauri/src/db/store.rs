use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUsageRow {
    pub exe_name: String,
    pub display_name: String,
    pub seconds: u64,
}

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn init(app_data_dir: PathBuf) -> Result<Self, String> {
        std::fs::create_dir_all(&app_data_dir).map_err(|e| e.to_string())?;
        let db_path = app_data_dir.join("auradock.sqlite");
        let conn = Connection::open(db_path).map_err(|e| e.to_string())?;

        conn.execute_batch(
            "PRAGMA journal_mode = WAL;

             CREATE TABLE IF NOT EXISTS kv_state (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at INTEGER NOT NULL
             );

             CREATE TABLE IF NOT EXISTS screen_time_daily (
                date_key TEXT NOT NULL,
                exe_name TEXT NOT NULL,
                display_name TEXT NOT NULL,
                seconds INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (date_key, exe_name)
             );",
        )
        .map_err(|e| e.to_string())?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn get_state(&self, key: &str) -> Result<Option<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT value FROM kv_state WHERE key = ?1")
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query(params![key]).map_err(|e| e.to_string())?;
        if let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let val: String = row.get(0).map_err(|e| e.to_string())?;
            Ok(Some(val))
        } else {
            Ok(None)
        }
    }

    pub fn set_state(&self, key: &str, value: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;
        conn.execute(
            "INSERT INTO kv_state (key, value, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            params![key, value, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn increment_screen_time(
        &self,
        date_key: &str,
        exe_name: &str,
        display_name: &str,
        delta_seconds: u64,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO screen_time_daily (date_key, exe_name, display_name, seconds)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(date_key, exe_name) DO UPDATE SET
               seconds = screen_time_daily.seconds + excluded.seconds,
               display_name = excluded.display_name",
            params![date_key, exe_name, display_name, delta_seconds as i64],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_daily_screen_time(&self, date_key: &str) -> Result<(u64, Vec<AppUsageRow>), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT exe_name, display_name, seconds
                 FROM screen_time_daily
                 WHERE date_key = ?1
                 ORDER BY seconds DESC
                 LIMIT 12",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![date_key], |row| {
                Ok(AppUsageRow {
                    exe_name: row.get(0)?,
                    display_name: row.get(1)?,
                    seconds: row.get::<_, i64>(2)?.max(0) as u64,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut list = Vec::new();
        let mut total = 0u64;
        for row in rows {
            if let Ok(item) = row {
                total += item.seconds;
                list.push(item);
            }
        }
        Ok((total, list))
    }
}