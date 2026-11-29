import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import {
  AppIconKey,
  DockAppItem,
  DockEntry,
  DockFolderItem,
  DockSettings,
  PersistedDockState,
} from "../types/dock";

const DEFAULT_ENTRIES: DockEntry[] = [
  {
    id: "app-explorer",
    kind: "app",
    name: "Files",
    target: "explorer.exe",
    iconKey: "explorer",
    accentHue: 235,
    isRunning: true,
  },
  {
    id: "app-browser",
    kind: "app",
    name: "Browser",
    target: "msedge.exe",
    iconKey: "browser",
    accentHue: 205,
    isRunning: true,
  },
  {
    id: "app-terminal",
    kind: "app",
    name: "Terminal",
    target: "wt.exe",
    iconKey: "terminal",
    accentHue: 160,
    isRunning: true,
  },
  {
    id: "app-code",
    kind: "app",
    name: "Editor",
    target: "code",
    iconKey: "code",
    accentHue: 215,
    isRunning: false,
  },
  {
    id: "folder-comms",
    kind: "folder",
    name: "Workspace",
    apps: [
      {
        id: "app-notes",
        kind: "app",
        name: "Notes",
        target: "notepad.exe",
        iconKey: "notes",
        accentHue: 75,
        isRunning: false,
      },
      {
        id: "app-mail",
        kind: "app",
        name: "Mail",
        target: "mailto:",
        iconKey: "mail",
        accentHue: 245,
        isRunning: true,
      },
      {
        id: "app-calendar",
        kind: "app",
        name: "Calendar",
        target: "outlookcal:",
        iconKey: "calendar",
        accentHue: 25,
        isRunning: false,
      },
    ],
  },
  {
    id: "app-music",
    kind: "app",
    name: "Media",
    target: "mswindowsmusic:",
    iconKey: "music",
    accentHue: 345,
    isRunning: false,
  },
];

const DEFAULT_SETTINGS: DockSettings = {
  position: "bottom",
  edgeOffset: 10,
  axisOffset: 0,
  dockScale: 100,
  cornerRadius: 22,
  reserveAppBar: false,
  autoHide: false,
  accentHue: 230,
};

interface ContextMenuState {
  open: boolean;
  x: number;
  y: number;
}

export interface NewAppInput {
  name: string;
  target: string;
  args?: string[];
  iconKey: AppIconKey;
  accentHue: number;
}

interface DockStore {
  entries: DockEntry[];
  settings: DockSettings;
  isEditing: boolean;
  isFileDialogOpen: boolean;
  openFolderId: string | null;
  draggedAppId: string | null;
  hoveredTargetId: string | null;
  contextMenu: ContextMenuState;
  activeModal: "widgets" | "settings" | "add-app" | null;

  hydrate: () => Promise<void>;
  persist: () => Promise<void>;
  setIsEditing: (editing: boolean) => void;
  setFileDialogOpen: (open: boolean) => void;
  addApp: (input: NewAppInput) => Promise<void>;
  removeEntry: (entryId: string) => void;
  reorderEntries: (fromIndex: number, toIndex: number) => void;
  launchApp: (app: DockAppItem) => Promise<void>;
  setOpenFolder: (folderId: string | null) => void;
  setDraggedApp: (appId: string | null) => void;
  setHoveredTarget: (targetId: string | null) => void;
  groupAppsIntoFolder: (sourceAppId: string, targetId: string) => void;
  renameFolder: (folderId: string, newName: string) => void;
  ejectAppFromFolder: (folderId: string, appId: string) => void;
  openContextMenu: (x: number, y: number) => void;
  closeContextMenu: () => void;
  setActiveModal: (modal: "widgets" | "settings" | "add-app" | null) => void;
  dismissOverlays: () => void;
  updateSettings: (partial: Partial<DockSettings>) => void;
  quitDock: () => Promise<void>;
}

let persistTimer: number | null = null;

export const useDockStore = create<DockStore>((set, get) => ({
  entries: DEFAULT_ENTRIES,
  settings: DEFAULT_SETTINGS,
  isEditing: false,
  isFileDialogOpen: false,
  openFolderId: null,
  draggedAppId: null,
  hoveredTargetId: null,
  contextMenu: { open: false, x: 0, y: 0 },
  activeModal: null,

  hydrate: async () => {
    try {
      const raw = await invoke<string | null>("load_dock_state");
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedDockState;
        if (Array.isArray(parsed.entries) && parsed.entries.length > 0) {
          set({
            entries: parsed.entries,
            settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
          });
        }
      }
    } catch {
      // Fallback to default entries when running in browser preview
    }
  },

  persist: async () => {
    const { entries, settings } = get();
    const payload = JSON.stringify({ entries, settings } satisfies PersistedDockState);
    try {
      await invoke("save_dock_state", { payload });
    } catch {
      // Ignore outside Tauri runtime
    }
  },

  setIsEditing: (editing) =>
    set({
      isEditing: editing,
      openFolderId: null,
      contextMenu: { open: false, x: 0, y: 0 },
      activeModal: null,
    }),

  setFileDialogOpen: (open) => set({ isFileDialogOpen: open }),

  addApp: async (input) => {
    const trimmedName = input.name.trim();
    const trimmedTarget = input.target.trim();
    if (!trimmedName || !trimmedTarget) return;

    let iconDataUrl: string | undefined;
    try {
      const extracted = await invoke<string | null>("resolve_app_icon", {
        target: trimmedTarget,
      });
      if (extracted) {
        iconDataUrl = extracted;
      }
    } catch {
      // Fallback to vector icon
    }

    const newEntry: DockAppItem = {
      id: `app-${Date.now()}`,
      kind: "app",
      name: trimmedName,
      target: trimmedTarget,
      args: input.args,
      iconKey: input.iconKey,
      iconDataUrl,
      accentHue: input.accentHue,
      isRunning: false,
    };

    set((state) => ({
      entries: [...state.entries, newEntry],
      activeModal: null,
      contextMenu: { open: false, x: 0, y: 0 },
    }));
    void get().persist();
  },

  removeEntry: (entryId) => {
    set((state) => ({
      entries: state.entries.filter((e) => e.id !== entryId),
      openFolderId: state.openFolderId === entryId ? null : state.openFolderId,
    }));
    void get().persist();
  },

  reorderEntries: (fromIndex, toIndex) => {
    if (fromIndex === toIndex) return;
    set((state) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.entries.length ||
        toIndex >= state.entries.length
      ) {
        return state;
      }
      const next = [...state.entries];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return { entries: next };
    });
    void get().persist();
  },

  launchApp: async (app) => {
    if (get().isEditing) return;

    set((state) => ({
      entries: state.entries.map((entry) => {
        if (entry.kind === "app" && entry.id === app.id) {
          return { ...entry, isRunning: true };
        }
        if (entry.kind === "folder") {
          return {
            ...entry,
            apps: entry.apps.map((child) =>
              child.id === app.id ? { ...child, isRunning: true } : child
            ),
          };
        }
        return entry;
      }),
      openFolderId: null,
      contextMenu: { open: false, x: 0, y: 0 },
      activeModal: null,
    }));

    try {
      await invoke("launch_app_target", {
        target: app.target,
        args: app.args ?? [],
      });
    } catch {
      // Safe no-op in web preview
    }
    await get().persist();
  },

  setOpenFolder: (folderId) =>
    set({
      openFolderId: folderId,
      contextMenu: { open: false, x: 0, y: 0 },
      activeModal: null,
    }),

  setDraggedApp: (appId) => set({ draggedAppId: appId }),
  setHoveredTarget: (targetId) => set({ hoveredTargetId: targetId }),

  groupAppsIntoFolder: (sourceAppId, targetId) => {
    if (sourceAppId === targetId) return;
    const { entries } = get();

    const sourceApp = entries.find(
      (e): e is DockAppItem => e.kind === "app" && e.id === sourceAppId
    );
    if (!sourceApp) return;

    const targetEntry = entries.find((e) => e.id === targetId);
    if (!targetEntry) return;

    const withoutSource = entries.filter((e) => e.id !== sourceAppId);
    let createdFolderId: string | null = null;

    const updatedEntries = withoutSource.map((entry): DockEntry => {
      if (entry.id !== targetId) return entry;

      if (entry.kind === "folder") {
        createdFolderId = entry.id;
        return {
          ...entry,
          apps: [...entry.apps, sourceApp],
        };
      }

      createdFolderId = `folder-${Date.now()}`;
      const newFolder: DockFolderItem = {
        id: createdFolderId,
        kind: "folder",
        name: "Group",
        apps: [entry, sourceApp],
      };
      return newFolder;
    });

    set({
      entries: updatedEntries,
      draggedAppId: null,
      hoveredTargetId: null,
      openFolderId: createdFolderId,
      contextMenu: { open: false, x: 0, y: 0 },
      activeModal: null,
    });
    void get().persist();
  },

  renameFolder: (folderId, newName) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    set((state) => ({
      entries: state.entries.map((entry) =>
        entry.kind === "folder" && entry.id === folderId
          ? { ...entry, name: trimmed }
          : entry
      ),
    }));
    void get().persist();
  },

  ejectAppFromFolder: (folderId, appId) => {
    const { entries } = get();
    const folder = entries.find(
      (e): e is DockFolderItem => e.kind === "folder" && e.id === folderId
    );
    if (!folder) return;

    const ejectedApp = folder.apps.find((a) => a.id === appId);
    if (!ejectedApp) return;

    const remainingApps = folder.apps.filter((a) => a.id !== appId);
    const nextEntries: DockEntry[] = [];

    for (const entry of entries) {
      if (entry.id !== folderId) {
        nextEntries.push(entry);
        continue;
      }
      if (remainingApps.length === 1) {
        nextEntries.push(remainingApps[0]);
      } else if (remainingApps.length > 1) {
        nextEntries.push({ ...folder, apps: remainingApps });
      }
      nextEntries.push(ejectedApp);
    }

    set({
      entries: nextEntries,
      openFolderId: remainingApps.length > 1 ? folderId : null,
    });
    void get().persist();
  },

  openContextMenu: (x, y) =>
    set({
      contextMenu: { open: true, x, y },
      openFolderId: null,
      activeModal: null,
    }),

  closeContextMenu: () =>
    set((state) =>
      state.contextMenu.open
        ? { contextMenu: { open: false, x: 0, y: 0 } }
        : state
    ),

  setActiveModal: (modal) =>
    set({
      activeModal: modal,
      contextMenu: { open: false, x: 0, y: 0 },
      openFolderId: null,
    }),

  dismissOverlays: () => {
    if (get().isFileDialogOpen) return;
    set({
      openFolderId: null,
      contextMenu: { open: false, x: 0, y: 0 },
      activeModal: null,
    });
  },

  updateSettings: (partial) => {
    set((state) => ({
      settings: {
        ...state.settings,
        ...partial,
        ...(partial.position !== undefined && partial.axisOffset === undefined
          ? { axisOffset: 0 }
          : {}),
      },
    }));
    if (persistTimer) window.clearTimeout(persistTimer);
    persistTimer = window.setTimeout(() => {
      void get().persist();
    }, 250);
  },

  quitDock: async () => {
    try {
      await invoke("quit_dock_cleanly");
    } catch {
      window.close();
    }
  },
}));