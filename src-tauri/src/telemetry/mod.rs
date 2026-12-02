pub mod ai_router;
pub mod calendar;
pub mod currency;
pub mod gmail;
pub mod hardware;
pub mod indexer;
pub mod markets;
pub mod media;
pub mod notifications;
pub mod screentime;
pub mod social;
pub mod storage;
pub mod systray;
pub mod volume;
pub mod weather;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct VolumeState {
    pub percent: u32,
    pub muted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MediaState {
    pub has_session: bool,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub is_playing: bool,
    pub app_id: String,
    pub thumbnail_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NotificationItem {
    pub id: u32,
    pub app_name: String,
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NotificationsPayload {
    pub access_granted: bool,
    pub items: Vec<NotificationItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetworkItem {
    pub ssid: String,
    pub signal_quality: u32,
    pub connected: bool,
    pub secured: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BluetoothDeviceItem {
    pub name: String,
    pub address: String,
    pub connected: bool,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct HardwareState {
    pub wifi_enabled: bool,
    pub wifi_ssid: String,
    pub bluetooth_enabled: bool,
    pub mic_muted: bool,
    pub keep_awake: bool,
    pub desktop_icons_visible: bool,
    pub dnd_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub letter: String,
    pub label: String,
    pub total_gb: f64,
    pub used_gb: f64,
    pub free_gb: f64,
    pub percent_used: f64,
    pub is_low: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SysTrayItem {
    pub id: String,
    pub tooltip: String,
    pub hwnd: isize,
    pub uid: u32,
    pub callback_message: u32,
    pub icon_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherCityOption {
    pub name: String,
    pub country: String,
    pub admin1: String,
    pub latitude: f64,
    pub longitude: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherPayload {
    pub city: String,
    pub temperature_c: i32,
    pub condition: String,
    pub icon_kind: String,
    pub humidity: u32,
    pub wind_kmh: u32,
    pub is_cached: bool,
}

fn default_event_status() -> String {
    "pending".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarEventItem {
    pub id: String,
    pub title: String,
    pub date: String,
    pub start_time: String,
    pub end_time: String,
    pub category: String,
    pub join_url: Option<String>,
    pub source: String,
    #[serde(default = "default_event_status")]
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarMonthPayload {
    pub year: i32,
    pub month: u32,
    pub ics_url: String,
    pub events: Vec<CalendarEventItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SocialAccountConfig {
    pub platform: String,
    pub handle: String,
    pub pinned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SocialAccountItem {
    pub platform: String,
    pub handle: String,
    pub followers: u64,
    pub delta_24h: i64,
    pub pinned: bool,
    pub is_live: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SocialCountersPayload {
    pub youtube_api_key_set: bool,
    pub is_cached: bool,
    pub accounts: Vec<SocialAccountItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketAssetItem {
    pub symbol: String,
    pub name: String,
    pub kind: String,
    pub price: f64,
    pub change_pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketsPayload {
    pub is_cached: bool,
    pub crypto_ids: Vec<String>,
    pub stock_symbols: Vec<String>,
    pub items: Vec<MarketAssetItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GmailMessageItem {
    pub id: String,
    pub sender: String,
    pub subject: String,
    pub snippet: String,
    pub date: String,
    pub is_unread: bool,
    pub is_starred: bool,
    pub open_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GmailInboxPayload {
    pub connected: bool,
    pub email: String,
    pub unread_count: u32,
    pub is_cached: bool,
    pub tab: String,
    pub messages: Vec<GmailMessageItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrencyRatesPayload {
    pub base: String,
    pub updated_at: String,
    pub is_cached: bool,
    pub rates: std::collections::HashMap<String, f64>,
}
