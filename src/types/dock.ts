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

export interface DockSettings {
  position: DockPosition;
  edgeOffset: number; // 4px to 48px away from the docked screen edge
  axisOffset: number; // -120px to +120px minor adjustment along the docked edge
  dockScale: number; // 75% to 135% overall dock size multiplier
  cornerRadius: number;
  reserveAppBar: boolean;
  autoHide: boolean;
  accentHue: number;
}

export interface PersistedDockState {
  entries: DockEntry[];
  settings: DockSettings;
}