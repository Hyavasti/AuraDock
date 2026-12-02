use crate::db::store::Database;
use crate::telemetry::{GmailInboxPayload, GmailMessageItem};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const GMAIL_AUTH_KEY: &str = "auradock_gmail_auth_v1";
const GMAIL_CACHE_KEY: &str = "auradock_gmail_cache_v1";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct GmailAuthState {
    client_id: String,
    client_secret: String,
    email: String,
    access_token: String,
    refresh_token: String,
    expires_at_unix: u64,
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: Option<String>,
    refresh_token: Option<String>,
    expires_in: Option<u64>,
    error: Option<String>,
    error_description: Option<String>,
}

#[derive(Deserialize)]
struct GmailProfileResp {
    #[serde(rename = "emailAddress")]
    email_address: Option<String>,
}

#[derive(Deserialize)]
struct GmailListItem {
    id: String,
}

#[derive(Deserialize)]
struct GmailListResp {
    messages: Option<Vec<GmailListItem>>,
    #[serde(rename = "resultSizeEstimate")]
    result_size_estimate: Option<u32>,
}

#[derive(Deserialize)]
struct GmailHeader {
    name: String,
    value: String,
}

#[derive(Deserialize)]
struct GmailPayload {
    headers: Option<Vec<GmailHeader>>,
}

#[derive(Deserialize)]
struct GmailMessageDetail {
    id: String,
    snippet: Option<String>,
    #[serde(rename = "labelIds")]
    label_ids: Option<Vec<String>>,
    payload: Option<GmailPayload>,
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn load_auth(db: &Database) -> Option<GmailAuthState> {
    db.get_state(GMAIL_AUTH_KEY)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<GmailAuthState>(&raw).ok())
        .filter(|a| !a.access_token.is_empty() || !a.refresh_token.is_empty())
}

fn save_auth(db: &Database, auth: &GmailAuthState) -> Result<(), String> {
    let json = serde_json::to_string(auth).map_err(|e| e.to_string())?;
    db.set_state(GMAIL_AUTH_KEY, &json)
}

fn load_cache_map(db: &Database) -> HashMap<String, GmailInboxPayload> {
    db.get_state(GMAIL_CACHE_KEY)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

fn save_cache_tab(db: &Database, tab: &str, payload: &GmailInboxPayload) {
    let mut map = load_cache_map(db);
    map.insert(tab.to_string(), payload.clone());
    if let Ok(json) = serde_json::to_string(&map) {
        let _ = db.set_state(GMAIL_CACHE_KEY, &json);
    }
}

fn generate_pkce_pair() -> (String, String) {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let pid = std::process::id() as u128;
    let raw = format!("auradock-{}-{}-pkce-verifier-v1", nanos, pid);
    let mut hasher = Sha256::new();
    hasher.update(raw.as_bytes());
    let verifier_bytes = hasher.finalize();
    let verifier = URL_SAFE_NO_PAD.encode(verifier_bytes);

    let mut ch_hasher = Sha256::new();
    ch_hasher.update(verifier.as_bytes());
    let challenge = URL_SAFE_NO_PAD.encode(ch_hasher.finalize());
    (verifier, challenge)
}

fn extract_query_param(request_line: &str, key: &str) -> Option<String> {
    let path = request_line.split_whitespace().nth(1)?;
    let query = path.split_once('?')?.1;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(url_decode(v));
            }
        }
    }
    None
}

fn url_decode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'+' {
            out.push(' ');
            i += 1;
        } else if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(val) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(val as char);
                i += 3;
                continue;
            }
            out.push('%');
            i += 1;
        } else {
            out.push(bytes[i] as char);
            i += 1;
        }
    }
    out
}

fn clean_sender_name(raw: &str) -> String {
    if let Some((name, _)) = raw.split_once('<') {
        let trimmed = name.trim().trim_matches('"');
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    raw.trim().to_string()
}

fn html_decode_basic(s: &str) -> String {
    s.replace("&#39;", "'")
        .replace("&quot;", "\"")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

async fn ensure_valid_token(db: &Database, client: &reqwest::Client) -> Result<GmailAuthState, String> {
    let mut auth = load_auth(db).ok_or_else(|| "Gmail not connected".to_string())?;
    if now_unix() + 60 < auth.expires_at_unix && !auth.access_token.is_empty() {
        return Ok(auth);
    }

    if auth.refresh_token.is_empty() {
        return Err("Gmail session expired. Please reconnect.".into());
    }

    let mut form = vec![
        ("client_id", auth.client_id.as_str()),
        ("refresh_token", auth.refresh_token.as_str()),
        ("grant_type", "refresh_token"),
    ];
    if !auth.client_secret.is_empty() {
        form.push(("client_secret", auth.client_secret.as_str()));
    }

    let resp = client
        .post("https://oauth2.googleapis.com/token")
        .form(&form)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let tok = resp.json::<TokenResponse>().await.map_err(|e| e.to_string())?;
    if let Some(err) = tok.error {
        return Err(tok.error_description.unwrap_or(err));
    }

    if let Some(at) = tok.access_token {
        auth.access_token = at;
        auth.expires_at_unix = now_unix() + tok.expires_in.unwrap_or(3600);
        save_auth(db, &auth)?;
        return Ok(auth);
    }

    Err("Failed refreshing Gmail token".into())
}

pub async fn connect_oauth_pkce(
    db: &Database,
    client_id: String,
    client_secret: Option<String>,
) -> Result<GmailInboxPayload, String> {
    let clean_id = client_id.trim().to_string();
    if clean_id.is_empty() {
        return Err("Google OAuth Client ID is required".into());
    }
    let clean_secret = client_secret.unwrap_or_default().trim().to_string();

    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect_uri = format!("http://127.0.0.1:{}", port);
    let (code_verifier, code_challenge) = generate_pkce_pair();

    let auth_url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fgmail.modify&code_challenge={}&code_challenge_method=S256&access_type=offline&prompt=consent",
        clean_id, redirect_uri, code_challenge
    );

    #[cfg(windows)]
    {
        let _ = crate::win32::launcher::launch_target(&auth_url, &[]);
    }

    let auth_code = tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let _ = listener.set_nonblocking(false);
        let deadline = std::time::Instant::now() + Duration::from_secs(120);
        loop {
            if std::time::Instant::now() > deadline {
                return Err("OAuth sign-in timed out after 120 seconds".into());
            }
            if let Ok((mut stream, _)) = listener.accept() {
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                let mut buf = [0u8; 4096];
                let n = stream.read(&mut buf).unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]);
                let first_line = req.lines().next().unwrap_or("");

                if first_line.contains("favicon.ico") {
                    let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\n\r\n");
                    continue;
                }

                let code = extract_query_param(first_line, "code");
                let err = extract_query_param(first_line, "error");

                let body = if code.is_some() {
                    "<html><body style='font-family:sans-serif;background:#11141a;color:#eef2f7;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div><h2>AuraDock Connected to Gmail</h2><p>You can close this browser tab now.</p></div></body></html>"
                } else {
                    "<html><body style='font-family:sans-serif;background:#11141a;color:#f8b4b4;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div><h2>Gmail Sign-In Cancelled</h2><p>Please retry from AuraDock.</p></div></body></html>"
                };

                let resp_http = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(resp_http.as_bytes());
                let _ = stream.flush();

                if let Some(c) = code {
                    return Ok(c);
                }
                if let Some(e) = err {
                    return Err(format!("OAuth error: {}", e));
                }
            }
        }
    })
    .await
    .map_err(|e| e.to_string())??;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let mut form = vec![
        ("client_id", clean_id.as_str()),
        ("code", auth_code.as_str()),
        ("code_verifier", code_verifier.as_str()),
        ("redirect_uri", redirect_uri.as_str()),
        ("grant_type", "authorization_code"),
    ];
    if !clean_secret.is_empty() {
        form.push(("client_secret", clean_secret.as_str()));
    }

    let tok_resp = client
        .post("https://oauth2.googleapis.com/token")
        .form(&form)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let tok = tok_resp
        .json::<TokenResponse>()
        .await
        .map_err(|e| e.to_string())?;
    if let Some(err) = tok.error {
        return Err(tok.error_description.unwrap_or(err));
    }

    let access_token = tok
        .access_token
        .ok_or_else(|| "No access token returned".to_string())?;
    let refresh_token = tok.refresh_token.unwrap_or_default();

    let mut email = String::new();
    if let Ok(prof) = client
        .get("https://gmail.googleapis.com/gmail/v1/users/me/profile")
        .bearer_auth(&access_token)
        .send()
        .await
    {
        if let Ok(p) = prof.json::<GmailProfileResp>().await {
            email = p.email_address.unwrap_or_default();
        }
    }

    let auth = GmailAuthState {
        client_id: clean_id,
        client_secret: clean_secret,
        email,
        access_token,
        refresh_token,
        expires_at_unix: now_unix() + tok.expires_in.unwrap_or(3600),
    };
    save_auth(db, &auth)?;

    Ok(fetch_inbox(db, "unread").await)
}

pub fn disconnect(db: &Database) -> Result<(), String> {
    db.set_state(GMAIL_AUTH_KEY, "")?;
    db.set_state(GMAIL_CACHE_KEY, "{}")?;
    Ok(())
}

pub async fn fetch_inbox(db: &Database, tab: &str) -> GmailInboxPayload {
    let norm_tab = match tab {
        "all" => "all",
        "starred" => "starred",
        _ => "unread",
    };

    let Some(saved_auth) = load_auth(db) else {
        return GmailInboxPayload {
            connected: false,
            email: String::new(),
            unread_count: 0,
            is_cached: false,
            tab: norm_tab.to_string(),
            messages: Vec::new(),
        };
    };

    if let Ok(client) = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .build()
    {
        if let Ok(auth) = ensure_valid_token(db, &client).await {
            let query = match norm_tab {
                "all" => "in:inbox",
                "starred" => "is:starred",
                _ => "is:unread in:inbox",
            };

            let unread_count = if let Ok(r) = client
                .get("https://gmail.googleapis.com/gmail/v1/users/me/messages")
                .bearer_auth(&auth.access_token)
                .query(&[("q", "is:unread in:inbox"), ("maxResults", "1")])
                .send()
                .await
            {
                r.json::<GmailListResp>()
                    .await
                    .ok()
                    .and_then(|l| l.result_size_estimate)
                    .unwrap_or(0)
            } else {
                0
            };

            if let Ok(list_resp) = client
                .get("https://gmail.googleapis.com/gmail/v1/users/me/messages")
                .bearer_auth(&auth.access_token)
                .query(&[("q", query), ("maxResults", "12")])
                .send()
                .await
            {
                if let Ok(list) = list_resp.json::<GmailListResp>().await {
                    let ids = list.messages.unwrap_or_default();
                    let mut messages = Vec::new();

                    for item in ids {
                        let url = format!(
                            "https://gmail.googleapis.com/gmail/v1/users/me/messages/{}",
                            item.id
                        );
                        if let Ok(msg_resp) = client
                            .get(&url)
                            .bearer_auth(&auth.access_token)
                            .query(&[
                                ("format", "metadata"),
                                ("metadataHeaders", "From"),
                                ("metadataHeaders", "Subject"),
                                ("metadataHeaders", "Date"),
                            ])
                            .send()
                            .await
                        {
                            if let Ok(detail) = msg_resp.json::<GmailMessageDetail>().await {
                                let headers = detail
                                    .payload
                                    .and_then(|p| p.headers)
                                    .unwrap_or_default();
                                let mut sender = "Unknown".to_string();
                                let mut subject = "(No Subject)".to_string();
                                let mut date = String::new();

                                for h in headers {
                                    match h.name.as_str() {
                                        "From" => sender = clean_sender_name(&h.value),
                                        "Subject" => {
                                            if !h.value.trim().is_empty() {
                                                subject = h.value;
                                            }
                                        }
                                        "Date" => date = h.value.chars().take(16).collect(),
                                        _ => {}
                                    }
                                }

                                let labels = detail.label_ids.unwrap_or_default();
                                let is_unread = labels.iter().any(|l| l == "UNREAD");
                                let is_starred = labels.iter().any(|l| l == "STARRED");

                                messages.push(GmailMessageItem {
                                    id: detail.id.clone(),
                                    sender,
                                    subject,
                                    snippet: html_decode_basic(&detail.snippet.unwrap_or_default()),
                                    date,
                                    is_unread,
                                    is_starred,
                                    open_url: format!(
                                        "https://mail.google.com/mail/u/0/#inbox/{}",
                                        detail.id
                                    ),
                                });
                            }
                        }
                    }

                    let payload = GmailInboxPayload {
                        connected: true,
                        email: auth.email.clone(),
                        unread_count: if norm_tab == "unread" {
                            (messages.len() as u32).max(unread_count)
                        } else {
                            unread_count
                        },
                        is_cached: false,
                        tab: norm_tab.to_string(),
                        messages,
                    };
                    save_cache_tab(db, norm_tab, &payload);
                    return payload;
                }
            }
        }
    }

    if let Some(mut cached) = load_cache_map(db).remove(norm_tab) {
        cached.is_cached = true;
        return cached;
    }

    GmailInboxPayload {
        connected: true,
        email: saved_auth.email,
        unread_count: 0,
        is_cached: true,
        tab: norm_tab.to_string(),
        messages: Vec::new(),
    }
}

pub async fn mark_message_read(db: &Database, id: &str) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| e.to_string())?;
    let auth = ensure_valid_token(db, &client).await?;

    let url = format!(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages/{}/modify",
        id.trim()
    );
    let resp = client
        .post(&url)
        .bearer_auth(&auth.access_token)
        .json(&serde_json::json!({ "removeLabelIds": ["UNREAD"] }))
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err("Failed marking Gmail message as read".into());
    }
    Ok(())
}
