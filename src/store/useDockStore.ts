import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  AppIconKey,
  DockAppItem,
  DockEntry,
  DockFolderItem,
  DockSettings,
  PersistedDockState,
} from "../types/dock";
import { applyThemeTokens, DEFAULT_THEME } from "../utils/applyThemeTokens";

const DEFAULT_ENTRIES: DockEntry[] = [
  {
    id: "app-edge",
    kind: "app",
    name: "Edge",
    target: "msedge.exe",
    iconKey: "browser",
    accentHue: 205,
    isRunning: true,
  },
  {
    id: "app-chrome",
    kind: "app",
    name: "Chrome",
    target: "chrome.exe",
    iconKey: "browser",
    accentHue: 145,
    isRunning: true,
  },
  {
    id: "app-vscode",
    kind: "app",
    name: "VS Code",
    target: "code",
    iconKey: "code",
    accentHue: 215,
    isRunning: true,
  },
  {
    id: "app-explorer",
    kind: "app",
    name: "Files",
    target: "explorer.exe",
    iconKey: "explorer",
    accentHue: 235,
    isRunning: false,
  },
];

const DEFAULT_SETTINGS: DockSettings = {
  position: "bottom",
  edgeOffset: 10,
  axisOffset: 0,
  dockScale: 100,
  headerScale: 100,
  servicesScale: 100,
  mediaIslandScale: 100,
  islandPositions: {
    media: 50,
    services: 18,
    controls: 82,
  },
  cornerRadius: 22,
  reserveAppBar: false,
  reserveTopMenuSpace: true,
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
  iconDataUrl?: string | null;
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
  activeModal: "widgets" | "settings" | "add-app" | "start-menu" | null;

  hydrate: () => Promise<void>;
  persist: () => Promise<void>;
  setIsEditing: (editing: boolean) => void;
  setFileDialogOpen: (open: boolean) => void;
  addApp: (input: NewAppInput) => Promise<{ added: boolean; error?: string }>;
  importDesktopApps: () => Promise<number>;
  removeEntry: (entryId: string) => void;
  reorderEntries: (fromIndex: number, toIndex: number) => void;
  launchApp: (app: DockAppItem) => Promise<"launched" | "restored" | "minimized">;
  syncRunningApps: () => Promise<void>;
  setOpenFolder: (folderId: string | null) => void;
  setDraggedApp: (appId: string | null) => void;
  setHoveredTarget: (targetId: string | null) => void;
  groupAppsIntoFolder: (sourceAppId: string, targetId: string) => void;
  renameFolder: (folderId: string, newName: string) => void;
  ejectAppFromFolder: (folderId: string, appId: string) => void;
  openContextMenu: (x: number, y: number) => void;
  closeContextMenu: () => void;
  setActiveModal: (modal: "widgets" | "settings" | "add-app" | "start-menu" | null) => void;
  dismissOverlays: () => void;
  updateSettings: (partial: Partial<DockSettings>) => void;
  quitDock: () => Promise<void>;
}

function normalizeTarget(raw: string): string {
  return raw.trim().replace(/^"+|"+$/g, "").toLowerCase();
}

export function isAppInEntries(entries: DockEntry[], target: string): boolean {
  const norm = normalizeTarget(target);
  if (!norm) return false;
  for (const entry of entries) {
    if (entry.kind === "app") {
      if (normalizeTarget(entry.target) === norm) return true;
    } else {
      for (const child of entry.apps) {
        if (normalizeTarget(child.target) === norm) return true;
      }
    }
  }
  return false;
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
          const needsDefaultCleanup =
            typeof localStorage !== "undefined" &&
            localStorage.getItem("auradock_migrated_defaults_v3") !== "1";

          let initialEntries = parsed.entries;
          if (needsDefaultCleanup) {
            initialEntries = parsed.entries.filter(
              (entry) => entry.id !== "folder-games" && entry.id !== "app-android-studio"
            );
            try {
              localStorage.setItem("auradock_migrated_defaults_v3", "1");
            } catch {
              // Ignore storage errors
            }
          }

          const mergedSettings: DockSettings = {
            ...DEFAULT_SETTINGS,
            ...parsed.settings,
            reserveTopMenuSpace: parsed.settings?.reserveTopMenuSpace ?? true,
            islandPositions: {
              ...DEFAULT_SETTINGS.islandPositions,
              ...parsed.settings?.islandPositions,
            },
            theme: {
              ...DEFAULT_THEME,
              ...parsed.settings?.theme,
            },
          };
          applyThemeTokens(mergedSettings.theme);
          set({
            entries: initialEntries,
            settings: mergedSettings,
          });
          if (needsDefaultCleanup && initialEntries.length !== parsed.entries.length) {
            get().persist();
          }
        }
      }
    } catch {
      // Fallback to default entries when running in browser preview
    }

    const forceReextract =
      typeof localStorage !== "undefined" &&
      localStorage.getItem("auradock_icon_v2") !== "1";

    // Backfill original Windows icons for any pinned apps missing iconDataUrl
    const currentEntries = get().entries;
    const missingApps: { id: string; target: string }[] = [];
    for (const entry of currentEntries) {
      if (entry.kind === "app" && (!entry.iconDataUrl || forceReextract)) {
        missingApps.push({ id: entry.id, target: entry.target });
      } else if (entry.kind === "folder") {
        for (const child of entry.apps) {
          if (!child.iconDataUrl || forceReextract) {
            missingApps.push({ id: child.id, target: child.target });
          }
        }
      }
    }

    if (forceReextract && typeof localStorage !== "undefined") {
      try {
        localStorage.setItem("auradock_icon_v2", "1");
      } catch {
        // Ignore storage errors
      }
    }

    if (missingApps.length > 0) {
      let updatedAny = false;
      const resolvedMap = new Map<string, string>();
      await Promise.all(
        missingApps.map(async ({ id, target }) => {
          try {
            const url = await invoke<string | null>("resolve_app_icon", { target });
            if (url) {
              resolvedMap.set(id, url);
              updatedAny = true;
            }
          } catch {
            // Ignore outside Tauri
          }
        })
      );

      if (updatedAny) {
        set((state) => ({
          entries: state.entries.map((entry) => {
            if (entry.kind === "app") {
              const url = resolvedMap.get(entry.id);
              return url ? { ...entry, iconDataUrl: url } : entry;
            }
            return {
              ...entry,
              apps: entry.apps.map((child) => {
                const url = resolvedMap.get(child.id);
                return url ? { ...child, iconDataUrl: url } : child;
              }),
            };
          }),
        }));
        void get().persist();
      }
    }
  },

  persist: async () => {
    const { entries, settings } = get();
    const payload = JSON.stringify({ entries, settings } satisfies PersistedDockState);
    try {
      await invoke("save_dock_state", { payload });
      let source = "dock";
      try {
        source = getCurrentWebviewWindow().label;
      } catch {
        // Ignore outside Tauri runtime
      }
      await emit("dock-state-updated", { source });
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
    const trimmedTarget = input.target.trim().replace(/^"+|"+$/g, "");
    if (!trimmedName || !trimmedTarget) {
      return { added: false, error: "Please provide an app path or command." };
    }

    if (isAppInEntries(get().entries, trimmedTarget)) {
      return { added: false, error: `${trimmedName} is already in your dock.` };
    }

    const newId = `app-${Date.now()}`;
    const newEntry: DockAppItem = {
      id: newId,
      kind: "app",
      name: trimmedName,
      target: trimmedTarget,
      args: input.args,
      iconKey: input.iconKey,
      iconDataUrl: input.iconDataUrl ?? undefined,
      accentHue: input.accentHue,
      isRunning: false,
    };

    // Collapse modal and pin immediately so the first click always succeeds
    set((state) => ({
      entries: [...state.entries, newEntry],
      activeModal: null,
      contextMenu: { open: false, x: 0, y: 0 },
    }));
    await get().persist();

    // Resolve native executable icon in the background if not already provided
    if (!input.iconDataUrl) {
      try {
        const extracted = await invoke<string | null>("resolve_app_icon", {
          target: trimmedTarget,
        });
        if (extracted) {
          set((state) => ({
            entries: state.entries.map((entry) =>
              entry.kind === "app" && entry.id === newId
                ? { ...entry, iconDataUrl: extracted }
                : entry
            ),
          }));
          void get().persist();
        }
      } catch {
        // Keep fallback vector icon
      }
    }

    return { added: true };
  },

  importDesktopApps: async () => {
    interface DesktopAppItem {
      name: string;
      target: string;
      iconDataUrl?: string | null;
    }
    const items = await invoke<DesktopAppItem[]>("get_desktop_apps").catch(() => []);
    if (!items.length) return 0;

    const current = get().entries;
    const toAdd: DockAppItem[] = [];
    let offset = 0;

    for (const item of items) {
      if (isAppInEntries([...current, ...toAdd], item.target)) continue;
      offset += 1;
      toAdd.push({
        id: `app-${Date.now()}-${offset}`,
        kind: "app",
        name: item.name,
        target: item.target,
        iconKey: "explorer",
        iconDataUrl: item.iconDataUrl ?? undefined,
        accentHue: (200 + offset * 25) % 360,
        isRunning: false,
      });
    }

    if (toAdd.length > 0) {
      set((state) => ({
        entries: [...state.entries, ...toAdd],
      }));
      await get().persist();
    }
    return toAdd.length;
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
    if (get().isEditing) return "launched";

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

    let outcome: "launched" | "restored" | "minimized" = "launched";
    try {
      const res = await invoke<string>("launch_app_target", {
        target: app.target,
        args: app.args ?? [],
      });
      if (res === "minimized" || res === "restored" || res === "launched") {
        outcome = res;
      }
    } catch {
      // Safe no-op in web preview
    }
    await get().persist();
    window.setTimeout(() => void get().syncRunningApps(), 1200);
    return outcome;
  },

  syncRunningApps: async () => {
    const runningList = await invoke<string[]>("get_running_apps").catch(() => null);
    if (!runningList) return;
    const runningSet = new Set(runningList.map((s) => s.toLowerCase()));

    const matchesRunning = (target: string, name: string): boolean => {
      const clean = target.trim().replace(/^"+|"+$/g, "").toLowerCase();
      const base = clean.split(/[\\/]/).pop() ?? clean;
      if (runningSet.has(base)) return true;
      if (!base.endsWith(".exe") && !base.includes(":") && runningSet.has(`${base}.exe`)) {
        return true;
      }
      if (clean.includes("spotify") && runningSet.has("spotify.exe")) return true;
      if (clean.includes("steam") && runningSet.has("steam.exe")) return true;
      if (clean.includes("xbox") && runningSet.has("xboxapp.exe")) return true;
      const normName = name.trim().toLowerCase().replace(/\s+/g, "");
      if (normName && runningSet.has(`${normName}.exe`)) return true;
      return false;
    };

    let changed = false;
    const nextEntries = get().entries.map((entry) => {
      if (entry.kind === "app") {
        const running = matchesRunning(entry.target, entry.name);
        if (running !== entry.isRunning) {
          changed = true;
          return { ...entry, isRunning: running };
        }
        return entry;
      }
      let folderChanged = false;
      const nextApps = entry.apps.map((child) => {
        const running = matchesRunning(child.target, child.name);
        if (running !== child.isRunning) {
          folderChanged = true;
          changed = true;
          return { ...child, isRunning: running };
        }
        return child;
      });
      return folderChanged ? { ...entry, apps: nextApps } : entry;
    });

    if (changed) {
      set({ entries: nextEntries });
    }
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
    set((state) => {
      const nextSettings: DockSettings = {
        ...state.settings,
        ...partial,
        ...(partial.position !== undefined && partial.axisOffset === undefined
          ? { axisOffset: 0 }
          : {}),
      };
      if (partial.theme !== undefined) {
        applyThemeTokens(nextSettings.theme);
      }
      return { settings: nextSettings };
    });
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