use crate::telemetry::VolumeState;
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED,
};

fn with_render_endpoint_volume<F, T>(f: F) -> Result<T, String>
where
    F: FnOnce(&IAudioEndpointVolume) -> windows::core::Result<T>,
{
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| e.to_string())?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .map_err(|e| e.to_string())?;
        let vol: IAudioEndpointVolume = device
            .Activate(CLSCTX_ALL, None)
            .map_err(|e| e.to_string())?;
        f(&vol).map_err(|e| e.to_string())
    }
}

pub fn get_volume_state() -> VolumeState {
    with_render_endpoint_volume(|vol| {
        let scalar = unsafe { vol.GetMasterVolumeLevelScalar()? };
        let muted = unsafe { vol.GetMute()?.as_bool() };
        Ok(VolumeState {
            percent: (scalar.clamp(0.0, 1.0) * 100.0).round() as u32,
            muted,
        })
    })
    .unwrap_or(VolumeState {
        percent: 50,
        muted: false,
    })
}

pub fn set_volume_state(percent: Option<u32>, muted: Option<bool>) -> Result<VolumeState, String> {
    with_render_endpoint_volume(|vol| unsafe {
        if let Some(p) = percent {
            let scalar = (p.min(100) as f32) / 100.0;
            vol.SetMasterVolumeLevelScalar(scalar, std::ptr::null())?;
        }
        if let Some(m) = muted {
            vol.SetMute(m, std::ptr::null())?;
        }
        let scalar = vol.GetMasterVolumeLevelScalar()?;
        let is_muted = vol.GetMute()?.as_bool();
        Ok(VolumeState {
            percent: (scalar.clamp(0.0, 1.0) * 100.0).round() as u32,
            muted: is_muted,
        })
    })
}
