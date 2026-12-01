import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import type {
  BluetoothDeviceItem,
  CurrencyRatesPayload,
  DriveInfo,
  HardwareState,
  MediaState,
  NotificationsPayload,
  ScreenTimePayload,
  SysTrayItem,
  VolumeState,
  WeatherCityOption,
  WeatherPayload,
  WidgetId,
  WidgetPopoverId,
  WifiNetworkItem,
} from '../types/telemetry';

const DEFAULT_WIDGET_ORDER: WidgetId[] = [
  'media',
  'currency',
  'screentime',
  'storage',
  'toggles',
  'systray',
];

function loadSavedWidgetOrder(): WidgetId[] {
  try {
    const raw = localStorage.getItem('auradock_widget_order_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as WidgetId[];
      const valid = parsed.filter((id) => DEFAULT_WIDGET_ORDER.includes(id));
      const missing = DEFAULT_WIDGET_ORDER.filter((id) => !valid.includes(id));
      if (valid.length > 0) return [...valid, ...missing];
    }
  } catch {
    // Ignore storage read issues
  }
  return DEFAULT_WIDGET_ORDER;
}

interface TelemetryStore {
  activePopover: WidgetPopoverId;
  media: MediaState;
  hardware: HardwareState;
  volume: VolumeState;
  wifiNetworks: WifiNetworkItem[];
  bluetoothDevices: BluetoothDeviceItem[];
  connectingTarget: string | null;
  wifiPasswordPromptSsid: string | null;
  wifiError: string | null;
  bluetoothError: string | null;
  widgetOrder: WidgetId[];
  screenTime: ScreenTimePayload;
  drives: DriveInfo[];
  sysTray: SysTrayItem[];
  fx: CurrencyRatesPayload;
  weather: WeatherPayload;
  notifications: NotificationsPayload;
  fxAmount: number;
  fxFrom: string;
  fxTo: string;

  setActivePopover: (id: WidgetPopoverId) => Promise<void>;
  setWifiPasswordPrompt: (ssid: string | null) => void;
  reorderWidgets: (fromIndex: number, toIndex: number) => void;
  refreshFastTelemetry: () => Promise<void>;
  refreshSlowTelemetry: () => Promise<void>;
  refreshFxRates: () => Promise<void>;
  refreshWeather: (city?: WeatherCityOption) => Promise<void>;
  searchWeatherCities: (query: string) => Promise<WeatherCityOption[]>;
  refreshNotifications: () => Promise<void>;
  dismissNotification: (id: number) => Promise<void>;
  refreshWifiList: () => Promise<void>;
  refreshBluetoothList: () => Promise<void>;
  connectWifiNetwork: (ssid: string, password?: string) => Promise<void>;
  toggleBluetoothDevice: (address: string, connect: boolean) => Promise<void>;
  setVolume: (percent?: number, muted?: boolean) => Promise<void>;
  sendMediaAction: (action: 'toggle' | 'next' | 'prev') => Promise<void>;
  toggleHardware: (
    target: 'wifi' | 'bluetooth' | 'mic' | 'keepAwake' | 'desktopIcons' | 'dnd',
    enabled: boolean
  ) => Promise<void>;
  triggerTrayClick: (item: SysTrayItem, rightClick: boolean) => Promise<void>;
  setFxPair: (amount: number, from: string, to: string) => void;
}

export const useTelemetryStore = create<TelemetryStore>((set, get) => ({
  activePopover: null,
  media: {
    hasSession: false,
    title: '',
    artist: '',
    album: '',
    isPlaying: false,
    appId: '',
    thumbnailDataUrl: null,
  },
  hardware: {
    wifiEnabled: true,
    wifiSsid: '',
    bluetoothEnabled: false,
    micMuted: false,
    keepAwake: false,
    desktopIconsVisible: true,
    dndEnabled: false,
  },
  volume: {
    percent: 50,
    muted: false,
  },
  wifiNetworks: [],
  bluetoothDevices: [],
  connectingTarget: null,
  wifiPasswordPromptSsid: null,
  wifiError: null,
  bluetoothError: null,
  widgetOrder: loadSavedWidgetOrder(),
  screenTime: { totalSeconds: 0, apps: [] },
  drives: [],
  sysTray: [],
  fx: {
    base: 'USD',
    updatedAt: 'Syncing',
    isCached: true,
    rates: { USD: 1, PHP: 58.45, EUR: 0.92, GBP: 0.79, JPY: 153.2 },
  },
  weather: {
    city: 'Syncing',
    temperatureC: 26,
    condition: 'Clear',
    iconKind: 'sun',
    humidity: 60,
    windKmh: 8,
    isCached: true,
  },
  notifications: {
    accessGranted: true,
    items: [],
  },
  fxAmount: 1,
  fxFrom: 'USD',
  fxTo: 'PHP',

  setActivePopover: async (id) => {
    const next = get().activePopover === id ? null : id;
    set({
      activePopover: next,
      wifiPasswordPromptSsid: null,
      wifiError: null,
      bluetoothError: null,
    });
    try {
      let cmd = 'set_dock_overlay_open';
      try {
        if (getCurrentWebviewWindow().label === 'header') {
          cmd = 'set_header_overlay_open';
        }
      } catch {
        // Ignore outside Tauri runtime
      }
      await invoke(cmd, { open: next !== null });
    } catch {
      // Safe fallback in browser dev mode
    }

    if (next === 'systray') {
      const sysTray = await invoke<SysTrayItem[]>('get_systray_items').catch(() => []);
      set({ sysTray });
    } else if (next === 'wifi') {
      await get().refreshWifiList();
    } else if (next === 'bluetooth') {
      await get().refreshBluetoothList();
    } else if (next === 'notifications') {
      await get().refreshNotifications();
    }
  },

  setWifiPasswordPrompt: (ssid) => set({ wifiPasswordPromptSsid: ssid, wifiError: null }),

  reorderWidgets: (fromIndex, toIndex) => {
    const next = [...get().widgetOrder];
    if (fromIndex < 0 || fromIndex >= next.length || toIndex < 0 || toIndex >= next.length) {
      return;
    }
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    set({ widgetOrder: next });
    try {
      localStorage.setItem('auradock_widget_order_v1', JSON.stringify(next));
    } catch {
      // Ignore storage write issues
    }
  },

  refreshFastTelemetry: async () => {
    const [media, hardware, volume] = await Promise.all([
      invoke<MediaState>('get_now_playing').catch(() => get().media),
      invoke<HardwareState>('get_hardware_toggles').catch(() => get().hardware),
      invoke<VolumeState>('get_volume').catch(() => get().volume),
    ]);
    set({ media, hardware, volume });
  },

  refreshSlowTelemetry: async () => {
    const [screenTime, drives] = await Promise.all([
      invoke<ScreenTimePayload>('get_screen_time').catch(() => get().screenTime),
      invoke<DriveInfo[]>('get_disk_storage').catch(() => get().drives),
    ]);
    set({ screenTime, drives });
  },

  refreshFxRates: async () => {
    const fx = await invoke<CurrencyRatesPayload>('get_fx_rates').catch(() => get().fx);
    set({ fx });
  },

  refreshWeather: async (city) => {
    const weather = await invoke<WeatherPayload>('get_weather', {
      city: city?.name ?? null,
      latitude: city?.latitude ?? null,
      longitude: city?.longitude ?? null,
    }).catch(() => get().weather);
    set({ weather });
  },

  searchWeatherCities: async (query) => {
    if (!query.trim()) return [];
    return await invoke<WeatherCityOption[]>('search_weather_cities', { query }).catch(() => []);
  },

  refreshNotifications: async () => {
    const notifications = await invoke<NotificationsPayload>('get_notifications').catch(() => ({
      accessGranted: false,
      items: [],
    }));
    set({ notifications });
  },

  dismissNotification: async (id) => {
    set((state) => ({
      notifications: {
        ...state.notifications,
        items: state.notifications.items.filter((n) => n.id !== id),
      },
    }));
    await invoke('dismiss_notification', { id }).catch(() => {});
  },

  refreshWifiList: async () => {
    const wifiNetworks = await invoke<WifiNetworkItem[]>('get_wifi_networks').catch(() => []);
    set({ wifiNetworks });
  },

  refreshBluetoothList: async () => {
    const bluetoothDevices = await invoke<BluetoothDeviceItem[]>('get_bluetooth_devices').catch(
      () => []
    );
    set({ bluetoothDevices });
  },

  connectWifiNetwork: async (ssid, password) => {
    set({ connectingTarget: ssid, wifiError: null });
    try {
      await invoke('connect_wifi', { ssid, password: password ?? null });
      set({ wifiPasswordPromptSsid: null, wifiError: null });
      await new Promise((r) => setTimeout(r, 1100));
      await Promise.all([get().refreshFastTelemetry(), get().refreshWifiList()]);
    } catch (err) {
      const msg = String(err);
      if (msg.includes('NEEDS_PASSWORD')) {
        set({ wifiPasswordPromptSsid: ssid, wifiError: null });
      } else {
        set({ wifiError: msg.replace(/^Error:\s*/i, '') || 'Connection failed' });
      }
    } finally {
      set({ connectingTarget: null });
    }
  },

  toggleBluetoothDevice: async (address, connect) => {
    set({ connectingTarget: address, bluetoothError: null });
    try {
      await invoke('toggle_bt_device', { address, connect });
      await new Promise((r) => setTimeout(r, 1100));
      await get().refreshBluetoothList();
    } catch (err) {
      const msg = String(err).replace(/^Error:\s*/i, '');
      set({ bluetoothError: msg || 'Bluetooth connection failed' });
      await get().refreshBluetoothList();
    } finally {
      set({ connectingTarget: null });
    }
  },

  setVolume: async (percent, muted) => {
    const prev = get().volume;
    set({
      volume: {
        percent: percent !== undefined ? Math.max(0, Math.min(100, Math.round(percent))) : prev.percent,
        muted: muted !== undefined ? muted : prev.muted,
      },
    });
    const updated = await invoke<VolumeState>('set_volume', {
      percent: percent !== undefined ? Math.round(percent) : null,
      muted: muted ?? null,
    }).catch(() => get().volume);
    set({ volume: updated });
  },

  sendMediaAction: async (action) => {
    await invoke('control_media', { action }).catch(() => {});
    setTimeout(() => {
      void get().refreshFastTelemetry();
    }, 120);
  },

  toggleHardware: async (target, enabled) => {
    const optimistic = { ...get().hardware };
    if (target === 'wifi') optimistic.wifiEnabled = enabled;
    if (target === 'bluetooth') optimistic.bluetoothEnabled = enabled;
    if (target === 'mic') optimistic.micMuted = enabled;
    if (target === 'keepAwake') optimistic.keepAwake = enabled;
    if (target === 'desktopIcons') optimistic.desktopIconsVisible = enabled;
    if (target === 'dnd') optimistic.dndEnabled = enabled;
    set({ hardware: optimistic });

    const updated = await invoke<HardwareState>('set_hardware_toggle', {
      target,
      enabled,
    }).catch(() => optimistic);
    set({ hardware: updated });

    if (target === 'wifi' && enabled) {
      setTimeout(() => void get().refreshWifiList(), 600);
    }
    if (target === 'bluetooth' && enabled) {
      setTimeout(() => void get().refreshBluetoothList(), 600);
    }
  },

  triggerTrayClick: async (item, rightClick) => {
    await invoke('click_systray_item', {
      hwnd: item.hwnd,
      uid: item.uid,
      callbackMessage: item.callbackMessage,
      rightClick,
    }).catch(() => {});
    await get().setActivePopover(null);
  },

  setFxPair: (fxAmount, fxFrom, fxTo) => set({ fxAmount, fxFrom, fxTo }),
}));