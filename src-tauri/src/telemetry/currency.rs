use crate::db::store::Database;
use crate::telemetry::CurrencyRatesPayload;
use std::collections::HashMap;

const CACHE_KEY: &str = "fx_rates_usd_v1";

fn default_fallback_rates() -> HashMap<String, f64> {
    HashMap::from([
        ("USD".into(), 1.0),
        ("PHP".into(), 58.45),
        ("EUR".into(), 0.92),
        ("GBP".into(), 0.79),
        ("JPY".into(), 153.20),
        ("SGD".into(), 1.34),
        ("AUD".into(), 1.52),
        ("CAD".into(), 1.39),
        ("KRW".into(), 1395.0),
        ("INR".into(), 84.40),
    ])
}

pub async fn fetch_fx_rates(db: &Database) -> CurrencyRatesPayload {
    let url = "https://open.er-api.com/v6/latest/USD";
    if let Ok(resp) = reqwest::get(url).await {
        if let Ok(json) = resp.json::<serde_json::Value>().await {
            if let Some(rates_obj) = json.get("rates").and_then(|v| v.as_object()) {
                let mut rates = HashMap::new();
                for (k, v) in rates_obj {
                    if let Some(num) = v.as_f64() {
                        rates.insert(k.clone(), num);
                    }
                }
                if !rates.is_empty() {
                    let payload = CurrencyRatesPayload {
                        base: "USD".into(),
                        updated_at: chrono::Local::now().format("%H:%M").to_string(),
                        is_cached: false,
                        rates,
                    };
                    if let Ok(serialized) = serde_json::to_string(&payload) {
                        let _ = db.set_state(CACHE_KEY, &serialized);
                    }
                    return payload;
                }
            }
        }
    }

    if let Ok(Some(cached_str)) = db.get_state(CACHE_KEY) {
        if let Ok(mut cached) = serde_json::from_str::<CurrencyRatesPayload>(&cached_str) {
            cached.is_cached = true;
            return cached;
        }
    }

    CurrencyRatesPayload {
        base: "USD".into(),
        updated_at: "Offline".into(),
        is_cached: true,
        rates: default_fallback_rates(),
    }
}