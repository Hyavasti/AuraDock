export type WidgetId =
  | 'media'
  | 'currency'
  | 'screentime'
  | 'storage'
  | 'toggles'
  | 'systray';

export type WidgetPopoverId =
  | 'media'
  | 'wifi'
  | 'bluetooth'
  | 'volume'
  | 'toggles'
  | 'screentime'
  | 'storage'
  | 'systray'
  | 'currency'
  | 'weather'
  | 'notifications'
  | 'start'
  | null;

export interface NotificationItem {
  id: number;
  appName: string;
  title: string;
  body: string;
}

export interface NotificationsPayload {
  accessGranted: boolean;
  items: NotificationItem[];
}

export interface WeatherCityOption {
  name: string;
  country: string;
  admin1: string;
  latitude: number;
  longitude: number;
}

export interface WeatherPayload {
  city: string;
  temperatureC: number;
  condition: string;
  iconKind: string;
  humidity: number;
  windKmh: number;
  isCached: boolean;
}

export interface VolumeState {
  percent: number;
  muted: boolean;
}

export interface MediaState {
  hasSession: boolean;
  title: string;
  artist: string;
  album: string;
  isPlaying: boolean;
  appId: string;
  thumbnailDataUrl?: string | null;
}

export interface WifiNetworkItem {
  ssid: string;
  signalQuality: number;
  connected: boolean;
  secured: boolean;
}

export interface BluetoothDeviceItem {
  name: string;
  address: string;
  connected: boolean;
  category: string;
}

export interface HardwareState {
  wifiEnabled: boolean;
  wifiSsid: string;
  bluetoothEnabled: boolean;
  micMuted: boolean;
  keepAwake: boolean;
  desktopIconsVisible: boolean;
  dndEnabled: boolean;
}

export interface AppUsageRow {
  exeName: string;
  displayName: string;
  seconds: number;
}

export interface ScreenTimePayload {
  totalSeconds: number;
  apps: AppUsageRow[];
}

export interface DriveInfo {
  letter: string;
  label: string;
  totalGb: number;
  usedGb: number;
  freeGb: number;
  percentUsed: number;
  isLow: boolean;
}

export interface SysTrayItem {
  id: string;
  tooltip: string;
  hwnd: number;
  uid: number;
  callbackMessage: number;
  iconDataUrl?: string | null;
}

export interface CurrencyRatesPayload {
  base: string;
  updatedAt: string;
  isCached: boolean;
  rates: Record<string, number>;
}