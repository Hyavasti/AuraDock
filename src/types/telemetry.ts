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
  | 'calendar'
  | 'social'
  | 'tiktok'
  | 'facebook'
  | 'instagram'
  | 'youtube'
  | 'twitch'
  | 'markets'
  | 'gmail'
  | 'services_overflow'
  | null;

export type GmailTab = 'unread' | 'all' | 'starred';

export interface GmailMessageItem {
  id: string;
  sender: string;
  subject: string;
  snippet: string;
  date: string;
  isUnread: boolean;
  isStarred: boolean;
  openUrl: string;
}

export interface GmailInboxPayload {
  connected: boolean;
  email: string;
  unreadCount: number;
  isCached: boolean;
  tab: GmailTab | string;
  messages: GmailMessageItem[];
}

export interface SocialAccountConfig {
  platform: string;
  handle: string;
  pinned: boolean;
}

export interface SocialAccountItem {
  platform: string;
  handle: string;
  followers: number;
  delta24h: number;
  pinned: boolean;
  isLive: boolean;
}

export interface SocialCountersPayload {
  youtubeApiKeySet: boolean;
  isCached: boolean;
  accounts: SocialAccountItem[];
}

export interface MarketAssetItem {
  symbol: string;
  name: string;
  kind: 'crypto' | 'stock' | string;
  price: number;
  changePct: number;
}

export interface MarketsPayload {
  isCached: boolean;
  cryptoIds: string[];
  stockSymbols: string[];
  items: MarketAssetItem[];
}

export type CalendarEventCategory = 'meeting' | 'payment' | 'payout' | 'renewal' | 'deadline';

export type CalendarEventStatus = 'pending' | 'in_progress' | 'done';

export interface CalendarEventItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  category: CalendarEventCategory | string;
  joinUrl?: string | null;
  source: 'local' | 'windows' | 'ics' | string;
  status?: CalendarEventStatus | string;
}

export interface CalendarMonthPayload {
  year: number;
  month: number;
  icsUrl: string;
  events: CalendarEventItem[];
}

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