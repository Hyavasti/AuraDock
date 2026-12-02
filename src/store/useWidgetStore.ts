import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import {
  ActiveWidgetConfig,
  DEFAULT_ACTIVE_WIDGETS,
  WIDGET_CATALOG,
  WidgetCatalogId,
  WidgetPlacementTarget,
  WidgetSize,
} from '../types/widgets';

const WIDGETS_KV_KEY = 'auradock_widgets_v1';

interface WidgetStore {
  widgets: ActiveWidgetConfig[];
  hydrated: boolean;

  hydrateWidgets: () => Promise<void>;
  persistWidgets: () => Promise<void>;
  toggleWidget: (id: WidgetCatalogId, enabled?: boolean) => Promise<void>;
  setWidgetSize: (id: WidgetCatalogId, size: WidgetSize) => Promise<void>;
  setWidgetTarget: (id: WidgetCatalogId, target: WidgetPlacementTarget) => Promise<void>;
  moveWidget: (id: WidgetCatalogId, delta: -1 | 1) => Promise<void>;
  reorderActiveWidgets: (fromId: WidgetCatalogId, toId: WidgetCatalogId) => Promise<void>;
  isWidgetEnabled: (id: WidgetCatalogId) => boolean;
}

function mergeWithDefaults(parsed: ActiveWidgetConfig[]): ActiveWidgetConfig[] {
  const byId = new Map<WidgetCatalogId, ActiveWidgetConfig>();
  for (const item of parsed) {
    byId.set(item.id, item);
  }
  return DEFAULT_ACTIVE_WIDGETS.map((def, idx) => {
    const existing = byId.get(def.id);
    if (!existing) return { ...def, order: idx };
    const catalog = WIDGET_CATALOG.find((c) => c.id === def.id);
    const validSize =
      catalog && catalog.supportedSizes.includes(existing.size) ? existing.size : def.size;
    return {
      ...def,
      ...existing,
      size: validSize,
    };
  }).sort((a, b) => a.order - b.order);
}

export const useWidgetStore = create<WidgetStore>((set, get) => ({
  widgets: DEFAULT_ACTIVE_WIDGETS,
  hydrated: false,

  hydrateWidgets: async () => {
    try {
      const raw = await invoke<string | null>('load_kv_state', { key: WIDGETS_KV_KEY });
      if (raw) {
        const parsed = JSON.parse(raw) as ActiveWidgetConfig[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          set({ widgets: mergeWithDefaults(parsed), hydrated: true });
          return;
        }
      }
    } catch {
      // Fallback to defaults outside Tauri runtime
    }
    set({ hydrated: true });
  },

  persistWidgets: async () => {
    const payload = JSON.stringify(get().widgets);
    try {
      await invoke('save_kv_state', { key: WIDGETS_KV_KEY, payload });
      let source = 'dock';
      try {
        source = getCurrentWebviewWindow().label;
      } catch {
        // Ignore outside Tauri runtime
      }
      await emit('widgets-state-updated', { source });
    } catch {
      // Safe no-op outside Tauri runtime
    }
  },

  toggleWidget: async (id, forceEnabled) => {
    set((state) => {
      const targetWidget = state.widgets.find((w) => w.id === id);
      if (!targetWidget) return state;
      const nextEnabled = forceEnabled ?? !targetWidget.enabled;

      if (nextEnabled) {
        // Append newly enabled widget to the very end (like Edge bookmarks)
        const maxOrder = state.widgets
          .filter((w) => w.enabled && w.id !== id)
          .reduce((max, w) => Math.max(max, w.order), -1);
        const updated = state.widgets.map((w) =>
          w.id === id ? { ...w, enabled: true, order: maxOrder + 1 } : w
        );
        return { widgets: updated.sort((a, b) => a.order - b.order) };
      } else {
        // Remove and compact remaining enabled widgets forward
        const remainingEnabled = state.widgets
          .filter((w) => w.enabled && w.id !== id)
          .sort((a, b) => a.order - b.order);
        const orderMap = new Map<WidgetCatalogId, number>();
        remainingEnabled.forEach((w, idx) => orderMap.set(w.id, idx));
        let nextDisabledOrder = remainingEnabled.length;

        const updated = state.widgets.map((w) => {
          if (w.id === id) {
            return { ...w, enabled: false, order: 999 };
          }
          if (w.enabled) {
            return { ...w, order: orderMap.get(w.id) ?? w.order };
          }
          return { ...w, order: nextDisabledOrder++ };
        });
        return { widgets: updated.sort((a, b) => a.order - b.order) };
      }
    });
    await get().persistWidgets();
  },

  setWidgetSize: async (id, size) => {
    set((state) => ({
      widgets: state.widgets.map((w) => (w.id === id ? { ...w, size } : w)),
    }));
    await get().persistWidgets();
  },

  setWidgetTarget: async (id, target) => {
    set((state) => ({
      widgets: state.widgets.map((w) => (w.id === id ? { ...w, target } : w)),
    }));
    await get().persistWidgets();
  },

  moveWidget: async (id, delta) => {
    set((state) => {
      const target = state.widgets.find((w) => w.id === id);
      if (!target || !target.enabled) return state;

      const peers = state.widgets
        .filter((w) => w.enabled && w.target === target.target)
        .sort((a, b) => a.order - b.order);
      const idx = peers.findIndex((w) => w.id === id);
      const nextIdx = idx + delta;
      if (idx < 0 || nextIdx < 0 || nextIdx >= peers.length) return state;

      const reordered = [...peers];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(nextIdx, 0, moved);

      const newOrders = new Map<WidgetCatalogId, number>();
      reordered.forEach((w, i) => newOrders.set(w.id, i));

      return {
        widgets: state.widgets
          .map((w) => (newOrders.has(w.id) ? { ...w, order: newOrders.get(w.id)! } : w))
          .sort((a, b) => a.order - b.order),
      };
    });
    await get().persistWidgets();
  },

  reorderActiveWidgets: async (fromId, toId) => {
    if (fromId === toId) return;
    set((state) => {
      const list = [...state.widgets].sort((a, b) => a.order - b.order);
      const fromIdx = list.findIndex((w) => w.id === fromId);
      const toIdx = list.findIndex((w) => w.id === toId);
      if (fromIdx < 0 || toIdx < 0) return state;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return {
        widgets: list.map((w, idx) => ({ ...w, order: idx })),
      };
    });
    await get().persistWidgets();
  },

  isWidgetEnabled: (id) => get().widgets.some((w) => w.id === id && w.enabled),
}));
