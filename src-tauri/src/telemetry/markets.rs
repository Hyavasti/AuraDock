use crate::db::store::Database;
use crate::telemetry::{MarketAssetItem, MarketsPayload};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::Duration;

const MARKETS_WL_KEY: &str = "auradock_markets_watchlist_v1";
const MARKETS_CACHE_KEY: &str = "auradock_markets_cache_v1";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MarketsWatchlist {
    crypto: Vec<String>,
    stocks: Vec<String>,
}

#[derive(Deserialize)]
struct CoinGeckoPrice {
    usd: Option<f64>,
    usd_24h_change: Option<f64>,
}

#[derive(Deserialize)]
struct YahooMeta {
    #[serde(rename = "regularMarketPrice")]
    regular_market_price: Option<f64>,
    #[serde(rename = "chartPreviousClose")]
    chart_previous_close: Option<f64>,
}

#[derive(Deserialize)]
struct YahooResult {
    meta: Option<YahooMeta>,
}

#[derive(Deserialize)]
struct YahooChart {
    result: Option<Vec<YahooResult>>,
}

#[derive(Deserialize)]
struct YahooResp {
    chart: Option<YahooChart>,
}

fn default_watchlist() -> MarketsWatchlist {
    MarketsWatchlist {
        crypto: vec!["bitcoin".into(), "ethereum".into(), "solana".into()],
        stocks: vec!["NVDA".into(), "AAPL".into(), "MSFT".into()],
    }
}

fn load_watchlist(db: &Database) -> MarketsWatchlist {
    db.get_state(MARKETS_WL_KEY)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<MarketsWatchlist>(&raw).ok())
        .filter(|w| !w.crypto.is_empty() || !w.stocks.is_empty())
        .unwrap_or_else(default_watchlist)
}

fn crypto_symbol_for_id(id: &str) -> String {
    match id.to_ascii_lowercase().as_str() {
        "bitcoin" => "BTC".to_string(),
        "ethereum" => "ETH".to_string(),
        "solana" => "SOL".to_string(),
        "dogecoin" => "DOGE".to_string(),
        "cardano" => "ADA".to_string(),
        "ripple" => "XRP".to_string(),
        other => other.chars().take(5).collect::<String>().to_ascii_uppercase(),
    }
}

pub async fn get_markets_payload(db: &Database) -> MarketsPayload {
    let wl = load_watchlist(db);
    let mut items: Vec<MarketAssetItem> = Vec::new();
    let mut fetched_any = false;

    if let Ok(client) = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .user_agent("AuraDock/0.2")
        .build()
    {
        // 1. Fetch Crypto from CoinGecko
        if !wl.crypto.is_empty() {
            let ids = wl.crypto.join(",");
            if let Ok(resp) = client
                .get("https://api.coingecko.com/api/v3/simple/price")
                .query(&[
                    ("ids", ids.as_str()),
                    ("vs_currencies", "usd"),
                    ("include_24hr_change", "true"),
                ])
                .send()
                .await
            {
                if let Ok(map) = resp.json::<HashMap<String, CoinGeckoPrice>>().await {
                    for id in &wl.crypto {
                        if let Some(entry) = map.get(id) {
                            if let Some(price) = entry.usd {
                                fetched_any = true;
                                items.push(MarketAssetItem {
                                    symbol: crypto_symbol_for_id(id),
                                    name: id.clone(),
                                    kind: "crypto".to_string(),
                                    price,
                                    change_pct: entry.usd_24h_change.unwrap_or(0.0),
                                });
                            }
                        }
                    }
                }
            }
        }

        // 2. Fetch Stocks from Yahoo Finance public chart endpoint
        for sym in &wl.stocks {
            let clean_sym = sym.trim().to_ascii_uppercase();
            if clean_sym.is_empty() {
                continue;
            }
            let url = format!(
                "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1d&range=1d",
                clean_sym
            );
            if let Ok(resp) = client.get(&url).send().await {
                if let Ok(parsed) = resp.json::<YahooResp>().await {
                    if let Some(meta) = parsed
                        .chart
                        .and_then(|c| c.result)
                        .and_then(|r| r.into_iter().next())
                        .and_then(|r| r.meta)
                    {
                        if let Some(price) = meta.regular_market_price {
                            fetched_any = true;
                            let prev = meta.chart_previous_close.unwrap_or(price);
                            let change_pct = if prev > 0.0 {
                                ((price - prev) / prev) * 100.0
                            } else {
                                0.0
                            };
                            items.push(MarketAssetItem {
                                symbol: clean_sym.clone(),
                                name: clean_sym,
                                kind: "stock".to_string(),
                                price,
                                change_pct,
                            });
                        }
                    }
                }
            }
        }
    }

    if fetched_any && !items.is_empty() {
        let payload = MarketsPayload {
            is_cached: false,
            crypto_ids: wl.crypto,
            stock_symbols: wl.stocks,
            items,
        };
        if let Ok(json) = serde_json::to_string(&payload) {
            let _ = db.set_state(MARKETS_CACHE_KEY, &json);
        }
        return payload;
    }

    if let Ok(Some(cached)) = db.get_state(MARKETS_CACHE_KEY) {
        if let Ok(mut parsed) = serde_json::from_str::<MarketsPayload>(&cached) {
            parsed.is_cached = true;
            parsed.crypto_ids = wl.crypto;
            parsed.stock_symbols = wl.stocks;
            return parsed;
        }
    }

    MarketsPayload {
        is_cached: true,
        crypto_ids: wl.crypto,
        stock_symbols: wl.stocks,
        items: vec![
            MarketAssetItem {
                symbol: "BTC".into(),
                name: "bitcoin".into(),
                kind: "crypto".into(),
                price: 96420.0,
                change_pct: 2.4,
            },
            MarketAssetItem {
                symbol: "ETH".into(),
                name: "ethereum".into(),
                kind: "crypto".into(),
                price: 3640.0,
                change_pct: 1.8,
            },
            MarketAssetItem {
                symbol: "NVDA".into(),
                name: "NVDA".into(),
                kind: "stock".into(),
                price: 142.10,
                change_pct: 1.5,
            },
        ],
    }
}

pub fn save_watchlist(
    db: &Database,
    crypto_ids: Vec<String>,
    stock_symbols: Vec<String>,
) -> Result<(), String> {
    let clean_crypto: Vec<String> = crypto_ids
        .into_iter()
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .collect();
    let clean_stocks: Vec<String> = stock_symbols
        .into_iter()
        .map(|s| s.trim().to_ascii_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    let wl = MarketsWatchlist {
        crypto: clean_crypto,
        stocks: clean_stocks,
    };
    let json = serde_json::to_string(&wl).map_err(|e| e.to_string())?;
    db.set_state(MARKETS_WL_KEY, &json)
}
