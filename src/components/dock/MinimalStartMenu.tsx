import React, { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  EyeOff,
  FolderOpen,
  Grid,
  Moon,
  Pin,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Trash2,
} from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import type { IndexedAppItem } from "../../types/command";

interface MinimalStartMenuProps {
  onClose: () => void;
}

type PendingPower = "restart" | "shutdown" | null;

interface AppContextMenuState {
  app: IndexedAppItem;
  x: number;
  y: number;
}

const PINNED_START_APPS_KV = "auradock_start_pinned_apps_v2";

export const MinimalStartMenu: React.FC<MinimalStartMenuProps> = ({ onClose }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dockEntries = useDockStore((s) => s.entries);
  const addApp = useDockStore((s) => s.addApp);

  const [query, setQuery] = useState("");
  const [showAllApps, setShowAllApps] = useState(false);
  const [pinnedStartApps, setPinnedStartApps] = useState<IndexedAppItem[]>([]);
  const [pinnedHydrated, setPinnedHydrated] = useState(false);
  const [searchResults, setSearchResults] = useState<IndexedAppItem[]>([]);
  const [rebuilding, setRebuilding] = useState(false);
  const [confirmPower, setConfirmPower] = useState<PendingPower>(null);
  const [ctxMenu, setCtxMenu] = useState<AppContextMenuState | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    void invoke<string | null>("load_kv_state", { key: PINNED_START_APPS_KV })
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw) as IndexedAppItem[];
          if (Array.isArray(parsed)) {
            setPinnedStartApps(parsed);
            setPinnedHydrated(true);
            return;
          }
        }
        const initial: IndexedAppItem[] = dockEntries
          .filter((e) => e.kind === "app")
          .map((e) => ({
            id: e.id,
            name: e.name,
            target: e.target,
            iconDataUrl: e.iconDataUrl ?? null,
            source: "start_pinned",
          }));
        setPinnedStartApps(initial);
        setPinnedHydrated(true);
        void invoke("save_kv_state", {
          key: PINNED_START_APPS_KV,
          payload: JSON.stringify(initial),
        }).catch(() => {});
      })
      .catch(() => setPinnedHydrated(true));
  }, [dockEntries]);

  useEffect(() => {
    inputRef.current?.focus();
    const q = query.trim();
    if (!q && !showAllApps) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void invoke<IndexedAppItem[]>("search_indexed_apps", { query: q })
        .then((res) => setSearchResults(res))
        .catch(() => setSearchResults([]));
    }, 40);
    return () => window.clearTimeout(timer);
  }, [query, showAllApps]);

  const persistPinnedStart = async (next: IndexedAppItem[]) => {
    setPinnedStartApps(next);
    await invoke("save_kv_state", {
      key: PINNED_START_APPS_KV,
      payload: JSON.stringify(next),
    }).catch(() => {});
  };

  const displayApps = useMemo(() => {
    const q = query.trim();
    if (!q && !showAllApps) return pinnedStartApps;
    return searchResults.slice(0, 16);
  }, [query, showAllApps, pinnedStartApps, searchResults]);

  const launchApp = async (target: string) => {
    setCtxMenu(null);
    await invoke("launch_app_target", { target, args: [] }).catch(() => {});
    onClose();
  };

  const handleRebuild = async () => {
    setRebuilding(true);
    await invoke<IndexedAppItem[]>("rebuild_app_index").catch(() => []);
    if (query.trim() || showAllApps) {
      const res = await invoke<IndexedAppItem[]>("search_indexed_apps", {
        query: query.trim(),
      }).catch(() => []);
      setSearchResults(res);
    }
    setRebuilding(false);
  };

  const handlePower = async (action: "sleep" | "restart" | "shutdown") => {
    if ((action === "restart" || action === "shutdown") && confirmPower !== action) {
      setConfirmPower(action);
      return;
    }
    setConfirmPower(null);
    onClose();
    await invoke("system_power_action", { action }).catch(() => {});
  };

  const handleAppContextMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    app: IndexedAppItem
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current?.getBoundingClientRect();
    const relX = rect ? e.clientX - rect.left : 80;
    const relY = rect ? e.clientY - rect.top : 80;
    setCtxMenu({
      app,
      x: Math.min(Math.max(8, relX), 185),
      y: Math.min(Math.max(8, relY), 195),
    });
  };

  const handlePinToDock = async (app: IndexedAppItem) => {
    setCtxMenu(null);
    const res = await addApp({
      name: app.name,
      target: app.target,
      iconKey: "terminal",
      iconDataUrl: app.iconDataUrl ?? undefined,
      accentHue: 225,
    });
    if (!res.added && res.error) {
      setStatusMsg(res.error);
      window.setTimeout(() => setStatusMsg(null), 2200);
    }
  };

  const isAppPinnedToStart = (target: string) =>
    pinnedStartApps.some((a) => a.target.toLowerCase() === target.toLowerCase());

  const handlePinToStartMenu = async (app: IndexedAppItem) => {
    setCtxMenu(null);
    if (isAppPinnedToStart(app.target)) return;
    await persistPinnedStart([...pinnedStartApps, { ...app, source: "start_pinned" }]);
    setStatusMsg(`Pinned ${app.name} to Start Menu`);
    window.setTimeout(() => setStatusMsg(null), 1800);
  };

  const handleRemoveFromStartMenu = async (app: IndexedAppItem) => {
    setCtxMenu(null);
    const next = pinnedStartApps.filter(
      (a) => a.target.toLowerCase() !== app.target.toLowerCase()
    );
    await persistPinnedStart(next);
  };

  const handleOpenFileLocation = async (app: IndexedAppItem) => {
    setCtxMenu(null);
    await invoke("open_file_location", { target: app.target }).catch((err) => {
      setStatusMsg(String(err));
      window.setTimeout(() => setStatusMsg(null), 2200);
    });
  };

  const handleUninstall = async () => {
    setCtxMenu(null);
    await invoke("open_uninstall_settings").catch(() => {});
    onClose();
  };

  return (
    <div
      ref={containerRef}
      onClick={() => setCtxMenu(null)}
      className="relative flex w-[368px] flex-col gap-3 text-[var(--text-primary)] [text-shadow:0_1px_2px_oklch(0.05_0.01_250_/_0.85)]"
    >
      {/* Minimal Search Input + All Apps / Pinned Toggle */}
      <div className="flex items-center gap-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/14 bg-white/8 px-3 py-2">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--accent-active)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && displayApps[0]) {
                e.preventDefault();
                void launchApp(displayApps[0].target);
              }
            }}
            placeholder="Search apps..."
            className="min-w-0 flex-1 bg-transparent text-[12px] font-medium text-white placeholder:text-white/45 focus:outline-none"
          />
          <button
            type="button"
            title="Refresh installed apps"
            onClick={() => void handleRebuild()}
            className="cursor-pointer rounded p-0.5 text-white/55 hover:text-white"
          >
            <RefreshCw className={`h-3 w-3 ${rebuilding ? "animate-spin" : ""}`} />
          </button>
        </div>

        <button
          type="button"
          title={showAllApps ? "Show Pinned Apps" : "Browse All Apps to Pin"}
          onClick={() => setShowAllApps((v) => !v)}
          className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-2 text-[10.5px] font-medium transition-colors ${
            showAllApps
              ? "border-[var(--accent-active)] bg-sky-500/20 text-white"
              : "border-white/14 bg-white/8 text-white/80 hover:bg-white/14 hover:text-white"
          }`}
        >
          <Grid className="h-3 w-3" />
          <span>{showAllApps ? "Pinned" : "All"}</span>
        </button>
      </div>

      {statusMsg && (
        <div className="rounded-lg bg-white/10 px-2.5 py-1 text-[10.5px] text-sky-200">
          {statusMsg}
        </div>
      )}

      {/* Clean 4-Column Apps Grid */}
      <div className="grid max-h-[250px] min-h-[92px] grid-cols-4 gap-1.5 overflow-y-auto pr-0.5">
        {pinnedHydrated && displayApps.length === 0 ? (
          <div className="col-span-4 py-8 text-center text-[11px] text-white/55">
            {query.trim()
              ? "No matching apps found."
              : "No apps pinned. Click All or search to pin apps."}
          </div>
        ) : (
          displayApps.map((app) => (
            <button
              key={app.id}
              type="button"
              title={app.name}
              onClick={() => void launchApp(app.target)}
              onContextMenu={(e) => handleAppContextMenu(e, app)}
              className="group flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-transparent p-2 transition-all duration-150 hover:-translate-y-0.5 hover:border-white/14 hover:bg-white/10"
            >
              {app.iconDataUrl ? (
                <img
                  src={app.iconDataUrl}
                  alt=""
                  className="h-8 w-8 rounded-lg object-contain transition-transform group-hover:scale-105"
                />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/12 font-mono text-[11px] font-bold text-white/85">
                  {app.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <span className="w-full truncate text-center text-[10px] font-medium text-white/85">
                {app.name}
              </span>
            </button>
          ))
        )}
      </div>

      {/* Right-Click App Context Menu */}
      {ctxMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            left: `${ctxMenu.x}px`,
            top: `${ctxMenu.y}px`,
            background: "oklch(0.16 0.015 250 / 0.94)",
            border: "1px solid oklch(1 0 0 / 0.18)",
          }}
          className="absolute z-50 w-48 rounded-xl p-1 text-[11px] shadow-2xl backdrop-blur-2xl"
        >
          <button
            type="button"
            onClick={() => void handlePinToDock(ctxMenu.app)}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white/90 hover:bg-white/12"
          >
            <Pin className="h-3.5 w-3.5 text-sky-300" />
            <span>Pin to Dock</span>
          </button>
          {isAppPinnedToStart(ctxMenu.app.target) ? (
            <button
              type="button"
              onClick={() => void handleRemoveFromStartMenu(ctxMenu.app)}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white/90 hover:bg-white/12"
            >
              <EyeOff className="h-3.5 w-3.5 text-white/70" />
              <span>Remove from Start Menu</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handlePinToStartMenu(ctxMenu.app)}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white/90 hover:bg-white/12"
            >
              <Pin className="h-3.5 w-3.5 text-emerald-300" />
              <span>Pin to Start Menu</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleOpenFileLocation(ctxMenu.app)}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white/90 hover:bg-white/12"
          >
            <FolderOpen className="h-3.5 w-3.5 text-amber-300" />
            <span>Open File Location</span>
          </button>
          <button
            type="button"
            onClick={() => void handleUninstall()}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-red-200 hover:bg-red-500/20"
          >
            <Trash2 className="h-3.5 w-3.5 text-red-300" />
            <span>Uninstall</span>
          </button>
        </div>
      )}

      {/* Slim Footer: Windows Settings Icon + Minimal Power Controls */}
      <div className="flex items-center justify-between border-t border-white/10 pt-2">
        <button
          type="button"
          title="Windows Settings"
          onClick={() => {
            onClose();
            void invoke("launch_app_target", {
              target: "ms-settings:",
              args: [],
            }).catch(() => {});
          }}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Settings className="h-3.5 w-3.5 text-white/80" />
          <span>Settings</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Sleep"
            onClick={() => void handlePower("sleep")}
            className="cursor-pointer rounded-lg p-1.5 text-sky-300/85 transition-colors hover:bg-white/10 hover:text-sky-200"
          >
            <Moon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={confirmPower === "restart" ? "Click again to Restart" : "Restart"}
            onClick={() => void handlePower("restart")}
            className={`cursor-pointer rounded-lg px-1.5 py-1.5 text-[10px] font-medium transition-colors ${
              confirmPower === "restart"
                ? "bg-amber-500/25 text-amber-200"
                : "text-amber-300/85 hover:bg-white/10 hover:text-amber-200"
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={confirmPower === "shutdown" ? "Click again to Shut Down" : "Shut Down"}
            onClick={() => void handlePower("shutdown")}
            className={`cursor-pointer rounded-lg px-1.5 py-1.5 text-[10px] font-medium transition-colors ${
              confirmPower === "shutdown"
                ? "bg-red-500/30 text-red-200"
                : "text-red-300/85 hover:bg-red-500/15 hover:text-red-200"
            }`}
          >
            <Power className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
