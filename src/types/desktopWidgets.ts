export type DesktopWidgetId = "clock" | "calendar" | "weather" | "notes";

export type DesktopWidgetSizeMode = "compact" | "expanded" | "maximized";

export type DesktopClockStyle =
  | "flip-clock"
  | "minimal-typography"
  | "analog-dial"
  | "glass-ring"
  | "world-trio"
  | "neon-cyber"
  | "vertical-stack"
  | "binary-dots"
  | "editorial-serif";

export type DesktopCalendarStyle =
  | "compact-agenda"
  | "monthly-grid"
  | "full-planner";

export type DesktopWeatherStyle =
  | "compact-pill"
  | "detailed-card"
  | "maximized-forecast";

export type DesktopNotesStyle =
  | "sticky-card"
  | "checklist-board"
  | "maximized-board";

export interface DesktopWidgetConfig {
  id: DesktopWidgetId;
  enabled: boolean;
  style: string;
  sizeMode: DesktopWidgetSizeMode;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  locked: boolean;
  snapToGrid: boolean;
}

export interface DesktopChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface DesktopNoteItem {
  id: string;
  title: string;
  content: string;
  checklist: DesktopChecklistItem[];
  accent: string;
  updatedAt: number;
}
