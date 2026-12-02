import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { RefreshCw, Search, Sparkles, X } from 'lucide-react';
import { useCommandStore } from '../../store/useCommandStore';
import { useDockStore } from '../../store/useDockStore';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { useWidgetStore } from '../../store/useWidgetStore';
import { evaluateCommandInline } from '../../utils/commandEvaluators';
import type { CommandResultItem } from '../../types/command';
import { CommandResultList } from './CommandResultList';
import { CommandPreviewPane } from './CommandPreviewPane';

const SYSTEM_TOGGLES: {
  id: string;
  title: string;
  subtitle: string;
  target: NonNullable<CommandResultItem['toggleTarget']>;
}[] = [
  { id: 'tgl-wifi', title: 'Toggle Wi-Fi', subtitle: 'Enable or disable wireless radio', target: 'wifi' },
  { id: 'tgl-bt', title: 'Toggle Bluetooth', subtitle: 'Enable or disable Bluetooth radio', target: 'bluetooth' },
  { id: 'tgl-dnd', title: 'Toggle Do Not Disturb', subtitle: 'Silence Windows notifications', target: 'dnd' },
  { id: 'tgl-mic', title: 'Toggle Mic Mute', subtitle: 'Mute or unmute default microphone', target: 'mic' },
  { id: 'tgl-awake', title: 'Toggle Keep Awake', subtitle: 'Prevent display sleep', target: 'keepAwake' },
  { id: 'tgl-desktop', title: 'Toggle Desktop Icons', subtitle: 'Show or hide desktop icons', target: 'desktopIcons' },
];

export const CommandBarWindow: React.FC = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  const {
    query,
    setQuery,
    apps,
    files,
    aiIntent,
    aiLoading,
    aiError,
    selectedIndex,
    setSelectedIndex,
    runSearch,
    rebuildAppIndex,
    triggerAiIntent,
    executeAiIntent,
  } = useCommandStore();

  const hydrateDock = useDockStore((s) => s.hydrate);
  const addApp = useDockStore((s) => s.addApp);
  const hydrateWidgets = useWidgetStore((s) => s.hydrateWidgets);
  const { fx, hardware, toggleHardware, refreshFxRates } = useTelemetryStore();

  const closeCommandBar = useCallback(async () => {
    await invoke('hide_command_bar').catch(() => {});
    await getCurrentWebviewWindow().hide().catch(() => {});
  }, []);

  useEffect(() => {
    void hydrateDock();
    void hydrateWidgets();
    void refreshFxRates();
    void runSearch('');
    inputRef.current?.focus();

    let unlisten: (() => void) | undefined;
    void listen('command-bar-opened', () => {
      setQuery('');
      void runSearch('');
      requestAnimationFrame(() => inputRef.current?.focus());
    }).then((fn) => {
      unlisten = fn;
    });

    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void closeCommandBar();
      }
    };
    window.addEventListener('keydown', onWindowKeyDown);

    return () => {
      unlisten?.();
      window.removeEventListener('keydown', onWindowKeyDown);
    };
  }, [hydrateDock, hydrateWidgets, refreshFxRates, runSearch, setQuery, closeCommandBar]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runSearch(query);
    }, 50);
    return () => window.clearTimeout(timer);
  }, [query, runSearch]);

  const inlineEval = useMemo(
    () => evaluateCommandInline(query, fx.rates, fx.base || 'USD'),
    [query, fx.rates, fx.base]
  );

  const items: CommandResultItem[] = useMemo(() => {
    const list: CommandResultItem[] = [];
    const q = query.trim().toLowerCase();

    if (inlineEval) {
      list.push({
        id: 'inline-eval',
        kind: 'eval',
        title: inlineEval.value,
        subtitle: inlineEval.label,
        badge: inlineEval.kind.toUpperCase(),
        evalResult: inlineEval,
      });
    }

    for (const app of apps) {
      list.push({
        id: app.id,
        kind: 'app',
        title: app.name,
        subtitle: app.target,
        badge: 'APP',
        iconDataUrl: app.iconDataUrl,
        app,
      });
    }

    for (const f of files) {
      list.push({
        id: `file-${f.path}`,
        kind: 'file',
        title: f.name,
        subtitle: f.path,
        badge: f.extension === 'folder' ? 'FOLDER' : f.extension ? f.extension.toUpperCase() : 'FILE',
        file: f,
      });
    }

    if (q.length > 0) {
      for (const t of SYSTEM_TOGGLES) {
        if (t.title.toLowerCase().includes(q) || t.subtitle.toLowerCase().includes(q)) {
          list.push({
            id: t.id,
            kind: 'toggle',
            title: t.title,
            subtitle: t.subtitle,
            badge: 'SYSTEM',
            toggleTarget: t.target,
          });
        }
      }
    }

    if (aiIntent) {
      list.unshift({
        id: 'ai-intent',
        kind: 'ai',
        title: aiIntent.summary,
        subtitle: `Ready via ${aiIntent.providerUsed}`,
        badge: 'AI',
        aiIntent,
      });
    }

    return list;
  }, [inlineEval, aiIntent, query, apps, files]);

  const activeItem = items[selectedIndex] ?? items[0] ?? null;

  const handleExecute = async (item: CommandResultItem) => {
    if (item.kind === 'eval' && item.evalResult) {
      await navigator.clipboard.writeText(item.evalResult.value).catch(() => {});
      await closeCommandBar();
      return;
    }
    if (item.kind === 'app' && item.app) {
      await invoke('launch_app_target', { target: item.app.target, args: [] }).catch(() => {});
      await closeCommandBar();
      return;
    }
    if (item.kind === 'file' && item.file) {
      await invoke('launch_app_target', { target: item.file.path, args: [] }).catch(() => {});
      await closeCommandBar();
      return;
    }
    if (item.kind === 'toggle' && item.toggleTarget) {
      const t = item.toggleTarget;
      const cur =
        t === 'wifi'
          ? hardware.wifiEnabled
          : t === 'bluetooth'
            ? hardware.bluetoothEnabled
            : t === 'mic'
              ? hardware.micMuted
              : t === 'keepAwake'
                ? hardware.keepAwake
                : t === 'desktopIcons'
                  ? hardware.desktopIconsVisible
                  : hardware.dndEnabled;
      await toggleHardware(t, !cur);
      await closeCommandBar();
      return;
    }
    if (item.kind === 'ai') {
      if (item.aiIntent) {
        await executeAiIntent(item.aiIntent);
      } else {
        await triggerAiIntent(query);
      }
    }
  };

  const handlePinApp = async (item: CommandResultItem) => {
    if (!item.app) return;
    await addApp({
      name: item.app.name,
      target: item.app.target,
      iconKey: 'terminal',
      accentHue: 225,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(Math.min(items.length - 1, selectedIndex + 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(Math.max(0, selectedIndex - 1));
      return;
    }
    if (e.key === 'Tab' && query.trim().length > 0) {
      e.preventDefault();
      void triggerAiIntent(query);
      return;
    }
    if (e.key === 'Enter' && activeItem) {
      e.preventDefault();
      void handleExecute(activeItem);
    }
  };

  return (
    <main
      onKeyDown={handleKeyDown}
      style={{
        background: 'oklch(0.15 0.014 250 / 0.86)',
        border: '1px solid oklch(1 0 0 / 0.16)',
      }}
      className="flex h-screen w-screen flex-col overflow-hidden rounded-[22px] text-[var(--text-primary)] backdrop-blur-2xl [text-shadow:0_1px_2px_oklch(0.05_0.01_250_/_0.85)]"
    >
      {/* Top Search Bar */}
      <div className="flex items-center gap-2.5 border-b border-white/12 px-4 py-3">
        <Search className="h-4 w-4 shrink-0 text-[var(--accent-active)]" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search apps & files on your PC, math, currency, or press Tab for AI..."
          className="min-w-0 flex-1 bg-transparent text-[13.5px] font-medium text-white placeholder:text-white/45 focus:outline-none"
        />
        {aiLoading && (
          <span className="flex items-center gap-1 rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
            <Sparkles className="h-3 w-3 animate-pulse" />
            <span>Thinking</span>
          </span>
        )}
        <button
          type="button"
          onClick={() => void closeCommandBar()}
          title="Close Search (Esc)"
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white/75 transition-colors hover:bg-white/20 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Inline Evaluator Banner */}
      {inlineEval && (
        <div className="flex items-center justify-between border-b border-white/10 bg-sky-500/10 px-4 py-2">
          <div className="text-[11px] text-white/75">{inlineEval.label}</div>
          <div className="font-mono text-[15px] font-bold tabular-nums text-sky-200">
            {inlineEval.value}
          </div>
        </div>
      )}

      {aiError && (
        <div className="border-b border-red-400/20 bg-red-500/15 px-4 py-1.5 text-[10.5px] text-red-200">
          {aiError}
        </div>
      )}

      {/* Split Pane Results + Preview */}
      <div className="flex min-h-0 flex-1">
        <div className="w-[56%] border-r border-white/10 p-2">
          <CommandResultList
            items={items}
            selectedIndex={selectedIndex}
            onSelect={setSelectedIndex}
            onExecute={(item) => void handleExecute(item)}
          />
        </div>
        <div className="w-[44%]">
          <CommandPreviewPane
            item={activeItem}
            onExecute={(item) => void handleExecute(item)}
            onPinApp={(item) => void handlePinApp(item)}
          />
        </div>
      </div>

      {/* Footer Hints */}
      <div className="flex items-center justify-between border-t border-white/10 px-4 py-1.5 text-[10px] text-white/60">
        <span>↑↓ Navigate • ↵ Open • Tab Ask AI • Esc Close</span>
        <button
          type="button"
          onClick={() => void rebuildAppIndex()}
          className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-white/75 hover:bg-white/10 hover:text-white"
        >
          <RefreshCw className="h-2.5 w-2.5" />
          <span>Re-index Apps</span>
        </button>
      </div>
    </main>
  );
};
