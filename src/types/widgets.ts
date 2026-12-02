export type WidgetCategory =
  | 'Featured'
  | 'Time'
  | 'Weather'
  | 'Calendar'
  | 'Music'
  | 'System'
  | 'Crypto'
  | 'Stocks'
  | 'Social'
  | 'Apps';

export const WIDGET_CATEGORIES: ('All' | WidgetCategory)[] = [
  'All',
  'Featured',
  'Time',
  'Weather',
  'Calendar',
  'Music',
  'System',
  'Crypto',
  'Stocks',
  'Social',
  'Apps',
];

export type WidgetSize = 'compact' | 'standard' | 'wide';

export type WidgetCatalogId =
  | 'weather'
  | 'currency'
  | 'screentime'
  | 'storage'
  | 'systray'
  | 'media'
  | 'toggles'
  | 'volume'
  | 'notifications'
  | 'start'
  | 'calendar'
  | 'gmail'
  | 'tiktok'
  | 'facebook'
  | 'instagram'
  | 'youtube'
  | 'twitch'
  | 'markets';

export type WidgetPlacementTarget = 'services' | 'controls' | 'media' | 'dock';

export interface WidgetPreviewSample {
  headline: string;
  subline: string;
  badge?: string;
}

export interface WidgetCatalogEntry {
  id: WidgetCatalogId;
  name: string;
  description: string;
  category: WidgetCategory;
  tags: WidgetCategory[];
  defaultTarget: WidgetPlacementTarget;
  supportedSizes: WidgetSize[];
  defaultSize: WidgetSize;
  accentHue: number;
  sampleValues: Record<WidgetSize, WidgetPreviewSample>;
}

export interface ActiveWidgetConfig {
  id: WidgetCatalogId;
  enabled: boolean;
  size: WidgetSize;
  target: WidgetPlacementTarget;
  order: number;
}

export const WIDGET_CATALOG: WidgetCatalogEntry[] = [
  {
    id: 'weather',
    name: 'Weather & City',
    description: 'Live local or custom city temperature, conditions, humidity, and wind.',
    category: 'Weather',
    tags: ['Featured', 'Weather'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'compact',
    accentHue: 65,
    sampleValues: {
      compact: { headline: '28°C', subline: 'Clear' },
      standard: { headline: '28°C • Manila', subline: 'Partly Cloudy', badge: 'LIVE' },
      wide: { headline: '28°C • Manila', subline: 'Humidity 64% • Wind 11 km/h', badge: 'LIVE' },
    },
  },
  {
    id: 'currency',
    name: 'Currency FX',
    description: 'Live foreign exchange rates with instant multi-currency converter.',
    category: 'Crypto',
    tags: ['Featured', 'Crypto', 'Stocks'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'standard',
    accentHue: 155,
    sampleValues: {
      compact: { headline: '₱58.45', subline: 'USD' },
      standard: { headline: '1 USD = 58.45 PHP', subline: 'Live FX', badge: 'FX' },
      wide: { headline: '1 USD → ₱58.45 • €0.92', subline: 'Updated 2m ago', badge: 'LIVE' },
    },
  },
  {
    id: 'screentime',
    name: 'Screen Time',
    description: 'Daily active foreground app usage breakdown and focus hours.',
    category: 'Time',
    tags: ['Featured', 'Time', 'Apps'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'compact',
    accentHue: 230,
    sampleValues: {
      compact: { headline: '3h 42m', subline: 'Today' },
      standard: { headline: '3h 42m active', subline: 'VS Code • 1h 50m', badge: 'TODAY' },
      wide: { headline: '3h 42m total', subline: 'VS Code 50% • Edge 32% • Spotify 18%', badge: 'USAGE' },
    },
  },
  {
    id: 'storage',
    name: 'Disk Storage',
    description: 'Real-time drive capacity, free space, and low-disk alerts.',
    category: 'System',
    tags: ['System'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'compact',
    accentHue: 210,
    sampleValues: {
      compact: { headline: '68%', subline: 'C:' },
      standard: { headline: 'C: 312 GB free', subline: '68% used of 1 TB', badge: 'NVMe' },
      wide: { headline: 'C: 312 GB • S: 640 GB free', subline: 'All volumes healthy', badge: 'DISKS' },
    },
  },
  {
    id: 'systray',
    name: 'System Tray',
    description: 'Access background Windows tray icons directly from the top island.',
    category: 'Apps',
    tags: ['System', 'Apps'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard'],
    defaultSize: 'compact',
    accentHue: 245,
    sampleValues: {
      compact: { headline: 'Tray', subline: '4 icons' },
      standard: { headline: 'System Tray • 4', subline: 'Click to forward events', badge: 'WIN32' },
      wide: { headline: 'System Tray • 4', subline: 'Background utilities', badge: 'WIN32' },
    },
  },
  {
    id: 'media',
    name: 'Now Playing',
    description: 'Dynamic Island for Spotify and system media with playback controls.',
    category: 'Music',
    tags: ['Featured', 'Music'],
    defaultTarget: 'media',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'standard',
    accentHue: 145,
    sampleValues: {
      compact: { headline: 'Playing', subline: 'Spotify' },
      standard: { headline: 'Midnight City', subline: 'M83 • Spotify', badge: 'LIVE' },
      wide: { headline: 'Midnight City — M83', subline: "Hurry Up, We're Dreaming", badge: 'PLAYING' },
    },
  },
  {
    id: 'calendar',
    name: 'Unified Calendar',
    description: 'Monthly calendar split-pane with upcoming meetings and quick event creator.',
    category: 'Calendar',
    tags: ['Featured', 'Calendar', 'Time'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'standard',
    accentHue: 25,
    sampleValues: {
      compact: { headline: 'Dec 2', subline: '2 events' },
      standard: { headline: 'Design Sync • 14m', subline: '2:00 PM – 2:30 PM', badge: 'NEXT' },
      wide: { headline: 'Tue Dec 2 • Design Sync in 14m', subline: '3 events today • Meet link ready', badge: 'AGENDA' },
    },
  },
  {
    id: 'gmail',
    name: 'Gmail Inbox',
    description: 'Unread count badge and tabbed inbox popover (Unread, All, Starred).',
    category: 'Apps',
    tags: ['Featured', 'Apps'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'compact',
    accentHue: 18,
    sampleValues: {
      compact: { headline: '4', subline: 'Unread' },
      standard: { headline: '4 Unread • Gmail', subline: 'Latest: Release notes ready', badge: 'INBOX' },
      wide: { headline: '4 Unread • 2 Starred', subline: 'alex@studio.dev — Sprint review notes', badge: 'GMAIL' },
    },
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    description: 'Sign in to your TikTok creator account and track followers.',
    category: 'Social',
    tags: ['Featured', 'Social'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'compact',
    accentHue: 190,
    sampleValues: {
      compact: { headline: 'TikTok', subline: 'Connect' },
      standard: { headline: '@creator', subline: 'TikTok • Live followers', badge: 'TT' },
      wide: { headline: 'TikTok • @creator', subline: 'Sign in for live stats', badge: 'SOCIAL' },
    },
  },
  {
    id: 'facebook',
    name: 'Facebook',
    description: 'Sign in to your Facebook page or profile and track followers.',
    category: 'Social',
    tags: ['Social'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'compact',
    accentHue: 235,
    sampleValues: {
      compact: { headline: 'Facebook', subline: 'Connect' },
      standard: { headline: 'Page / Profile', subline: 'Facebook • Account', badge: 'FB' },
      wide: { headline: 'Facebook • Connected', subline: 'Sign in for live updates', badge: 'SOCIAL' },
    },
  },
  {
    id: 'instagram',
    name: 'Instagram',
    description: 'Sign in to your Instagram account and monitor follower growth.',
    category: 'Social',
    tags: ['Featured', 'Social'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'compact',
    accentHue: 340,
    sampleValues: {
      compact: { headline: 'Instagram', subline: 'Connect' },
      standard: { headline: '@studio', subline: 'Instagram • Followers', badge: 'IG' },
      wide: { headline: 'Instagram • @studio', subline: 'Sign in for live stats', badge: 'SOCIAL' },
    },
  },
  {
    id: 'youtube',
    name: 'YouTube',
    description: 'Sign in to YouTube Studio and track live subscriber counts.',
    category: 'Social',
    tags: ['Featured', 'Social'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'standard',
    accentHue: 25,
    sampleValues: {
      compact: { headline: 'YouTube', subline: 'Connect' },
      standard: { headline: '@channel', subline: 'YouTube • Subscribers', badge: 'YT' },
      wide: { headline: 'YouTube Studio • @channel', subline: 'Sign in for live subs', badge: 'SOCIAL' },
    },
  },
  {
    id: 'twitch',
    name: 'Twitch',
    description: 'Sign in to your Twitch channel and monitor stream followers.',
    category: 'Social',
    tags: ['Social'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'compact',
    accentHue: 280,
    sampleValues: {
      compact: { headline: 'Twitch', subline: 'Connect' },
      standard: { headline: 'Channel', subline: 'Twitch • Followers', badge: 'TW' },
      wide: { headline: 'Twitch • Live Dashboard', subline: 'Sign in for stream stats', badge: 'SOCIAL' },
    },
  },
  {
    id: 'markets',
    name: 'Crypto & Stocks',
    description: 'Live BTC, ETH, SOL, and equity ticker watchlist with 24h delta.',
    category: 'Crypto',
    tags: ['Featured', 'Crypto', 'Stocks'],
    defaultTarget: 'services',
    supportedSizes: ['compact', 'standard', 'wide'],
    defaultSize: 'standard',
    accentHue: 165,
    sampleValues: {
      compact: { headline: '$96.4K', subline: 'BTC' },
      standard: { headline: 'BTC $96,420', subline: '+2.4% (24h)', badge: 'BULL' },
      wide: { headline: 'BTC $96,420 +2.4% • NVDA $142.10 +1.8%', subline: '4 watchlist assets', badge: 'MARKETS' },
    },
  },
  {
    id: 'toggles',
    name: 'Quick Controls',
    description: 'Wi-Fi networks, Bluetooth devices, DND, Mic mute, and Keep Awake.',
    category: 'System',
    tags: ['System'],
    defaultTarget: 'controls',
    supportedSizes: ['compact', 'standard'],
    defaultSize: 'standard',
    accentHue: 215,
    sampleValues: {
      compact: { headline: 'Wi-Fi • BT', subline: 'Ready' },
      standard: { headline: 'Wi-Fi • BT • DND • Controls', subline: 'All radios online', badge: 'SYS' },
      wide: { headline: 'Wi-Fi • BT • DND • Controls', subline: 'All radios online', badge: 'SYS' },
    },
  },
  {
    id: 'volume',
    name: 'Master Volume',
    description: 'System audio percentage pill with vertical slider and mute toggle.',
    category: 'System',
    tags: ['System', 'Music'],
    defaultTarget: 'controls',
    supportedSizes: ['compact', 'standard'],
    defaultSize: 'compact',
    accentHue: 200,
    sampleValues: {
      compact: { headline: '72%', subline: 'Audio' },
      standard: { headline: 'Volume 72%', subline: 'Speakers (Realtek)', badge: 'OUT' },
      wide: { headline: 'Volume 72%', subline: 'Speakers (Realtek)', badge: 'OUT' },
    },
  },
  {
    id: 'notifications',
    name: 'Notifications',
    description: 'Windows notification center feed with unread badge and quick dismiss.',
    category: 'System',
    tags: ['System'],
    defaultTarget: 'controls',
    supportedSizes: ['compact', 'standard'],
    defaultSize: 'compact',
    accentHue: 235,
    sampleValues: {
      compact: { headline: '2', subline: 'Alerts' },
      standard: { headline: '2 Notifications', subline: 'DND Off • Action Center', badge: 'NEW' },
      wide: { headline: '2 Notifications', subline: 'DND Off • Action Center', badge: 'NEW' },
    },
  },
  {
    id: 'start',
    name: 'Power & Start',
    description: 'Device Sleep, Restart, Shut Down, and clean AuraDock exit.',
    category: 'System',
    tags: ['System'],
    defaultTarget: 'controls',
    supportedSizes: ['compact', 'standard'],
    defaultSize: 'compact',
    accentHue: 24,
    sampleValues: {
      compact: { headline: 'Power', subline: 'System' },
      standard: { headline: 'Sleep • Restart • Shut Down', subline: 'System power menu', badge: 'OS' },
      wide: { headline: 'Sleep • Restart • Shut Down', subline: 'System power menu', badge: 'OS' },
    },
  },
];

export const DEFAULT_ACTIVE_WIDGETS: ActiveWidgetConfig[] = [
  { id: 'weather', enabled: true, size: 'compact', target: 'services', order: 0 },
  { id: 'currency', enabled: true, size: 'standard', target: 'services', order: 1 },
  { id: 'screentime', enabled: true, size: 'compact', target: 'services', order: 2 },
  { id: 'storage', enabled: true, size: 'compact', target: 'services', order: 3 },
  { id: 'systray', enabled: true, size: 'compact', target: 'services', order: 4 },
  { id: 'media', enabled: true, size: 'standard', target: 'media', order: 5 },
  { id: 'toggles', enabled: true, size: 'standard', target: 'controls', order: 6 },
  { id: 'volume', enabled: true, size: 'compact', target: 'controls', order: 7 },
  { id: 'notifications', enabled: true, size: 'compact', target: 'controls', order: 8 },
  { id: 'start', enabled: true, size: 'compact', target: 'controls', order: 9 },
  { id: 'calendar', enabled: false, size: 'standard', target: 'services', order: 10 },
  { id: 'gmail', enabled: false, size: 'compact', target: 'services', order: 11 },
  { id: 'tiktok', enabled: false, size: 'compact', target: 'services', order: 12 },
  { id: 'facebook', enabled: false, size: 'compact', target: 'services', order: 13 },
  { id: 'instagram', enabled: false, size: 'compact', target: 'services', order: 14 },
  { id: 'youtube', enabled: false, size: 'standard', target: 'services', order: 15 },
  { id: 'twitch', enabled: false, size: 'compact', target: 'services', order: 16 },
  { id: 'markets', enabled: false, size: 'standard', target: 'services', order: 17 },
];
