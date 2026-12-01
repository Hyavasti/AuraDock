use crate::telemetry::MediaState;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession,
    GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};
use windows::Storage::Streams::{DataReader, IRandomAccessStreamWithContentType};
use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

fn select_best_session(
    manager: &GlobalSystemMediaTransportControlsSessionManager,
) -> Option<GlobalSystemMediaTransportControlsSession> {
    if let Ok(sessions) = manager.GetSessions() {
        let mut fallback: Option<GlobalSystemMediaTransportControlsSession> = None;
        let mut spotify_paused: Option<GlobalSystemMediaTransportControlsSession> = None;

        for session in sessions {
            let is_playing = session
                .GetPlaybackInfo()
                .and_then(|info| info.PlaybackStatus())
                .map(|s| s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
                .unwrap_or(false);

            let app_id = session
                .SourceAppUserModelId()
                .map(|s| s.to_string().to_ascii_lowercase())
                .unwrap_or_default();

            if is_playing {
                if app_id.contains("spotify") {
                    return Some(session);
                }
                if fallback.is_none() {
                    fallback = Some(session);
                }
            } else if app_id.contains("spotify") && spotify_paused.is_none() {
                spotify_paused = Some(session);
            } else if fallback.is_none() {
                fallback = Some(session);
            }
        }

        if let Some(s) = fallback {
            return Some(s);
        }
        if let Some(s) = spotify_paused {
            return Some(s);
        }
    }

    manager.GetCurrentSession().ok()
}

pub fn get_media_state() -> MediaState {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let Ok(op) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync() else {
        return MediaState::default();
    };
    let Ok(manager) = op.get() else {
        return MediaState::default();
    };
    let Some(session) = select_best_session(&manager) else {
        return MediaState::default();
    };

    let app_id = session
        .SourceAppUserModelId()
        .map(|s| s.to_string())
        .unwrap_or_default();

    let is_playing = session
        .GetPlaybackInfo()
        .and_then(|info| info.PlaybackStatus())
        .map(|status| status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
        .unwrap_or(false);

    let Ok(props_op) = session.TryGetMediaPropertiesAsync() else {
        return MediaState {
            has_session: true,
            is_playing,
            app_id,
            ..Default::default()
        };
    };

    let Ok(props) = props_op.get() else {
        return MediaState {
            has_session: true,
            is_playing,
            app_id,
            ..Default::default()
        };
    };

    let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
    let artist = props.Artist().map(|s| s.to_string()).unwrap_or_default();
    let album = props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default();

    let thumbnail_data_url = props
        .Thumbnail()
        .ok()
        .and_then(|thumb_ref| thumb_ref.OpenReadAsync().ok()?.get().ok())
        .and_then(read_stream_to_data_url);

    MediaState {
        has_session: !title.is_empty() || !artist.is_empty() || is_playing,
        title,
        artist,
        album,
        is_playing,
        app_id,
        thumbnail_data_url,
    }
}

fn read_stream_to_data_url(stream: IRandomAccessStreamWithContentType) -> Option<String> {
    let size = stream.Size().ok()? as u32;
    if size == 0 || size > 2_000_000 {
        return None;
    }
    let input = stream.GetInputStreamAt(0).ok()?;
    let reader = DataReader::CreateDataReader(&input).ok()?;
    reader.LoadAsync(size).ok()?.get().ok()?;
    let mut buf = vec![0u8; size as usize];
    reader.ReadBytes(&mut buf).ok()?;
    let mime = stream
        .ContentType()
        .map(|s| s.to_string())
        .unwrap_or_else(|_| "image/png".to_string());
    Some(format!("data:{};base64,{}", mime, STANDARD.encode(&buf)))
}

pub fn send_media_command(action: &str) -> Result<(), String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(|e| e.to_string())?
        .get()
        .map_err(|e| e.to_string())?;
    let session = select_best_session(&manager)
        .ok_or_else(|| "No active media session".to_string())?;

    match action {
        "toggle" => {
            session
                .TryTogglePlayPauseAsync()
                .map_err(|e| e.to_string())?
                .get()
                .map_err(|e| e.to_string())?;
        }
        "next" => {
            session
                .TrySkipNextAsync()
                .map_err(|e| e.to_string())?
                .get()
                .map_err(|e| e.to_string())?;
        }
        "prev" => {
            session
                .TrySkipPreviousAsync()
                .map_err(|e| e.to_string())?
                .get()
                .map_err(|e| e.to_string())?;
        }
        _ => return Err(format!("Unsupported media action: {}", action)),
    }
    Ok(())
}
