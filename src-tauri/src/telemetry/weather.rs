use crate::db::store::Database;
use crate::telemetry::{WeatherCityOption, WeatherPayload};
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Deserialize)]
struct IpLocationResp {
    city: Option<String>,
    lat: Option<f64>,
    lon: Option<f64>,
}

#[derive(Deserialize)]
struct OpenMeteoCurrent {
    temperature_2m: f64,
    relative_humidity_2m: Option<f64>,
    weather_code: u32,
    wind_speed_10m: Option<f64>,
}

#[derive(Deserialize)]
struct OpenMeteoResp {
    current: OpenMeteoCurrent,
}

#[derive(Deserialize)]
struct GeocodingResult {
    name: String,
    country: Option<String>,
    admin1: Option<String>,
    latitude: f64,
    longitude: f64,
}

#[derive(Deserialize)]
struct GeocodingResp {
    results: Option<Vec<GeocodingResult>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SavedCity {
    name: String,
    lat: f64,
    lon: f64,
}

fn describe_wmo_code(code: u32) -> (&'static str, &'static str) {
    match code {
        0 => ("Clear", "sun"),
        1 | 2 => ("Partly Cloudy", "cloud-sun"),
        3 => ("Overcast", "cloud"),
        45 | 48 => ("Foggy", "cloud"),
        51 | 53 | 55 | 56 | 57 => ("Drizzle", "rain"),
        61 | 63 | 65 | 66 | 67 | 80 | 81 | 82 => ("Rain", "rain"),
        71 | 73 | 75 | 77 | 85 | 86 => ("Snow", "snow"),
        95 | 96 | 99 => ("Thunderstorm", "storm"),
        _ => ("Cloudy", "cloud"),
    }
}

#[derive(Deserialize)]
struct NominatimResult {
    lat: String,
    lon: String,
    display_name: Option<String>,
    name: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct PsgcCity {
    name: String,
    #[serde(rename = "isCity")]
    is_city: Option<bool>,
}

static PSGC_CITIES_CACHE: std::sync::OnceLock<tokio::sync::Mutex<Vec<PsgcCity>>> =
    std::sync::OnceLock::new();

fn psgc_cache() -> &'static tokio::sync::Mutex<Vec<PsgcCity>> {
    PSGC_CITIES_CACHE.get_or_init(|| tokio::sync::Mutex::new(Vec::new()))
}

async fn get_psgc_cities(client: &reqwest::Client) -> Vec<PsgcCity> {
    {
        let guard = psgc_cache().lock().await;
        if !guard.is_empty() {
            return guard.clone();
        }
    }

    let Ok(resp) = client
        .get("https://psgc.gitlab.io/api/cities-municipalities.json")
        .send()
        .await
    else {
        return Vec::new();
    };

    let Ok(list) = resp.json::<Vec<PsgcCity>>().await else {
        return Vec::new();
    };

    let mut guard = psgc_cache().lock().await;
    *guard = list.clone();
    list
}

async fn geocode_nominatim(client: &reqwest::Client, query: &str) -> Vec<WeatherCityOption> {
    let Ok(resp) = client
        .get("https://nominatim.openstreetmap.org/search")
        .header("User-Agent", "AuraDock/0.2 (Windows Desktop Shell)")
        .query(&[("q", query), ("format", "json"), ("limit", "5")])
        .send()
        .await
    else {
        return Vec::new();
    };

    let Ok(items) = resp.json::<Vec<NominatimResult>>().await else {
        return Vec::new();
    };

    items
        .into_iter()
        .filter_map(|item| {
            let lat = item.lat.parse::<f64>().ok()?;
            let lon = item.lon.parse::<f64>().ok()?;
            let display = item.display_name.unwrap_or_default();
            let parts: Vec<&str> = display.split(',').map(|s| s.trim()).collect();
            let name = item
                .name
                .filter(|n| !n.is_empty())
                .or_else(|| parts.first().map(|s| (*s).to_string()))
                .unwrap_or_else(|| query.to_string());
            let country = parts.last().map(|s| (*s).to_string()).unwrap_or_default();
            let admin1 = parts
                .get(1)
                .filter(|s| **s != country)
                .map(|s| (*s).to_string())
                .unwrap_or_default();
            Some(WeatherCityOption {
                name,
                country,
                admin1,
                latitude: lat,
                longitude: lon,
            })
        })
        .collect()
}

pub async fn search_cities(query: &str) -> Vec<WeatherCityOption> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }

    let Ok(client) = reqwest::Client::builder()
        .timeout(Duration::from_secs(7))
        .build()
    else {
        return Vec::new();
    };

    let mut results: Vec<WeatherCityOption> = Vec::new();

    if let Ok(resp) = client
        .get("https://geocoding-api.open-meteo.com/v1/search")
        .query(&[
            ("name", trimmed),
            ("count", "6"),
            ("language", "en"),
            ("format", "json"),
        ])
        .send()
        .await
    {
        if let Ok(parsed) = resp.json::<GeocodingResp>().await {
            for r in parsed.results.unwrap_or_default() {
                results.push(WeatherCityOption {
                    name: r.name,
                    country: r.country.unwrap_or_default(),
                    admin1: r.admin1.unwrap_or_default(),
                    latitude: r.latitude,
                    longitude: r.longitude,
                });
            }
        }
    }

    // PSGC (Philippine Standard Geographic Code) matching + Nominatim coordinate resolution
    if results.is_empty() {
        let q_lower = trimmed.to_lowercase();
        let psgc = get_psgc_cities(&client).await;
        let matched: Vec<PsgcCity> = psgc
            .into_iter()
            .filter(|c| c.name.to_lowercase().contains(&q_lower))
            .take(3)
            .collect();

        for place in matched {
            let clean_name = place
                .name
                .strip_prefix("City of ")
                .unwrap_or(&place.name)
                .to_string();
            let query_ph = format!("{}, Philippines", clean_name);
            let nom = geocode_nominatim(&client, &query_ph).await;
            if let Some(mut first) = nom.into_iter().next() {
                first.name = clean_name;
                if first.country.is_empty() {
                    first.country = "Philippines".to_string();
                }
                if first.admin1.is_empty() && place.is_city.unwrap_or(false) {
                    first.admin1 = "PSGC City".to_string();
                }
                results.push(first);
            }
        }
    }

    // General Nominatim fallback for any query that Open-Meteo & PSGC didn't catch
    if results.is_empty() {
        results = geocode_nominatim(&client, trimmed).await;
    }

    results
}

pub async fn fetch_weather(
    db: &Database,
    override_city: Option<(String, f64, f64)>,
) -> WeatherPayload {
    if let Some((name, lat, lon)) = override_city {
        let saved = SavedCity { name, lat, lon };
        if let Ok(json) = serde_json::to_string(&saved) {
            let _ = db.set_state("weather_selected_city_v1", &json);
        }
    }

    let saved_city: Option<SavedCity> = db
        .get_state("weather_selected_city_v1")
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str(&raw).ok());

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .build();

    if let Ok(client) = client {
        let (city, lat, lon) = if let Some(saved) = saved_city {
            (saved.name, saved.lat, saved.lon)
        } else {
            let mut auto_city = "Local".to_string();
            let mut auto_lat = 14.5995_f64;
            let mut auto_lon = 120.9842_f64;

            if let Ok(resp) = client
                .get("http://ip-api.com/json/?fields=city,lat,lon")
                .send()
                .await
            {
                if let Ok(loc) = resp.json::<IpLocationResp>().await {
                    if let Some(c) = loc.city {
                        if !c.is_empty() {
                            auto_city = c;
                        }
                    }
                    if let (Some(la), Some(lo)) = (loc.lat, loc.lon) {
                        auto_lat = la;
                        auto_lon = lo;
                    }
                }
            }
            (auto_city, auto_lat, auto_lon)
        };

        let url = format!(
            "https://api.open-meteo.com/v1/forecast?latitude={}&longitude={}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m",
            lat, lon
        );

        if let Ok(resp) = client.get(&url).send().await {
            if let Ok(meteo) = resp.json::<OpenMeteoResp>().await {
                let (condition, icon_kind) = describe_wmo_code(meteo.current.weather_code);
                let payload = WeatherPayload {
                    city,
                    temperature_c: meteo.current.temperature_2m.round() as i32,
                    condition: condition.to_string(),
                    icon_kind: icon_kind.to_string(),
                    humidity: meteo.current.relative_humidity_2m.unwrap_or(0.0).round() as u32,
                    wind_kmh: meteo.current.wind_speed_10m.unwrap_or(0.0).round() as u32,
                    is_cached: false,
                };
                if let Ok(json) = serde_json::to_string(&payload) {
                    let _ = db.set_state("weather_cache_v1", &json);
                }
                return payload;
            }
        }
    }

    if let Ok(Some(cached)) = db.get_state("weather_cache_v1") {
        if let Ok(mut parsed) = serde_json::from_str::<WeatherPayload>(&cached) {
            parsed.is_cached = true;
            return parsed;
        }
    }

    WeatherPayload {
        city: "Offline".to_string(),
        temperature_c: 26,
        condition: "Clear".to_string(),
        icon_kind: "sun".to_string(),
        humidity: 60,
        wind_kmh: 8,
        is_cached: true,
    }
}
