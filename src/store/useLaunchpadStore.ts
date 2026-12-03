import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";

export interface InstalledAppEntry {
  id: string;
  name: string;
  target: string;
  iconDataUrl?: string | null;
  category: string;
}

export interface LaunchpadFolder {
  kind: "folder";
  id: string;
  name: string;
  apps: InstalledAppEntry[];
}

export interface LaunchpadApp {
  kind: "app";
  id: string;
  name: string;
  target: string;
  iconDataUrl?: string | null;
}

export type LaunchpadEntry = LaunchpadApp | LaunchpadFolder;

const LAUNCHPAD_LAYOUT_KV = "auradock_launchpad_layout_v1";

interface LaunchpadStore {
  entries: LaunchpadEntry[];
  loading: boolean;
  hydrateLaunchpad: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
  reorderEntries: (fromId: string, toId: string) => Promise<void>;
  groupIntoFolder: (sourceId: string, targetId: string) => Promise<void>;
  renameFolder: (folderId: string, name: string) => Promise<void>;
}

async function persistLayout(entries: LaunchpadEntry[]) {
  await invoke("save_kv_state", {
    key: LAUNCHPAD_LAYOUT_KV,
    payload: JSON.stringify(entries),
  }).catch(() => {});
}

function mergeCatalog(
  saved: LaunchpadEntry[] | null,
  catalog: InstalledAppEntry[]
): LaunchpadEntry[] {
  if (!saved || saved.length === 0) {
    return catalog.map((a) => ({
      kind: "app",
      id: a.id,
      name: a.name,
      target: a.target,
      iconDataUrl: a.iconDataUrl,
    }));
  }

  const knownIds = new Set<string>();
  for (const item of saved) {
    if (item.kind === "app") {
      knownIds.add(item.id);
    } else {
      for (const child of item.apps) knownIds.add(child.id);
    }
  }

  const additions: LaunchpadEntry[] = catalog
    .filter((a) => !knownIds.has(a.id))
    .map((a) => ({
      kind: "app",
      id: a.id,
      name: a.name,
      target: a.target,
      iconDataUrl: a.iconDataUrl,
    }));

  return [...saved, ...additions];
}

export const useLaunchpadStore = create<LaunchpadStore>((set, get) => ({
  entries: [],
  loading: false,

  hydrateLaunchpad: async () => {
    set({ loading: true });
    try {
      const [rawLayout, catalog] = await Promise.all([
        invoke<string | null>("load_kv_state", { key: LAUNCHPAD_LAYOUT_KV }).catch(() => null),
        invoke<InstalledAppEntry[]>("get_installed_apps", { forceRefresh: false }).catch(() => []),
      ]);
      let saved: LaunchpadEntry[] | null = null;
      if (rawLayout) {
        try {
          saved = JSON.parse(rawLayout) as LaunchpadEntry[];
        } catch {
          saved = null;
        }
      }
      const merged = mergeCatalog(saved, catalog);
      set({ entries: merged, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  refreshCatalog: async () => {
    set({ loading: true });
    try {
      const catalog = await invoke<InstalledAppEntry[]>("get_installed_apps", {
        forceRefresh: true,
      }).catch(() => []);
      const merged = mergeCatalog(get().entries, catalog);
      set({ entries: merged, loading: false });
      await persistLayout(merged);
    } catch {
      set({ loading: false });
    }
  },

  reorderEntries: async (fromId, toId) => {
    if (fromId === toId) return;
    const list = [...get().entries];
    const fromIdx = list.findIndex((e) => e.id === fromId);
    const toIdx = list.findIndex((e) => e.id === toId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    set({ entries: list });
    await persistLayout(list);
  },

  groupIntoFolder: async (sourceId, targetId) => {
    if (sourceId === targetId) return;
    const list = [...get().entries];
    const sourceIdx = list.findIndex((e) => e.id === sourceId);
    const targetIdx = list.findIndex((e) => e.id === targetId);
    if (sourceIdx < 0 || targetIdx < 0) return;

    const source = list[sourceIdx];
    const target = list[targetIdx];
    if (source.kind !== "app") return;

    const sourceAsInstalled: InstalledAppEntry = {
      id: source.id,
      name: source.name,
      target: source.target,
      iconDataUrl: source.iconDataUrl,
      category: "Applications",
    };

    if (target.kind === "folder") {
      target.apps = [...target.apps, sourceAsInstalled];
      list.splice(sourceIdx, 1);
    } else {
      const targetAsInstalled: InstalledAppEntry = {
        id: target.id,
        name: target.name,
        target: target.target,
        iconDataUrl: target.iconDataUrl,
        category: "Applications",
      };
      const folder: LaunchpadFolder = {
        kind: "folder",
        id: `lp-folder-${Date.now()}`,
        name: "Folder",
        apps: [targetAsInstalled, sourceAsInstalled],
      };
      list[targetIdx] = folder;
      list.splice(sourceIdx, 1);
    }

    set({ entries: list });
    await persistLayout(list);
  },

  renameFolder: async (folderId, name) => {
    const next = get().entries.map((e) =>
      e.kind === "folder" && e.id === folderId ? { ...e, name } : e
    );
    set({ entries: next });
    await persistLayout(next);
  },
}));
