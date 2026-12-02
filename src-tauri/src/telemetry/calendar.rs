use crate::db::store::Database;
use crate::telemetry::{CalendarEventItem, CalendarMonthPayload};
use chrono::{Datelike, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeZone};
use std::time::Duration;
use windows::ApplicationModel::Appointments::{AppointmentManager, AppointmentStoreAccessType};
use windows::Foundation::DateTime as WinRtDateTime;
use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

const EVENTS_KV_KEY: &str = "auradock_calendar_events_v1";
const ICS_URL_KV_KEY: &str = "auradock_calendar_ics_url_v1";
const ICS_CACHE_KV_KEY: &str = "auradock_calendar_ics_cache_v1";

fn unix_secs_to_winrt(secs: i64) -> WinRtDateTime {
    // Windows FILETIME epoch (1601-01-01) is 11644473600 seconds before Unix epoch (1970-01-01)
    const EPOCH_DIFF_SECS: i64 = 11_644_473_600;
    WinRtDateTime {
        UniversalTime: (secs + EPOCH_DIFF_SECS) * 10_000_000,
    }
}

fn winrt_to_local_dt(dt: WinRtDateTime) -> Option<chrono::DateTime<Local>> {
    const EPOCH_DIFF_SECS: i64 = 11_644_473_600;
    let unix_secs = (dt.UniversalTime / 10_000_000) - EPOCH_DIFF_SECS;
    Local.timestamp_opt(unix_secs, 0).single()
}

fn load_local_events(db: &Database) -> Vec<CalendarEventItem> {
    db.get_state(EVENTS_KV_KEY)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Vec<CalendarEventItem>>(&raw).ok())
        .unwrap_or_default()
}

fn save_local_events(db: &Database, events: &[CalendarEventItem]) -> Result<(), String> {
    let json = serde_json::to_string(events).map_err(|e| e.to_string())?;
    db.set_state(EVENTS_KV_KEY, &json)
}

fn infer_category(summary: &str) -> String {
    let lower = summary.to_ascii_lowercase();
    if lower.contains("payment") || lower.contains("bill") || lower.contains("rent") {
        "payment".to_string()
    } else if lower.contains("payout") || lower.contains("invoice") || lower.contains("salary") {
        "payout".to_string()
    } else if lower.contains("renew") || lower.contains("subscription") || lower.contains("billing") {
        "renewal".to_string()
    } else if lower.contains("deadline") || lower.contains("due") || lower.contains("submit") {
        "deadline".to_string()
    } else {
        "meeting".to_string()
    }
}

fn extract_meeting_url(text: &str) -> Option<String> {
    for token in text.split_whitespace() {
        let clean = token.trim_matches(|c: char| c == '<' || c == '>' || c == '"' || c == ',' || c == ')');
        if clean.starts_with("https://") || clean.starts_with("http://") {
            return Some(clean.to_string());
        }
    }
    None
}

fn parse_ics_datetime(raw: &str) -> Option<(String, String)> {
    let val = raw.trim().trim_end_matches('Z');
    if val.len() >= 15 && val.contains('T') {
        let dt = NaiveDateTime::parse_from_str(&val[..15], "%Y%m%dT%H%M%S").ok()?;
        return Some((
            dt.date().format("%Y-%m-%d").to_string(),
            dt.time().format("%H:%M").to_string(),
        ));
    }
    if val.len() == 8 {
        let d = NaiveDate::parse_from_str(val, "%Y%m%d").ok()?;
        return Some((d.format("%Y-%m-%d").to_string(), "09:00".to_string()));
    }
    None
}

fn parse_ics_feed(ics_text: &str) -> Vec<CalendarEventItem> {
    let unfolded = ics_text.replace("\r\n ", "").replace("\r\n\t", "");
    let mut items = Vec::new();
    let mut in_event = false;
    let mut uid = String::new();
    let mut summary = String::new();
    let mut dtstart = String::new();
    let mut dtend = String::new();
    let mut location = String::new();
    let mut description = String::new();

    for line in unfolded.lines() {
        let trimmed = line.trim();
        if trimmed == "BEGIN:VEVENT" {
            in_event = true;
            uid.clear();
            summary.clear();
            dtstart.clear();
            dtend.clear();
            location.clear();
            description.clear();
            continue;
        }
        if trimmed == "END:VEVENT" {
            if in_event && !summary.is_empty() {
                if let Some((date, start_time)) = parse_ics_datetime(&dtstart) {
                    let end_time = parse_ics_datetime(&dtend)
                        .map(|(_, t)| t)
                        .unwrap_or_else(|| start_time.clone());
                    let join_url = extract_meeting_url(&location)
                        .or_else(|| extract_meeting_url(&description));
                    let id = if uid.is_empty() {
                        format!("ics-{}-{}", date, summary)
                    } else {
                        format!("ics-{}", uid)
                    };
                    items.push(CalendarEventItem {
                        id,
                        title: summary.clone(),
                        date,
                        start_time,
                        end_time,
                        category: infer_category(&summary),
                        join_url,
                        source: "ics".to_string(),
                        status: "pending".to_string(),
                    });
                }
            }
            in_event = false;
            continue;
        }
        if !in_event {
            continue;
        }

        if let Some((key_part, val_part)) = trimmed.split_once(':') {
            let key = key_part.split(';').next().unwrap_or("").to_ascii_uppercase();
            let val = val_part.replace("\\n", " ").replace("\\,", ",");
            match key.as_str() {
                "UID" => uid = val,
                "SUMMARY" => summary = val,
                "DTSTART" => dtstart = val,
                "DTEND" => dtend = val,
                "LOCATION" => location = val,
                "DESCRIPTION" => description = val,
                _ => {}
            }
        }
    }

    items
}

fn fetch_winrt_appointments(year: i32, month: u32) -> Vec<CalendarEventItem> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let Some(start_date) = NaiveDate::from_ymd_opt(year, month, 1) else {
        return Vec::new();
    };
    let next_month_date = if month == 12 {
        NaiveDate::from_ymd_opt(year + 1, 1, 1)
    } else {
        NaiveDate::from_ymd_opt(year, month + 1, 1)
    }
    .unwrap_or(start_date);

    let start_secs = start_date
        .and_hms_opt(0, 0, 0)
        .and_then(|dt| Local.from_local_datetime(&dt).single())
        .map(|dt| dt.timestamp())
        .unwrap_or(0);
    let end_secs = next_month_date
        .and_hms_opt(0, 0, 0)
        .and_then(|dt| Local.from_local_datetime(&dt).single())
        .map(|dt| dt.timestamp())
        .unwrap_or(start_secs + 31 * 86400);

    let Ok(store_op) =
        AppointmentManager::RequestStoreAsync(AppointmentStoreAccessType::AllCalendarsReadOnly)
    else {
        return Vec::new();
    };
    let Ok(store) = store_op.get() else {
        return Vec::new();
    };

    let span = windows::Foundation::TimeSpan {
        Duration: (end_secs - start_secs).max(86400) * 10_000_000,
    };
    let Ok(find_op) = store.FindAppointmentsAsync(unix_secs_to_winrt(start_secs), span) else {
        return Vec::new();
    };
    let Ok(list) = find_op.get() else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for appt in list {
        let subject = appt.Subject().map(|s| s.to_string()).unwrap_or_default();
        if subject.is_empty() {
            continue;
        }
        let Ok(start_rt) = appt.StartTime() else {
            continue;
        };
        let Some(start_local) = winrt_to_local_dt(start_rt) else {
            continue;
        };
        let duration_mins = appt
            .Duration()
            .map(|d| (d.Duration / 10_000_000 / 60).max(0))
            .unwrap_or(30);
        let end_local = start_local + chrono::Duration::minutes(duration_mins);

        let location = appt.Location().map(|s| s.to_string()).unwrap_or_default();
        let details = appt.Details().map(|s| s.to_string()).unwrap_or_default();
        let join_url = extract_meeting_url(&location).or_else(|| extract_meeting_url(&details));
        let local_id = appt
            .LocalId()
            .map(|s| s.to_string())
            .unwrap_or_else(|_| format!("{}-{}", start_local.timestamp(), subject));

        out.push(CalendarEventItem {
            id: format!("winrt-{}", local_id),
            title: subject.clone(),
            date: start_local.format("%Y-%m-%d").to_string(),
            start_time: start_local.format("%H:%M").to_string(),
            end_time: end_local.format("%H:%M").to_string(),
            category: infer_category(&subject),
            join_url,
            source: "windows".to_string(),
            status: "pending".to_string(),
        });
    }

    out
}

pub async fn get_month_payload(db: &Database, year: i32, month: u32) -> CalendarMonthPayload {
    let month_prefix = format!("{:04}-{:02}-", year, month);
    let mut events: Vec<CalendarEventItem> = load_local_events(db)
        .into_iter()
        .filter(|e| e.date.starts_with(&month_prefix))
        .collect();

    // Windows local appointments (blocking WinRT call)
    let winrt_events = tauri::async_runtime::spawn_blocking(move || {
        fetch_winrt_appointments(year, month)
    })
    .await
    .unwrap_or_default();
    events.extend(winrt_events);

    // Optional ICS feed
    let ics_url = db
        .get_state(ICS_URL_KV_KEY)
        .ok()
        .flatten()
        .unwrap_or_default()
        .trim()
        .to_string();

    if !ics_url.is_empty() {
        let mut parsed_ics: Option<Vec<CalendarEventItem>> = None;
        if let Ok(client) = reqwest::Client::builder()
            .timeout(Duration::from_secs(6))
            .build()
        {
            if let Ok(resp) = client.get(&ics_url).send().await {
                if let Ok(body) = resp.text().await {
                    let list = parse_ics_feed(&body);
                    if let Ok(json) = serde_json::to_string(&list) {
                        let _ = db.set_state(ICS_CACHE_KV_KEY, &json);
                    }
                    parsed_ics = Some(list);
                }
            }
        }

        let ics_list = parsed_ics.unwrap_or_else(|| {
            db.get_state(ICS_CACHE_KV_KEY)
                .ok()
                .flatten()
                .and_then(|raw| serde_json::from_str::<Vec<CalendarEventItem>>(&raw).ok())
                .unwrap_or_default()
        });

        events.extend(
            ics_list
                .into_iter()
                .filter(|e| e.date.starts_with(&month_prefix)),
        );
    }

    events.sort_by(|a, b| {
        a.date
            .cmp(&b.date)
            .then_with(|| a.start_time.cmp(&b.start_time))
    });

    CalendarMonthPayload {
        year,
        month,
        ics_url,
        events,
    }
}

pub fn create_local_event(
    db: &Database,
    title: String,
    date: String,
    start_time: String,
    end_time: String,
    category: String,
    join_url: Option<String>,
) -> Result<CalendarEventItem, String> {
    let clean_title = title.trim().to_string();
    if clean_title.is_empty() {
        return Err("Event title cannot be empty".into());
    }
    NaiveDate::parse_from_str(date.trim(), "%Y-%m-%d")
        .map_err(|_| "Invalid date format (expected YYYY-MM-DD)".to_string())?;
    NaiveTime::parse_from_str(start_time.trim(), "%H:%M")
        .map_err(|_| "Invalid start time (expected HH:MM)".to_string())?;

    let mut events = load_local_events(db);
    let item = CalendarEventItem {
        id: format!("local-{}", Local::now().timestamp_millis()),
        title: clean_title,
        date: date.trim().to_string(),
        start_time: start_time.trim().to_string(),
        end_time: if end_time.trim().is_empty() {
            start_time.trim().to_string()
        } else {
            end_time.trim().to_string()
        },
        category: if category.trim().is_empty() {
            "meeting".to_string()
        } else {
            category.trim().to_string()
        },
        join_url: join_url
            .map(|u| u.trim().to_string())
            .filter(|u| !u.is_empty()),
        source: "local".to_string(),
        status: "pending".to_string(),
    };
    events.push(item.clone());
    save_local_events(db, &events)?;
    Ok(item)
}

pub fn update_local_event(
    db: &Database,
    id: &str,
    status: Option<String>,
    date: Option<String>,
) -> Result<(), String> {
    if let Some(ref d) = date {
        NaiveDate::parse_from_str(d.trim(), "%Y-%m-%d")
            .map_err(|_| "Invalid date format (expected YYYY-MM-DD)".to_string())?;
    }
    let mut events = load_local_events(db);
    let mut found = false;
    for ev in &mut events {
        if ev.id == id {
            if let Some(ref s) = status {
                let clean = s.trim();
                if matches!(clean, "pending" | "in_progress" | "done") {
                    ev.status = clean.to_string();
                }
            }
            if let Some(ref d) = date {
                ev.date = d.trim().to_string();
            }
            found = true;
            break;
        }
    }
    if !found {
        return Err("Event not found".into());
    }
    save_local_events(db, &events)
}

pub fn delete_local_event(db: &Database, id: &str) -> Result<(), String> {
    let mut events = load_local_events(db);
    events.retain(|e| e.id != id);
    save_local_events(db, &events)
}

pub fn save_ics_url(db: &Database, url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    db.set_state(ICS_URL_KV_KEY, trimmed)?;
    if trimmed.is_empty() {
        let _ = db.set_state(ICS_CACHE_KV_KEY, "[]");
    }
    Ok(())
}

pub fn import_ics_text(db: &Database, ics_text: &str) -> Result<usize, String> {
    let parsed = parse_ics_feed(ics_text);
    if parsed.is_empty() {
        return Ok(0);
    }
    let mut existing = load_local_events(db);
    let mut added = 0usize;
    for mut item in parsed {
        item.source = "local".to_string();
        if !existing.iter().any(|e| e.id == item.id) {
            existing.push(item);
            added += 1;
        }
    }
    save_local_events(db, &existing)?;
    Ok(added)
}

pub fn current_year_month() -> (i32, u32) {
    let now = Local::now();
    (now.year(), now.month())
}
