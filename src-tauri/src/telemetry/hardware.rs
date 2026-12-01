use crate::telemetry::{BluetoothDeviceItem, HardwareState, WifiNetworkItem};
use std::collections::{HashMap, HashSet};
use std::os::windows::process::CommandExt;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use windows::core::{GUID, PCWSTR};
use windows::Devices::Bluetooth::{BluetoothCacheMode, BluetoothDevice};
use windows::Devices::Enumeration::DeviceInformation;
use windows::Devices::Radios::{Radio, RadioKind, RadioState};
use windows::Media::Audio::{
    AudioPlaybackConnection, AudioPlaybackConnectionOpenResultStatus,
};
use windows::Networking::Connectivity::NetworkInformation;
use windows::Win32::Devices::Bluetooth::{
    BluetoothFindDeviceClose, BluetoothFindFirstDevice, BluetoothFindFirstRadio,
    BluetoothFindNextDevice, BluetoothFindNextRadio, BluetoothFindRadioClose,
    BluetoothSetServiceState, BLUETOOTH_DEVICE_INFO, BLUETOOTH_DEVICE_SEARCH_PARAMS,
    BLUETOOTH_FIND_RADIO_PARAMS,
};
use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND, LPARAM, WPARAM};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{
    eCapture, eConsole, IMMDeviceEnumerator, MMDeviceEnumerator,
};
use windows::Win32::NetworkManagement::WiFi::{
    dot11_BSS_type_any, wlan_connection_mode_profile, wlan_intf_opcode_current_connection,
    WlanCloseHandle, WlanConnect, WlanEnumInterfaces, WlanFreeMemory,
    WlanGetAvailableNetworkList, WlanOpenHandle, WlanQueryInterface, WlanScan,
    WLAN_AVAILABLE_NETWORK_LIST, WLAN_CONNECTION_ATTRIBUTES, WLAN_CONNECTION_PARAMETERS,
    WLAN_INTERFACE_INFO_LIST,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED,
};
use windows::Win32::System::Power::{
    SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED,
};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, FindWindowW, IsWindowVisible, SendMessageW, WM_COMMAND,
};

static KEEP_AWAKE_ACTIVE: AtomicBool = AtomicBool::new(false);
static DND_ACTIVE: AtomicBool = AtomicBool::new(false);
static ACTIVE_AUDIO_CONNS: OnceLock<Mutex<HashMap<String, AudioPlaybackConnection>>> =
    OnceLock::new();

fn active_audio_conns() -> &'static Mutex<HashMap<String, AudioPlaybackConnection>> {
    ACTIVE_AUDIO_CONNS.get_or_init(|| Mutex::new(HashMap::new()))
}

const CREATE_NO_WINDOW: u32 = 0x08000000;
const AUDIO_SINK_UUID: GUID = GUID::from_u128(0x0000110b_0000_1000_8000_00805f9b34fb);
const HANDSFREE_UUID: GUID = GUID::from_u128(0x0000111e_0000_1000_8000_00805f9b34fb);
const HEADSET_UUID: GUID = GUID::from_u128(0x00001108_0000_1000_8000_00805f9b34fb);
const HID_UUID: GUID = GUID::from_u128(0x00001124_0000_1000_8000_00805f9b34fb);

fn escape_xml(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str(concat!("&", "amp;")),
            '<' => out.push_str(concat!("&", "lt;")),
            '>' => out.push_str(concat!("&", "gt;")),
            '"' => out.push_str(concat!("&", "quot;")),
            '\'' => out.push_str(concat!("&", "apos;")),
            _ => out.push(ch),
        }
    }
    out
}

pub fn get_hardware_state() -> HardwareState {
    let (wifi_enabled, bluetooth_enabled) = read_radio_states();
    let wifi_ssid = read_connected_ssid();
    let mic_muted = read_mic_muted().unwrap_or(false);
    let desktop_icons_visible = read_desktop_icons_visible();

    HardwareState {
        wifi_enabled,
        wifi_ssid,
        bluetooth_enabled,
        mic_muted,
        keep_awake: KEEP_AWAKE_ACTIVE.load(Ordering::Relaxed),
        desktop_icons_visible,
        dnd_enabled: DND_ACTIVE.load(Ordering::Relaxed),
    }
}

fn read_radio_states() -> (bool, bool) {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    let mut wifi = false;
    let mut bt = false;
    if let Ok(op) = Radio::GetRadiosAsync() {
        if let Ok(radios) = op.get() {
            for radio in radios {
                if let (Ok(kind), Ok(state)) = (radio.Kind(), radio.State()) {
                    let is_on = state == RadioState::On;
                    if kind == RadioKind::WiFi {
                        wifi = is_on;
                    } else if kind == RadioKind::Bluetooth {
                        bt = is_on;
                    }
                }
            }
        }
    }
    (wifi, bt)
}

fn read_connected_ssid() -> String {
    NetworkInformation::GetInternetConnectionProfile()
        .ok()
        .and_then(|p| p.WlanConnectionProfileDetails().ok())
        .and_then(|w| w.GetConnectedSsid().ok())
        .map(|s| s.to_string())
        .unwrap_or_default()
}

pub fn toggle_radio(kind_str: &str, enable: bool) -> Result<(), String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    let target_kind = match kind_str {
        "wifi" => RadioKind::WiFi,
        "bluetooth" => RadioKind::Bluetooth,
        _ => return Err("Invalid radio kind".into()),
    };
    let target_state = if enable { RadioState::On } else { RadioState::Off };
    let radios = Radio::GetRadiosAsync()
        .map_err(|e| e.to_string())?
        .get()
        .map_err(|e| e.to_string())?;

    for radio in radios {
        if radio.Kind().ok() == Some(target_kind) {
            radio
                .SetStateAsync(target_state)
                .map_err(|e| e.to_string())?
                .get()
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn list_wifi_networks() -> Vec<WifiNetworkItem> {
    let mut results = Vec::new();
    let mut seen = HashSet::new();

    unsafe {
        let mut negotiated_version = 0u32;
        let mut client_handle = HANDLE::default();
        if WlanOpenHandle(2, None, &mut negotiated_version, &mut client_handle) != 0 {
            return results;
        }

        let mut iface_list_ptr: *mut WLAN_INTERFACE_INFO_LIST = std::ptr::null_mut();
        if WlanEnumInterfaces(client_handle, None, &mut iface_list_ptr) == 0
            && !iface_list_ptr.is_null()
        {
            let count = (*iface_list_ptr).dwNumberOfItems as usize;
            let interfaces =
                std::slice::from_raw_parts((*iface_list_ptr).InterfaceInfo.as_ptr(), count);

            for iface in interfaces {
                let _ = WlanScan(client_handle, &iface.InterfaceGuid, None, None, None);

                let mut connected_ssid = String::new();
                let mut data_size = 0u32;
                let mut conn_ptr: *mut std::ffi::c_void = std::ptr::null_mut();
                if WlanQueryInterface(
                    client_handle,
                    &iface.InterfaceGuid,
                    wlan_intf_opcode_current_connection,
                    None,
                    &mut data_size,
                    &mut conn_ptr,
                    None,
                ) == 0
                    && !conn_ptr.is_null()
                {
                    let attrs = &*(conn_ptr as *const WLAN_CONNECTION_ATTRIBUTES);
                    let dot11 = &attrs.wlanAssociationAttributes.dot11Ssid;
                    let len = (dot11.uSSIDLength as usize).min(dot11.ucSSID.len());
                    connected_ssid = String::from_utf8_lossy(&dot11.ucSSID[..len]).to_string();
                    WlanFreeMemory(conn_ptr);
                }

                let mut net_list_ptr: *mut WLAN_AVAILABLE_NETWORK_LIST = std::ptr::null_mut();
                if WlanGetAvailableNetworkList(
                    client_handle,
                    &iface.InterfaceGuid,
                    0,
                    None,
                    &mut net_list_ptr,
                ) == 0
                    && !net_list_ptr.is_null()
                {
                    let net_count = (*net_list_ptr).dwNumberOfItems as usize;
                    let networks =
                        std::slice::from_raw_parts((*net_list_ptr).Network.as_ptr(), net_count);

                    for net in networks {
                        let len = (net.dot11Ssid.uSSIDLength as usize)
                            .min(net.dot11Ssid.ucSSID.len());
                        let ssid = String::from_utf8_lossy(&net.dot11Ssid.ucSSID[..len])
                            .trim()
                            .to_string();
                        if ssid.is_empty() || !seen.insert(ssid.clone()) {
                            continue;
                        }
                        results.push(WifiNetworkItem {
                            connected: ssid == connected_ssid || (net.dwFlags & 1) != 0,
                            ssid,
                            signal_quality: net.wlanSignalQuality,
                            secured: net.bSecurityEnabled.as_bool(),
                        });
                    }
                    WlanFreeMemory(net_list_ptr as *mut _);
                }
            }
            WlanFreeMemory(iface_list_ptr as *mut _);
        }
        let _ = WlanCloseHandle(client_handle, None);
    }

    results.sort_by(|a, b| {
        b.connected
            .cmp(&a.connected)
            .then_with(|| b.signal_quality.cmp(&a.signal_quality))
    });
    results
}

pub fn connect_wifi_network(ssid: &str, password: Option<&str>) -> Result<(), String> {
    if let Some(pass) = password {
        if !pass.is_empty() {
            let escaped_ssid = escape_xml(ssid);
            let escaped_pass = escape_xml(pass);

            let profile_xml = format!(
                r#"<?xml version="1.0"?>
<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">
    <name>{ssid}</name>
    <SSIDConfig>
        <SSID>
            <name>{ssid}</name>
        </SSID>
    </SSIDConfig>
    <connectionType>ESS</connectionType>
    <connectionMode>auto</connectionMode>
    <MSM>
        <security>
            <authEncryption>
                <authentication>WPA2PSK</authentication>
                <encryption>AES</encryption>
                <useOneX>false</useOneX>
            </authEncryption>
            <sharedKey>
                <keyType>passPhrase</keyType>
                <protected>false</protected>
                <keyMaterial>{pass}</keyMaterial>
            </sharedKey>
        </security>
    </MSM>
</WLANProfile>"#,
                ssid = escaped_ssid,
                pass = escaped_pass
            );

            let temp_path = std::env::temp_dir().join("auradock_wlan_profile.xml");
            std::fs::write(&temp_path, profile_xml).map_err(|e| e.to_string())?;
            let add_out = std::process::Command::new("netsh")
                .args([
                    "wlan",
                    "add",
                    "profile",
                    &format!("filename={}", temp_path.display()),
                    "user=current",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            let _ = std::fs::remove_file(&temp_path);

            if let Ok(out) = add_out {
                if !out.status.success() {
                    return Err("Invalid Wi-Fi password or profile rejected".into());
                }
            }
        }
    } else {
        let check = std::process::Command::new("netsh")
            .args(["wlan", "show", "profiles", &format!("name={}", ssid)])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| e.to_string())?;

        if !check.status.success() {
            return Err("NEEDS_PASSWORD".into());
        }
    }

    if let Ok(output) = std::process::Command::new("netsh")
        .args(["wlan", "connect", &format!("name={}", ssid)])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        if output.status.success() {
            return Ok(());
        }
    }

    unsafe {
        let mut negotiated_version = 0u32;
        let mut client_handle = HANDLE::default();
        if WlanOpenHandle(2, None, &mut negotiated_version, &mut client_handle) != 0 {
            return Err("WLAN service unavailable".into());
        }

        let mut iface_list_ptr: *mut WLAN_INTERFACE_INFO_LIST = std::ptr::null_mut();
        if WlanEnumInterfaces(client_handle, None, &mut iface_list_ptr) != 0
            || iface_list_ptr.is_null()
        {
            let _ = WlanCloseHandle(client_handle, None);
            return Err("No Wi-Fi adapter found".into());
        }

        let count = (*iface_list_ptr).dwNumberOfItems as usize;
        let interfaces =
            std::slice::from_raw_parts((*iface_list_ptr).InterfaceInfo.as_ptr(), count);

        let profile_wide: Vec<u16> = ssid.encode_utf16().chain(std::iter::once(0)).collect();

        for iface in interfaces {
            let connect_params = WLAN_CONNECTION_PARAMETERS {
                wlanConnectionMode: wlan_connection_mode_profile,
                strProfile: PCWSTR(profile_wide.as_ptr()),
                pDot11Ssid: std::ptr::null_mut(),
                pDesiredBssidList: std::ptr::null_mut(),
                dot11BssType: dot11_BSS_type_any,
                dwFlags: 0,
            };
            if WlanConnect(client_handle, &iface.InterfaceGuid, &connect_params, None) == 0 {
                break;
            }
        }

        WlanFreeMemory(iface_list_ptr as *mut _);
        let _ = WlanCloseHandle(client_handle, None);
    }
    Ok(())
}

pub fn list_bluetooth_devices() -> Vec<BluetoothDeviceItem> {
    let mut devices = Vec::new();
    unsafe {
        let search_params = BLUETOOTH_DEVICE_SEARCH_PARAMS {
            dwSize: std::mem::size_of::<BLUETOOTH_DEVICE_SEARCH_PARAMS>() as u32,
            fReturnAuthenticated: true.into(),
            fReturnRemembered: true.into(),
            fReturnUnknown: false.into(),
            fReturnConnected: true.into(),
            fIssueInquiry: false.into(),
            cTimeoutMultiplier: 1,
            hRadio: HANDLE::default(),
        };

        let mut info = BLUETOOTH_DEVICE_INFO {
            dwSize: std::mem::size_of::<BLUETOOTH_DEVICE_INFO>() as u32,
            ..Default::default()
        };

        if let Ok(find_handle) = BluetoothFindFirstDevice(&search_params, &mut info) {
            loop {
                let end = info.szName.iter().position(|&c| c == 0).unwrap_or(0);
                let name = String::from_utf16_lossy(&info.szName[..end]);
                let addr = info.Address.Anonymous.ullLong;
                let major_class = (info.ulClassofDevice >> 8) & 0x1F;
                let category = match major_class {
                    4 => "Audio",
                    5 => "Peripheral",
                    2 => "Phone",
                    1 => "Computer",
                    _ => "Device",
                }
                .to_string();

                if !name.is_empty() {
                    devices.push(BluetoothDeviceItem {
                        name,
                        address: format!("{:012X}", addr),
                        connected: info.fConnected.as_bool(),
                        category,
                    });
                }

                if BluetoothFindNextDevice(find_handle, &mut info).is_err() {
                    break;
                }
            }
            let _ = BluetoothFindDeviceClose(find_handle);
        }
    }

    devices.sort_by(|a, b| b.connected.cmp(&a.connected).then_with(|| a.name.cmp(&b.name)));
    devices
}

fn find_bluetooth_device_info(target_addr: u64) -> Option<(BLUETOOTH_DEVICE_INFO, String)> {
    unsafe {
        let search_params = BLUETOOTH_DEVICE_SEARCH_PARAMS {
            dwSize: std::mem::size_of::<BLUETOOTH_DEVICE_SEARCH_PARAMS>() as u32,
            fReturnAuthenticated: true.into(),
            fReturnRemembered: true.into(),
            fReturnUnknown: false.into(),
            fReturnConnected: true.into(),
            fIssueInquiry: false.into(),
            cTimeoutMultiplier: 1,
            hRadio: HANDLE::default(),
        };

        let mut info = BLUETOOTH_DEVICE_INFO {
            dwSize: std::mem::size_of::<BLUETOOTH_DEVICE_INFO>() as u32,
            ..Default::default()
        };

        if let Ok(find_handle) = BluetoothFindFirstDevice(&search_params, &mut info) {
            loop {
                if info.Address.Anonymous.ullLong == target_addr {
                    let end = info.szName.iter().position(|&c| c == 0).unwrap_or(0);
                    let name = String::from_utf16_lossy(&info.szName[..end]);
                    let _ = BluetoothFindDeviceClose(find_handle);
                    return Some((info, name));
                }
                if BluetoothFindNextDevice(find_handle, &mut info).is_err() {
                    break;
                }
            }
            let _ = BluetoothFindDeviceClose(find_handle);
        }
    }
    None
}

fn collect_bluetooth_radios() -> Vec<HANDLE> {
    let mut radios = Vec::new();
    unsafe {
        let params = BLUETOOTH_FIND_RADIO_PARAMS {
            dwSize: std::mem::size_of::<BLUETOOTH_FIND_RADIO_PARAMS>() as u32,
        };
        let mut radio_handle = HANDLE::default();
        if let Ok(find_handle) = BluetoothFindFirstRadio(&params, &mut radio_handle) {
            loop {
                if !radio_handle.is_invalid() {
                    radios.push(radio_handle);
                }
                let mut next_radio = HANDLE::default();
                if BluetoothFindNextRadio(find_handle, &mut next_radio).is_err() {
                    break;
                }
                radio_handle = next_radio;
            }
            let _ = BluetoothFindRadioClose(find_handle);
        }
    }
    radios
}

pub fn toggle_bluetooth_device(address_hex: &str, connect: bool) -> Result<(), String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let target_addr = u64::from_str_radix(address_hex.trim(), 16)
        .map_err(|_| "Invalid Bluetooth address".to_string())?;
    let addr_upper = format!("{:012X}", target_addr);
    let addr_colon_upper = format!(
        "{}:{}:{}:{}:{}:{}",
        &addr_upper[0..2],
        &addr_upper[2..4],
        &addr_upper[4..6],
        &addr_upper[6..8],
        &addr_upper[8..10],
        &addr_upper[10..12]
    );

    let (device_info, device_name) = find_bluetooth_device_info(target_addr)
        .ok_or_else(|| "Bluetooth device not found. Make sure it is paired.".to_string())?;

    if !connect {
        if let Ok(mut map) = active_audio_conns().lock() {
            if let Some(conn) = map.remove(&addr_upper) {
                let _ = conn.Close();
            }
        }
    }

    let mut audio_connected = false;

    if connect {
        // 1. Unprivileged WinRT AudioPlaybackConnection using proper AQS DeviceInformation selector
        if let Ok(selector) = AudioPlaybackConnection::GetDeviceSelector() {
            if let Ok(op) = DeviceInformation::FindAllAsyncAqsFilter(&selector) {
                if let Ok(dev_list) = op.get() {
                    for dev_info in dev_list {
                        let id_str = dev_info.Id().map(|s| s.to_string()).unwrap_or_default();
                        let id_upper = id_str.to_ascii_uppercase();
                        let name_str = dev_info.Name().map(|s| s.to_string()).unwrap_or_default();

                        let matches_addr = id_upper.contains(&addr_upper)
                            || id_upper.contains(&addr_colon_upper);
                        let matches_name = !device_name.is_empty()
                            && name_str.eq_ignore_ascii_case(&device_name);

                        if matches_addr || matches_name {
                            if let Ok(conn) = AudioPlaybackConnection::TryCreateFromId(&dev_info.Id().unwrap_or_default()) {
                                let started = conn.StartAsync().and_then(|o| o.get()).is_ok();
                                if started {
                                    if let Ok(open_op) = conn.OpenAsync() {
                                        if let Ok(res) = open_op.get() {
                                            if res.Status().ok()
                                                == Some(AudioPlaybackConnectionOpenResultStatus::Success)
                                            {
                                                if let Ok(mut map) = active_audio_conns().lock() {
                                                    map.insert(addr_upper.clone(), conn);
                                                }
                                                audio_connected = true;
                                                break;
                                            }
                                        }
                                    }
                                }
                                let _ = conn.Close();
                            }
                        }
                    }
                }
            }
        }

        // 2. Trigger uncached WinRT BluetoothDevice query to wake ACL/RFCOMM link
        if let Ok(op) = BluetoothDevice::FromBluetoothAddressAsync(target_addr) {
            if let Ok(bt_dev) = op.get() {
                if let Ok(rfcomm_op) =
                    bt_dev.GetRfcommServicesWithCacheModeAsync(BluetoothCacheMode::Uncached)
                {
                    let _ = rfcomm_op.get();
                }
                let _ = bt_dev.Close();
            }
        }
    }

    // 3. Toggle Audio Sink (A2DP), Hands-Free (HFP), Headset (HSP), and HID services via Win32
    let mut service_ok = false;
    let flag = if connect { 1u32 } else { 0u32 };
    let radios = collect_bluetooth_radios();
    let uuids = [AUDIO_SINK_UUID, HANDSFREE_UUID, HEADSET_UUID, HID_UUID];

    unsafe {
        if radios.is_empty() {
            for uuid in &uuids {
                if BluetoothSetServiceState(HANDLE::default(), &device_info, uuid, flag) == 0 {
                    service_ok = true;
                }
            }
        } else {
            for radio in radios {
                for uuid in &uuids {
                    if BluetoothSetServiceState(radio, &device_info, uuid, flag) == 0 {
                        service_ok = true;
                    }
                }
                let _ = CloseHandle(radio);
            }
        }
    }

    if connect && !audio_connected && !service_ok {
        let now_connected = find_bluetooth_device_info(target_addr)
            .map(|(info, _)| info.fConnected.as_bool())
            .unwrap_or(false);
        if !now_connected {
            return Err(format!(
                "Could not connect to {}. Ensure the device is turned on and in range.",
                device_name
            ));
        }
    }

    Ok(())
}

fn read_mic_muted() -> windows::core::Result<bool> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = enumerator.GetDefaultAudioEndpoint(eCapture, eConsole)?;
        let vol: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
        Ok(vol.GetMute()?.as_bool())
    }
}

pub fn set_mic_muted(mute: bool) -> Result<(), String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| e.to_string())?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eCapture, eConsole)
            .map_err(|e| e.to_string())?;
        let vol: IAudioEndpointVolume = device
            .Activate(CLSCTX_ALL, None)
            .map_err(|e| e.to_string())?;
        vol.SetMute(mute, std::ptr::null())
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn set_keep_awake(enable: bool) -> Result<(), String> {
    unsafe {
        let flags = if enable {
            ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED
        } else {
            ES_CONTINUOUS
        };
        SetThreadExecutionState(flags);
    }
    KEEP_AWAKE_ACTIVE.store(enable, Ordering::Relaxed);
    Ok(())
}

fn find_shelldll_defview() -> Option<HWND> {
    unsafe {
        let progman_cls: Vec<u16> = "Progman\0".encode_utf16().collect();
        let defview_cls: Vec<u16> = "SHELLDLL_DefView\0".encode_utf16().collect();
        let workerw_cls: Vec<u16> = "WorkerW\0".encode_utf16().collect();

        let progman = FindWindowW(PCWSTR(progman_cls.as_ptr()), PCWSTR::null()).ok()?;
        if let Ok(defview) =
            FindWindowExW(progman, None, PCWSTR(defview_cls.as_ptr()), PCWSTR::null())
        {
            if !defview.0.is_null() {
                return Some(defview);
            }
        }
        let mut worker =
            FindWindowExW(None, None, PCWSTR(workerw_cls.as_ptr()), PCWSTR::null()).ok()?;
        while !worker.0.is_null() {
            if let Ok(defview) =
                FindWindowExW(worker, None, PCWSTR(defview_cls.as_ptr()), PCWSTR::null())
            {
                if !defview.0.is_null() {
                    return Some(defview);
                }
            }
            worker =
                FindWindowExW(None, worker, PCWSTR(workerw_cls.as_ptr()), PCWSTR::null()).ok()?;
        }
        None
    }
}

fn read_desktop_icons_visible() -> bool {
    unsafe {
        let listview_cls: Vec<u16> = "SysListView32\0".encode_utf16().collect();
        if let Some(defview) = find_shelldll_defview() {
            if let Ok(lv) =
                FindWindowExW(defview, None, PCWSTR(listview_cls.as_ptr()), PCWSTR::null())
            {
                return IsWindowVisible(lv).as_bool();
            }
        }
        true
    }
}

pub fn toggle_desktop_icons() -> Result<bool, String> {
    unsafe {
        if let Some(defview) = find_shelldll_defview() {
            SendMessageW(defview, WM_COMMAND, WPARAM(0x7402), LPARAM(0));
            return Ok(read_desktop_icons_visible());
        }
    }
    Err("Desktop shell view not found".into())
}

pub fn set_dnd_enabled(enable: bool) -> Result<(), String> {
    let val: u32 = if enable { 0 } else { 1 };
    let status = std::process::Command::new("reg")
        .args([
            "add",
            r"HKCU\Software\Microsoft\Windows\CurrentVersion\Notifications\Settings",
            "/v",
            "NOC_GLOBAL_SETTING_TOASTS_ENABLED",
            "/t",
            "REG_DWORD",
            "/d",
            &val.to_string(),
            "/f",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| e.to_string())?;
    if !status.status.success() {
        return Err("Failed updating notification state".into());
    }
    DND_ACTIVE.store(enable, Ordering::Relaxed);
    Ok(())
}