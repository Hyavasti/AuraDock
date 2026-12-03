export type AppIconKey =
  | "explorer"
  | "terminal"
  | "browser"
  | "code"
  | "notes"
  | "music"
  | "mail"
  | "calendar";

export type DockPosition =
  | "bottom"
  | "bottom-left"
  | "bottom-right"
  | "top"
  | "top-left"
  | "top-right"
  | "left"
  | "left-top"
  | "left-bottom"
  | "right"
  | "right-top"
  | "right-bottom";

export interface DockAppItem {
  id: string;
  kind: "app";
  name: string;
  target: string;
  args?: string[];
  iconKey: AppIconKey;
  iconDataUrl?: string;
  accentHue: number;
  isRunning: boolean;
}

export interface DockFolderItem {
  id: string;
  kind: "folder";
  name: string;
  apps: DockAppItem[];
}

export type DockEntry = DockAppItem | DockFolderItem;

export interface TopIslandPositions {
  services: number; // 2..98 percentage across top bar
  media: number; // 2..98 percentage across top bar
  controls: number; // 2..98 percentage across top bar
}

export type ClockDesignId =
  | "minimal-digital"
  | "stacked-hero"
  | "analog-glass"
  | "split-pill"
  | "retro-matrix";

export type FontStyleId =
  | "modern-sans"
  | "geometric-display"
  | "technical-mono"
  | "editorial-serif"
  | "rounded-soft";

export interface DockThemeSettings {
  containerHue: number; // 0..360
  containerChroma: number; // 0..0.08
  containerOpacity: number; // 0.15..0.90
  accentHue: number; // 0..360
  clockDesign?: ClockDesignId;
  fontStyle?: FontStyleId;
}

export interface DockSettings {
  position: DockPosition;
  edgeOffset: number; // 4px to 48px away from the docked screen edge
  axisOffset: number; // -120px to +120px minor adjustment along the docked edge
  dockScale: number; // 75% to 135% overall dock size multiplier
  headerScale: number; // 75% to 135% top controls island size multiplier
  servicesScale: number; // 75% to 135% currency & usage rate island size multiplier
  mediaIslandScale: number; // 75% to 135% top-center Now Playing island size multiplier
  islandPositions: TopIslandPositions;
  cornerRadius: number;
  reserveAppBar: boolean;
  reserveTopMenuSpace?: boolean;
  autoHide: boolean;
  accentHue: number;
  theme?: DockThemeSettings;
}

export interface PersistedDockState {
  entries: DockEntry[];
  settings: DockSettings;
}