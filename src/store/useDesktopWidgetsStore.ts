import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import type {
  DesktopNoteItem,
  DesktopWidgetConfig,
  DesktopWidgetId,
  DesktopWidgetSizeMode,
} from "../types/desktopWidgets";

export const DESKTOP_WIDGETS_KV = "auradock_desktop_widgets_v1";
export const DESKTOP_NOTES_KV = "auradock_desktop_notes_v1";

export const DEFAULT_DESKTOP_WIDGETS: Record<DesktopWidgetId, DesktopWidgetConfig> = {
  clock: {
    id: "clock",
    enabled: false,
    style: "minimal-typography",
    sizeMode: "compact",
    x: 64,
    y: 84,
    width: 300,
    height: 150,
    opacity: 0.45,
    locked: false,
    snapToGrid: true,
  },
  calendar: {
    id: "calendar",
    enabled: false,
    style: "monthly-grid",
    sizeMode: "expanded",
    x: 64,
    y: 260,
    width: 320,
    height: 330,
    opacity: 0.55,
    locked: false,
    snapToGrid: true,
  },
  weather: {
    id: "weather",
    enabled: false,
    style: "detailed-card",
    sizeMode: "expanded",
    x: 410,
    y: 84,
    width: 300,
    height: 210,
    opacity: 0.55,
    locked: false,
    snapToGrid: true,
  },
  notes: {
    id: "notes",
    enabled: false,
    style: "sticky-card",
    sizeMode: "expanded",
    x: 410,
    y: 316,
    width: 300,
    height: 260,
    opacity: 0.62,
    locked: false,
    snapToGrid: true,
  },
};

const DEFAULT_NOTES: DesktopNoteItem[] = [
  {
    id: "note-welcome",
    title: "Quick Scratchpad",
    content: "Pin tasks, reminders, or ideas right on your desktop.",
    checklist: [
      { id: "chk-1", text: "Customize desktop clock & font", done: true },
      { id: "chk-2", text: "Drag or resize widgets freely", done: false },
    ],
    accent: "oklch(0.78 0.14 230)",
    updatedAt: Date.now(),
  },
];

interface DesktopWidgetsStore {
  widgets: Record<DesktopWidgetId, DesktopWidgetConfig>;
  notes: DesktopNoteItem[];
  activeNoteId: string;
  hydrateDesktopWidgets: () => Promise<void>;
  updateDesktopWidget: (
    id: DesktopWidgetId,
    partial: Partial<DesktopWidgetConfig>
  ) => Promise<void>;
  pinWidgetToDesktop: (
    id: DesktopWidgetId,
    sizeMode?: DesktopWidgetSizeMode
  ) => Promise<void>;
  resetWidgetPosition: (id: DesktopWidgetId) => Promise<void>;
  setActiveNoteId: (id: string) => void;
  addNote: () => Promise<void>;
  updateNote: (id: string, partial: Partial<DesktopNoteItem>) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
}

function anyWidgetEnabled(widgets: Record<DesktopWidgetId, DesktopWidgetConfig>): boolean {
  return Object.values(widgets).some((w) => w.enabled);
}

let persistWidgetsTimer: number | null = null;

function getWindowLabelSafe(): string {
  try {
    return getCurrentWebviewWindow().label;
  } catch {
    return "dock";
  }
}

async function persistWidgetsNow(
  widgets: Record<DesktopWidgetId, DesktopWidgetConfig>,
  syncCanvas: boolean
): Promise<void> {
  await invoke("save_kv_state", {
    key: DESKTOP_WIDGETS_KV,
    payload: JSON.stringify(widgets),
  }).catch(() => {});
  if (syncCanvas) {
    await invoke("sync_wallpaper_canvas", {
      hasWidgets: anyWidgetEnabled(widgets),
    }).catch(() => {});
  }
  await emit("desktop-widgets-updated", { source: getWindowLabelSafe() }).catch(() => {});
}

function schedulePersistWidgets(
  widgets: Record<DesktopWidgetId, DesktopWidgetConfig>,
  syncCanvas: boolean
): void {
  if (syncCanvas) {
    if (persistWidgetsTimer) window.clearTimeout(persistWidgetsTimer);
    persistWidgetsTimer = null;
    void persistWidgetsNow(widgets, true);
    return;
  }
  if (persistWidgetsTimer) window.clearTimeout(persistWidgetsTimer);
  persistWidgetsTimer = window.setTimeout(() => {
    persistWidgetsTimer = null;
    void persistWidgetsNow(widgets, false);
  }, 220);
}

async function persistNotes(notes: DesktopNoteItem[]): Promise<void> {
  await invoke("save_kv_state", {
    key: DESKTOP_NOTES_KV,
    payload: JSON.stringify(notes),
  }).catch(() => {});
  await emit("desktop-notes-updated", notes).catch(() => {});
}

export const useDesktopWidgetsStore = create<DesktopWidgetsStore>((set, get) => ({
  widgets: DEFAULT_DESKTOP_WIDGETS,
  notes: DEFAULT_NOTES,
  activeNoteId: DEFAULT_NOTES[0].id,

  hydrateDesktopWidgets: async () => {
    try {
      const raw = await invoke<string | null>("load_kv_state", {
        key: DESKTOP_WIDGETS_KV,
      });
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<
          Record<DesktopWidgetId, Partial<DesktopWidgetConfig>>
        >;
        const merged: Record<DesktopWidgetId, DesktopWidgetConfig> = {
          clock: { ...DEFAULT_DESKTOP_WIDGETS.clock, ...parsed.clock },
          calendar: { ...DEFAULT_DESKTOP_WIDGETS.calendar, ...parsed.calendar },
          weather: { ...DEFAULT_DESKTOP_WIDGETS.weather, ...parsed.weather },
          notes: { ...DEFAULT_DESKTOP_WIDGETS.notes, ...parsed.notes },
        };
        set({ widgets: merged });
      }
    } catch {
      // Ignore outside Tauri
    }

    try {
      const rawNotes = await invoke<string | null>("load_kv_state", {
        key: DESKTOP_NOTES_KV,
      });
      if (rawNotes) {
        const parsedNotes = JSON.parse(rawNotes) as DesktopNoteItem[];
        if (Array.isArray(parsedNotes) && parsedNotes.length > 0) {
          set({
            notes: parsedNotes,
            activeNoteId: parsedNotes[0].id,
          });
        }
      }
    } catch {
      // Ignore outside Tauri
    }
  },

  updateDesktopWidget: async (id, partial) => {
    const current = get().widgets;
    const enabledChanged =
      typeof partial.enabled === "boolean" && partial.enabled !== current[id].enabled;
    const next: Record<DesktopWidgetId, DesktopWidgetConfig> = {
      ...current,
      [id]: { ...current[id], ...partial },
    };
    set({ widgets: next });
    schedulePersistWidgets(next, enabledChanged);
  },

  pinWidgetToDesktop: async (id, sizeMode) => {
    const current = get().widgets;
    const existing = current[id];
    const nextSize = sizeMode ?? existing.sizeMode;

    const next: Record<DesktopWidgetId, DesktopWidgetConfig> = {
      ...current,
      [id]: {
        ...existing,
        enabled: true,
        sizeMode: nextSize,
      },
    };
    set({ widgets: next });
    await persistWidgetsNow(next, true);
  },

  resetWidgetPosition: async (id) => {
    const def = DEFAULT_DESKTOP_WIDGETS[id];
    const current = get().widgets;
    const next: Record<DesktopWidgetId, DesktopWidgetConfig> = {
      ...current,
      [id]: {
        ...current[id],
        x: def.x,
        y: def.y,
        width: def.width,
        height: def.height,
        sizeMode: "compact",
      },
    };
    set({ widgets: next });
    await persistWidgetsNow(next, false);
  },

  setActiveNoteId: (id) => set({ activeNoteId: id }),

  addNote: async () => {
    const newNote: DesktopNoteItem = {
      id: `note-${Date.now()}`,
      title: "Untitled Note",
      content: "",
      checklist: [],
      accent: "oklch(0.78 0.14 230)",
      updatedAt: Date.now(),
    };
    const next = [newNote, ...get().notes];
    set({ notes: next, activeNoteId: newNote.id });
    await persistNotes(next);
  },

  updateNote: async (id, partial) => {
    const next = get().notes.map((n) =>
      n.id === id ? { ...n, ...partial, updatedAt: Date.now() } : n
    );
    set({ notes: next });
    await persistNotes(next);
  },

  deleteNote: async (id) => {
    const remaining = get().notes.filter((n) => n.id !== id);
    const next = remaining.length > 0 ? remaining : DEFAULT_NOTES;
    const active =
      get().activeNoteId === id ? next[0].id : get().activeNoteId;
    set({ notes: next, activeNoteId: active });
    await persistNotes(next);
  },
}));
