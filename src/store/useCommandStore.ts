import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import type {
  AiConfigPublic,
  AiIntentResult,
  IndexedAppItem,
  IndexedFileItem,
} from '../types/command';
import { useDockStore } from './useDockStore';
import { useTelemetryStore } from './useTelemetryStore';
import { useWidgetStore } from './useWidgetStore';
import type { DockPosition } from '../types/dock';
import type { WidgetCatalogId, WidgetSize } from '../types/widgets';

interface CommandStore {
  query: string;
  apps: IndexedAppItem[];
  files: IndexedFileItem[];
  aiConfig: AiConfigPublic;
  aiIntent: AiIntentResult | null;
  aiLoading: boolean;
  aiError: string | null;
  selectedIndex: number;
  aiModalOpen: boolean;

  setAiModalOpen: (open: boolean) => void;
  setQuery: (q: string) => void;
  setSelectedIndex: (idx: number) => void;
  runSearch: (q: string) => Promise<void>;
  rebuildAppIndex: () => Promise<void>;
  loadAiConfig: () => Promise<void>;
  saveAiConfig: (input: {
    provider: string;
    apiKey?: string;
    model: string;
    endpoint: string;
  }) => Promise<void>;
  triggerAiIntent: (prompt: string) => Promise<void>;
  executeAiIntent: (intent: AiIntentResult) => Promise<void>;
}

export const useCommandStore = create<CommandStore>((set) => ({
  query: '',
  apps: [],
  files: [],
  aiConfig: {
    provider: 'ollama',
    apiKeySet: false,
    model: 'llama3.2',
    endpoint: 'http://localhost:11434/api/chat',
  },
  aiIntent: null,
  aiLoading: false,
  aiError: null,
  selectedIndex: 0,
  aiModalOpen: false,

  setAiModalOpen: (open) => set({ aiModalOpen: open }),
  setQuery: (q) => set({ query: q, selectedIndex: 0, aiError: null }),
  setSelectedIndex: (idx) => set({ selectedIndex: Math.max(0, idx) }),

  runSearch: async (q) => {
    const trimmed = q.trim();
    const [apps, files] = await Promise.all([
      invoke<IndexedAppItem[]>('search_indexed_apps', { query: trimmed }).catch(() => []),
      trimmed.length >= 1
        ? invoke<IndexedFileItem[]>('search_local_files', { query: trimmed }).catch(() => [])
        : Promise.resolve([]),
    ]);
    set({ apps, files, aiIntent: null });
  },

  rebuildAppIndex: async () => {
    const apps = await invoke<IndexedAppItem[]>('rebuild_app_index').catch(() => []);
    set({ apps: apps.slice(0, 12) });
  },

  loadAiConfig: async () => {
    const aiConfig = await invoke<AiConfigPublic>('get_ai_config').catch(() => ({
      provider: 'ollama',
      apiKeySet: false,
      model: 'llama3.2',
      endpoint: 'http://localhost:11434/api/chat',
    }));
    set({ aiConfig });
  },

  saveAiConfig: async (input) => {
    const aiConfig = await invoke<AiConfigPublic>('save_ai_config', {
      provider: input.provider,
      apiKey: input.apiKey ?? null,
      model: input.model,
      endpoint: input.endpoint,
    });
    set({ aiConfig });
  },

  triggerAiIntent: async (prompt) => {
    set({ aiLoading: true, aiError: null, aiIntent: null });
    try {
      const aiIntent = await invoke<AiIntentResult>('parse_ai_intent', { prompt });
      set({ aiIntent, aiLoading: false });
    } catch (err) {
      set({
        aiLoading: false,
        aiError: String(err).replace(/^Error:\s*/i, ''),
      });
    }
  },

  executeAiIntent: async (intent) => {
    const p = intent.params ?? {};

    if (intent.tool === 'update_dock_settings') {
      const patch: Record<string, unknown> = {};
      if (typeof p.cornerRadius === 'number') patch.cornerRadius = p.cornerRadius;
      if (typeof p.dockScale === 'number') patch.dockScale = p.dockScale;
      if (typeof p.edgeOffset === 'number') patch.edgeOffset = p.edgeOffset;
      if (typeof p.autoHide === 'boolean') patch.autoHide = p.autoHide;
      if (typeof p.position === 'string') patch.position = p.position as DockPosition;
      useDockStore.getState().updateSettings(patch);
      await emit('dock-state-updated', { source: 'command' }).catch(() => {});
    } else if (intent.tool === 'toggle_hardware') {
      const target = String(p.target ?? '');
      if (target === 'volume' && typeof p.percent === 'number') {
        await useTelemetryStore.getState().setVolume(p.percent);
      } else if (
        target === 'wifi' ||
        target === 'bluetooth' ||
        target === 'dnd' ||
        target === 'mic_mute' ||
        target === 'keep_awake' ||
        target === 'desktop_icons'
      ) {
        const toggleKey =
          target === 'mic_mute'
            ? 'mic'
            : target === 'keep_awake'
              ? 'keepAwake'
              : target === 'desktop_icons'
                ? 'desktopIcons'
                : target;
        const hw = useTelemetryStore.getState().hardware;
        const curVal =
          toggleKey === 'wifi'
            ? hw.wifiEnabled
            : toggleKey === 'bluetooth'
              ? hw.bluetoothEnabled
              : toggleKey === 'mic'
                ? hw.micMuted
                : toggleKey === 'keepAwake'
                  ? hw.keepAwake
                  : toggleKey === 'desktopIcons'
                    ? hw.desktopIconsVisible
                    : hw.dndEnabled;
        const desired = typeof p.enabled === 'boolean' ? p.enabled : !curVal;
        await useTelemetryStore.getState().toggleHardware(toggleKey, desired);
      }
    } else if (intent.tool === 'manage_widgets') {
      const id = String(p.id ?? '') as WidgetCatalogId;
      const store = useWidgetStore.getState();
      const existing = store.widgets.find((w) => w.id === id);
      if (existing) {
        if (typeof p.enabled === 'boolean' && existing.enabled !== p.enabled) {
          await store.toggleWidget(id);
        }
        if (typeof p.size === 'string') {
          await store.setWidgetSize(id, p.size as WidgetSize);
        }
      }
    } else if (intent.tool === 'system_action') {
      const action = String(p.action ?? '');
      if (action === 'sleep' || action === 'restart' || action === 'shutdown') {
        await invoke('system_power_action', { action });
      } else if (action === 'launch_app' && typeof p.target === 'string') {
        const apps = await invoke<IndexedAppItem[]>('search_indexed_apps', {
          query: p.target,
        });
        if (apps[0]) {
          await invoke('launch_app_target', { target: apps[0].target, args: [] });
        }
      }
    }

    await invoke('hide_command_bar').catch(() => {});
  },
}));
