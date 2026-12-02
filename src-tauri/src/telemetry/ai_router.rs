use crate::db::store::Database;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;

const AI_CONFIG_KV_KEY: &str = "auradock_ai_config_v1";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredAiConfig {
    pub provider: String, // "openai" | "gemini" | "ollama"
    pub api_key: String,
    pub model: String,
    pub endpoint: String,
}

impl Default for StoredAiConfig {
    fn default() -> Self {
        Self {
            provider: "ollama".to_string(),
            api_key: String::new(),
            model: "llama3.2".to_string(),
            endpoint: "http://localhost:11434/api/chat".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfigPublic {
    pub provider: String,
    pub api_key_set: bool,
    pub model: String,
    pub endpoint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiIntentResult {
    pub tool: String, // "update_dock_settings" | "toggle_hardware" | "manage_widgets" | "system_action"
    pub summary: String,
    pub params: Value,
    pub provider_used: String,
}

pub fn load_ai_config(db: &Database) -> StoredAiConfig {
    db.get_state(AI_CONFIG_KV_KEY)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<StoredAiConfig>(&raw).ok())
        .unwrap_or_default()
}

pub fn get_ai_config_public(db: &Database) -> AiConfigPublic {
    let cfg = load_ai_config(db);
    AiConfigPublic {
        provider: cfg.provider,
        api_key_set: !cfg.api_key.trim().is_empty(),
        model: cfg.model,
        endpoint: cfg.endpoint,
    }
}

pub fn save_ai_config(
    db: &Database,
    provider: String,
    api_key: Option<String>,
    model: String,
    endpoint: String,
) -> Result<AiConfigPublic, String> {
    let mut cfg = load_ai_config(db);
    cfg.provider = provider.trim().to_ascii_lowercase();
    if let Some(k) = api_key {
        let trimmed = k.trim();
        if !trimmed.is_empty() {
            cfg.api_key = trimmed.to_string();
        }
    }
    if !model.trim().is_empty() {
        cfg.model = model.trim().to_string();
    }
    if !endpoint.trim().is_empty() {
        cfg.endpoint = endpoint.trim().to_string();
    }
    let json = serde_json::to_string(&cfg).map_err(|e| e.to_string())?;
    db.set_state(AI_CONFIG_KV_KEY, &json)?;
    Ok(get_ai_config_public(db))
}

const SYSTEM_PROMPT: &str = r#"You are AuraDock's Windows desktop command router.
Convert the user's natural language request into ONE strict JSON object with this exact shape:
{"tool":"<tool_name>","summary":"<short confirmation>","params":{...}}

Allowed tools and params ONLY:
1. "update_dock_settings": {"cornerRadius": number (0..32), "dockScale": number (75..135), "edgeOffset": number (0..40), "position": "bottom"|"bottom-left"|"bottom-right"|"top"|"left"|"right", "autoHide": boolean, "accentHue": number (0..360)}
2. "toggle_hardware": {"target": "wifi"|"bluetooth"|"dnd"|"mic_mute"|"keep_awake"|"desktop_icons"|"volume", "enabled": boolean (optional), "percent": number (0..100, for volume)}
3. "manage_widgets": {"id": "weather"|"currency"|"screentime"|"storage"|"systray"|"media"|"toggles"|"volume"|"notifications"|"start"|"calendar"|"gmail"|"tiktok"|"facebook"|"instagram"|"youtube"|"twitch"|"markets", "enabled": boolean, "size": "compact"|"standard"|"wide" (optional)}
4. "system_action": {"action": "sleep"|"restart"|"shutdown"|"launch_app", "target": string (app name if launch_app)}

Respond with raw JSON only, no markdown fences."#;

fn extract_json_object(raw: &str) -> Result<Value, String> {
    let trimmed = raw
        .trim()
        .trim_start_matches("```json")
        .trim_start_matches("```")
        .trim_end_matches("```")
        .trim();
    if let Ok(v) = serde_json::from_str::<Value>(trimmed) {
        return Ok(v);
    }
    if let (Some(start), Some(end)) = (trimmed.find('{'), trimmed.rfind('}')) {
        if end > start {
            return serde_json::from_str::<Value>(&trimmed[start..=end])
                .map_err(|e| format!("Invalid AI JSON: {e}"));
        }
    }
    Err("AI response did not contain valid JSON".into())
}

fn validate_intent(val: Value, provider_used: &str) -> Result<AiIntentResult, String> {
    let tool = val
        .get("tool")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string();
    const ALLOWED: &[&str] = &[
        "update_dock_settings",
        "toggle_hardware",
        "manage_widgets",
        "system_action",
    ];
    if !ALLOWED.contains(&tool.as_str()) {
        return Err(format!("Unsupported AI tool: {tool}"));
    }
    let summary = val
        .get("summary")
        .and_then(|v| v.as_str())
        .unwrap_or("Execute AuraDock action")
        .to_string();
    let params = val.get("params").cloned().unwrap_or_else(|| json!({}));
    Ok(AiIntentResult {
        tool,
        summary,
        params,
        provider_used: provider_used.to_string(),
    })
}

async fn call_openai(client: &reqwest::Client, cfg: &StoredAiConfig, prompt: &str) -> Result<AiIntentResult, String> {
    let endpoint = if cfg.endpoint.trim().is_empty() || cfg.endpoint.contains("11434") {
        "https://api.openai.com/v1/chat/completions"
    } else {
        cfg.endpoint.trim()
    };
    let model = if cfg.model.trim().is_empty() {
        "gpt-4o-mini"
    } else {
        cfg.model.trim()
    };
    let body = json!({
        "model": model,
        "response_format": { "type": "json_object" },
        "messages": [
            { "role": "system", "content": SYSTEM_PROMPT },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.1
    });
    let resp = client
        .post(endpoint)
        .bearer_auth(cfg.api_key.trim())
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("OpenAI request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("OpenAI HTTP {}", resp.status()));
    }
    let payload: Value = resp.json().await.map_err(|e| e.to_string())?;
    let content = payload["choices"][0]["message"]["content"]
        .as_str()
        .ok_or_else(|| "Empty OpenAI response".to_string())?;
    validate_intent(extract_json_object(content)?, "openai")
}

async fn call_gemini(client: &reqwest::Client, cfg: &StoredAiConfig, prompt: &str) -> Result<AiIntentResult, String> {
    let model = if cfg.model.trim().is_empty() || cfg.model == "llama3.2" {
        "gemini-2.5-flash"
    } else {
        cfg.model.trim()
    };
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
        model,
        cfg.api_key.trim()
    );
    let body = json!({
        "contents": [{ "parts": [{ "text": format!("{SYSTEM_PROMPT}\n\nUser request: {prompt}") }] }],
        "generationConfig": { "responseMimeType": "application/json", "temperature": 0.1 }
    });
    let resp = client
        .post(&url)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Gemini request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Gemini HTTP {}", resp.status()));
    }
    let payload: Value = resp.json().await.map_err(|e| e.to_string())?;
    let content = payload["candidates"][0]["content"]["parts"][0]["text"]
        .as_str()
        .ok_or_else(|| "Empty Gemini response".to_string())?;
    validate_intent(extract_json_object(content)?, "gemini")
}

async fn call_ollama(client: &reqwest::Client, cfg: &StoredAiConfig, prompt: &str) -> Result<AiIntentResult, String> {
    let endpoint = if cfg.endpoint.trim().is_empty() || !cfg.endpoint.contains("http") {
        "http://localhost:11434/api/chat"
    } else {
        cfg.endpoint.trim()
    };
    let model = if cfg.model.trim().is_empty() {
        "llama3.2"
    } else {
        cfg.model.trim()
    };
    let body = json!({
        "model": model,
        "format": "json",
        "stream": false,
        "messages": [
            { "role": "system", "content": SYSTEM_PROMPT },
            { "role": "user", "content": prompt }
        ]
    });
    let resp = client
        .post(endpoint)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Local Ollama unreachable ({e})"))?;
    if !resp.status().is_success() {
        return Err(format!("Ollama HTTP {}", resp.status()));
    }
    let payload: Value = resp.json().await.map_err(|e| e.to_string())?;
    let content = payload["message"]["content"]
        .as_str()
        .ok_or_else(|| "Empty Ollama response".to_string())?;
    validate_intent(extract_json_object(content)?, "ollama")
}

pub async fn parse_ai_intent(db: &Database, prompt: &str) -> Result<AiIntentResult, String> {
    let clean = prompt.trim();
    if clean.is_empty() {
        return Err("Prompt cannot be empty".into());
    }
    let cfg = load_ai_config(db);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|e| e.to_string())?;

    if !cfg.api_key.trim().is_empty() {
        let primary = match cfg.provider.as_str() {
            "gemini" => call_gemini(&client, &cfg, clean).await,
            "openai" => call_openai(&client, &cfg, clean).await,
            _ => call_ollama(&client, &cfg, clean).await,
        };
        if primary.is_ok() {
            return primary;
        }
    }

    call_ollama(&client, &cfg, clean).await.map_err(|ollama_err| {
        if cfg.api_key.trim().is_empty() {
            format!("No AI API key configured and {ollama_err}. Add an OpenAI/Gemini key in License & AI Settings or start Ollama.")
        } else {
            format!("Configured AI provider failed and fallback failed: {ollama_err}")
        }
    })
}
