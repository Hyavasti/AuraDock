import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  AppWindow,
  Calculator,
  Calendar,
  LayoutGrid,
  Mail,
  Power,
  Rocket,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { evaluateCommandInline } from "../../utils/commandEvaluators";
import type { InstalledAppEntry } from "../../store/useLaunchpadStore";

interface SpotlightEntry {
  id: string;
  title: string;
  subtitle: string;
  category: "Calculator" | "Application" | "Calendar" | "Gmail" | "Action";
  iconDataUrl?: string | null;
  run: () => Promise<void> | void;
}

export const SpotlightModal: React.FC = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [installedApps, setInstalledApps] = useState<InstalledAppEntry[]>([]);

  const entries = useDockStore((s) => s.entries);
  const hydrateDock = useDockStore((s) => s.hydrate);
  const {
    fx,
    calendar,
    gmail,
    hardware,
    toggleHardware,
    refreshFxRates,
    refreshCalendar,
    refreshGmail,
  } = useTelemetryStore();

  const closeSpotlight = useCallback(async () => {
    await invoke("hide_command_bar").catch(() => {});
    await getCurrentWebviewWindow().hide().catch(() => {});
  }, []);

  useEffect(() => {
    void hydrateDock();
    void refreshFxRates();
    void refreshCalendar();
    void refreshGmail();
    void invoke<InstalledAppEntry[]>("get_installed_apps", { forceRefresh: false })
      .then((res) => setInstalledApps(res))
      .catch(() => {});

    let unlistenOpen: (() => void) | undefined;
    void listen("command-bar-opened", () => {
      setQuery("");
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }).then((fn) => {
      unlistenOpen = fn;
    });

    return () => {
      unlistenOpen?.();
    };
  }, [hydrateDock, refreshFxRates, refreshCalendar, refreshGmail]);

  const results = useMemo<SpotlightEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const out: SpotlightEntry[] = [];

    // 1. Live math & currency conversion
    if (q) {
      const evalRes = evaluateCommandInline(query, fx.rates, fx.base);
      if (evalRes) {
        out.push({
          id: "spotlight-eval",
          title: evalRes.value,
          subtitle: evalRes.detail,
          category: "Calculator",
          run: async () => {
            await navigator.clipboard?.writeText(evalRes.value).catch(() => {});
            await closeSpotlight();
          },
        });
      }
    }

    // 2. Pinned dock apps + installed Start Menu apps
    const seenTargets = new Set<string>();
    for (const entry of entries) {
      if (entry.kind === "app") {
        if (!q || entry.name.toLowerCase().includes(q)) {
          seenTargets.add(entry.target.toLowerCase());
          out.push({
            id: `dock-${entry.id}`,
            title: entry.name,
            subtitle: "Pinned Dock App",
            category: "Application",
            iconDataUrl: entry.iconDataUrl,
            run: async () => {
              await closeSpotlight();
              await invoke("launch_app", { target: entry.target }).catch(() => {});
            },
          });
        }
      }
    }

    for (const app of installedApps) {
      if (seenTargets.has(app.target.toLowerCase())) continue;
      if (!q || app.name.toLowerCase().includes(q)) {
        out.push({
          id: app.id,
          title: app.name,
          subtitle: "Application",
          category: "Application",
          iconDataUrl: app.iconDataUrl,
          run: async () => {
            await closeSpotlight();
            await invoke("launch_app", { target: app.target }).catch(() => {});
          },
        });
      }
      if (out.length >= 16) break;
    }

    // 3. Upcoming Calendar events
    if (q) {
      for (const ev of calendar.events) {
        if (ev.title.toLowerCase().includes(q) || ev.date.includes(q)) {
          out.push({
            id: `cal-${ev.id}`,
            title: ev.title,
            subtitle: `${ev.date} • ${ev.startTime}`,
            category: "Calendar",
            run: async () => {
              await closeSpotlight();
            },
          });
        }
      }

      // 4. Gmail inbox / messages
      if (
        gmail.connected &&
        (gmail.email.toLowerCase().includes(q) || "gmail".includes(q) || "mail".includes(q))
      ) {
        out.push({
          id: "gmail-inbox",
          title: gmail.email || "Gmail Inbox",
          subtitle: `${gmail.unreadCount} unread in Gmail`,
          category: "Gmail",
          run: async () => {
            await closeSpotlight();
            await invoke("open_service_login_window", {
              service: "Gmail",
              url: "https://mail.google.com",
              accountKey: "default",
              accountLabel: gmail.email || "Gmail",
            }).catch(() => {});
          },
        });
      }
      for (const msg of gmail.messages) {
        if (
          msg.subject.toLowerCase().includes(q) ||
          msg.sender.toLowerCase().includes(q)
        ) {
          out.push({
            id: `gmail-msg-${msg.id}`,
            title: msg.subject || "(No Subject)",
            subtitle: `From: ${msg.sender}`,
            category: "Gmail",
            run: async () => {
              await closeSpotlight();
              await invoke("open_service_login_window", {
                service: "Gmail",
                url: msg.openUrl || "https://mail.google.com",
                accountKey: "default",
                accountLabel: gmail.email || "Gmail",
              }).catch(() => {});
            },
          });
        }
      }
    }

    // 5. System & AuraDock Actions
    const actions: SpotlightEntry[] = [
      {
        id: "act-launchpad",
        title: "Toggle Launchpad",
        subtitle: "Open full-screen application launcher (F4)",
        category: "Action",
        run: async () => {
          await closeSpotlight();
          await invoke("toggle_launchpad").catch(() => {});
        },
      },
      {
        id: "act-gallery",
        title: "Open Widget Gallery",
        subtitle: "Customize AuraDock widgets, clocks, fonts & wallpapers",
        category: "Action",
        run: async () => {
          await closeSpotlight();
          await invoke("open_widget_gallery_window").catch(() => {});
        },
      },
      {
        id: "act-desktop-icons",
        title: "Toggle Desktop Icons",
        subtitle: hardware.desktopIconsVisible ? "Currently Visible" : "Currently Hidden",
        category: "Action",
        run: async () => {
          await closeSpotlight();
          await toggleHardware("desktopIcons", !hardware.desktopIconsVisible);
        },
      },
      {
        id: "act-empty-trash",
        title: "Empty Trash",
        subtitle: "Empty Windows Recycle Bin",
        category: "Action",
        run: async () => {
          await closeSpotlight();
          await invoke("empty_recycle_bin").catch(() => {});
        },
      },
      {
        id: "act-sleep",
        title: "Sleep",
        subtitle: "Put Windows to sleep",
        category: "Action",
        run: async () => {
          await closeSpotlight();
          await invoke("system_power_action", { action: "sleep" }).catch(() => {});
        },
      },
      {
        id: "act-restart",
        title: "Restart",
        subtitle: "Restart Windows PC",
        category: "Action",
        run: async () => {
          await closeSpotlight();
          await invoke("system_power_action", { action: "restart" }).catch(() => {});
        },
      },
      {
        id: "act-shutdown",
        title: "Shut Down",
        subtitle: "Shut down Windows PC",
        category: "Action",
        run: async () => {
          await closeSpotlight();
          await invoke("system_power_action", { action: "shutdown" }).catch(() => {});
        },
      },
    ];

    for (const act of actions) {
      if (!q || act.title.toLowerCase().includes(q) || act.subtitle.toLowerCase().includes(q)) {
        out.push(act);
      }
    }

    return out.slice(0, 14);
  }, [
    query,
    fx,
    entries,
    installedApps,
    calendar.events,
    gmail,
    hardware.desktopIconsVisible,
    toggleHardware,
    closeSpotlight,
  ]);

  const safeIdx = Math.min(selectedIdx, Math.max(0, results.length - 1));

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      void closeSpotlight();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => (results.length > 0 ? (i + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) =>
        results.length > 0 ? (i - 1 + results.length) % results.length : 0
      );
    } else if (e.key === "Enter" && results[safeIdx]) {
      e.preventDefault();
      void results[safeIdx].run();
    }
  };

  const renderIcon = (item: SpotlightEntry) => {
    if (item.iconDataUrl) {
      return (
        <img
          src={item.iconDataUrl}
          alt={item.title}
          className="h-6 w-6 rounded-md object-contain"
        />
      );
    }
    switch (item.category) {
      case "Calculator":
        return <Calculator className="h-4.5 w-4.5 text-[var(--accent-active)]" />;
      case "Calendar":
        return <Calendar className="h-4.5 w-4.5 text-amber-300" />;
      case "Gmail":
        return <Mail className="h-4.5 w-4.5 text-rose-300" />;
      case "Action":
        if (item.id === "act-launchpad") return <Rocket className="h-4.5 w-4.5 text-emerald-300" />;
        if (item.id === "act-empty-trash") return <Trash2 className="h-4.5 w-4.5 text-red-300" />;
        if (item.id === "act-gallery") return <LayoutGrid className="h-4.5 w-4.5 text-sky-300" />;
        return <Power className="h-4.5 w-4.5 text-white/75" />;
      default:
        return <AppWindow className="h-4.5 w-4.5 text-white/75" />;
    }
  };

  return (
    <div
      onKeyDown={handleKeyDown}
      style={{
        background: "oklch(0.16 0.015 250 / 0.86)",
        border: "1px solid oklch(0.92 0.01 250 / 0.14)",
      }}
      className="mx-auto flex h-full w-full max-w-[640px] flex-col overflow-hidden rounded-2xl text-white shadow-2xl backdrop-blur-2xl"
    >
      {/* Search Header */}
      <div
        style={{ borderBottom: "1px solid oklch(0.92 0.01 250 / 0.12)" }}
        className="flex items-center gap-3 px-4 py-3"
      >
        <Search className="h-4.5 w-4.5 shrink-0 text-[var(--accent-active)]" />
        <input
          ref={inputRef}
          autoFocus
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIdx(0);
          }}
          placeholder="Spotlight Search — apps, math, 250 usd to php, calendar, actions..."
          className="flex-1 bg-transparent text-sm text-white placeholder:text-white/45 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => void closeSpotlight()}
          className="cursor-pointer rounded-md p-1 text-white/55 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Results */}
      <div className="flex-1 overflow-y-auto p-2">
        {results.length === 0 ? (
          <div className="py-12 text-center text-xs text-white/50">
            No results matching "{query}"
          </div>
        ) : (
          <div className="space-y-1">
            {results.map((item, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => void item.run()}
                  style={
                    active
                      ? { background: "oklch(0.78 0.12 230 / 0.22)" }
                      : undefined
                  }
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-white/8"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/8">
                      {renderIcon(item)}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-semibold text-white">
                        {item.title}
                      </div>
                      <div className="truncate text-[10.5px] text-white/60">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-white/8 px-2 py-0.5 text-[9.5px] font-medium text-white/60">
                    {item.category}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
