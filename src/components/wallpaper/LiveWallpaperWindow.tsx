import React, { useEffect, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useDockStore } from "../../store/useDockStore";
import { useDesktopWidgetsStore } from "../../store/useDesktopWidgetsStore";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { DesktopWidgetFrame } from "./DesktopWidgetFrame";
import { DesktopClockWidget } from "./widgets/DesktopClockWidget";
import { DesktopCalendarWidget } from "./widgets/DesktopCalendarWidget";
import { DesktopWeatherWidget } from "./widgets/DesktopWeatherWidget";
import { DesktopNotesWidget } from "./widgets/DesktopNotesWidget";
import type { DesktopWidgetId } from "../../types/desktopWidgets";

const LIVE_WALLPAPER_KV = "auradock_live_wallpaper_v1";

const WIDGET_TITLES: Record<DesktopWidgetId, string> = {
  clock: "Clock",
  calendar: "Calendar",
  weather: "Weather",
  notes: "Notes",
};

export const LiveWallpaperWindow: React.FC = () => {
  const [liveActive, setLiveActive] = useState<boolean>(false);
  const [source, setSource] = useState<string>("");
  const containerRef = useRef<HTMLDivElement>(null);

  const hydrateDock = useDockStore((s) => s.hydrate);
  const {
    widgets,
    hydrateDesktopWidgets,
    updateDesktopWidget,
  } = useDesktopWidgetsStore();
  const refreshWeather = useTelemetryStore((s) => s.refreshWeather);
  const refreshCalendar = useTelemetryStore((s) => s.refreshCalendar);

  useEffect(() => {
    void hydrateDock();
    void hydrateDesktopWidgets();
    void refreshWeather();
    void refreshCalendar();

    void invoke<string | null>("load_kv_state", { key: LIVE_WALLPAPER_KV })
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw) as { active?: boolean; source?: string };
          setLiveActive(Boolean(parsed.active && parsed.source));
          if (parsed.source) setSource(parsed.source);
        }
      })
      .catch(() => {});

    let unlistenLive: (() => void) | undefined;
    void listen<string>("live-wallpaper-updated", (event) => {
      if (event.payload) {
        setLiveActive(true);
        setSource(event.payload);
      } else {
        setLiveActive(false);
        setSource("");
      }
    }).then((fn) => {
      unlistenLive = fn;
    });

    let unlistenWidgets: (() => void) | undefined;
    void listen<{ source?: string }>("desktop-widgets-updated", (event) => {
      if (event.payload?.source !== "wallpaper") {
        void hydrateDesktopWidgets();
      }
    }).then((fn) => {
      unlistenWidgets = fn;
    });

    let unlistenNotes: (() => void) | undefined;
    void listen("desktop-notes-updated", () => {
      void hydrateDesktopWidgets();
    }).then((fn) => {
      unlistenNotes = fn;
    });

    let unlistenDock: (() => void) | undefined;
    void listen("dock-state-updated", () => {
      void hydrateDock();
    }).then((fn) => {
      unlistenDock = fn;
    });

    const refreshTimer = window.setInterval(() => {
      void refreshWeather();
      void refreshCalendar();
    }, 300000);

    return () => {
      unlistenLive?.();
      unlistenWidgets?.();
      unlistenNotes?.();
      unlistenDock?.();
      window.clearInterval(refreshTimer);
    };
  }, [hydrateDock, hydrateDesktopWidgets, refreshWeather, refreshCalendar]);

  // Sync bounding rects of enabled desktop widgets so Rust only disables click-through over widget cards
  useEffect(() => {
    const syncRects = () => {
      const root = containerRef.current;
      if (!root) return;
      const nodes = root.querySelectorAll<HTMLElement>("[data-desktop-widget]");
      const rects: [number, number, number, number][] = [];
      nodes.forEach((node) => {
        const r = node.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          rects.push([r.left - 4, r.top - 4, r.right + 4, r.bottom + 4]);
        }
      });
      void invoke("sync_wallpaper_widget_rects", { rects }).catch(() => {});
    };

    const raf = requestAnimationFrame(syncRects);
    window.addEventListener("resize", syncRects);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", syncRects);
    };
  }, [widgets]);

  const renderBackground = () => {
    if (!liveActive || !source) return null;

    if (!source.startsWith("preset:")) {
      const isGif = source.toLowerCase().endsWith(".gif");
      const mediaUrl = convertFileSrc(source);
      if (isGif) {
        return <img src={mediaUrl} alt="" className="h-full w-full object-cover" />;
      }
      return (
        <video
          src={mediaUrl}
          autoPlay
          loop
          muted
          playsInline
          className="h-full w-full object-cover"
        />
      );
    }

    const preset = source.replace("preset:", "");
    return (
      <div className="h-full w-full bg-[oklch(0.11_0.015_250)]">
        {preset === "aurora" && (
          <div
            style={{
              background:
                "radial-gradient(circle at 20% 30%, oklch(0.38 0.14 210 / 0.55), transparent 55%), radial-gradient(circle at 80% 70%, oklch(0.34 0.14 155 / 0.45), transparent 55%), radial-gradient(circle at 50% 50%, oklch(0.24 0.08 255 / 0.6), oklch(0.10 0.015 250))",
            }}
            className="h-full w-full animate-[pulse_12s_ease-in-out_infinite]"
          />
        )}
        {preset === "topography" && (
          <div
            style={{
              background:
                "radial-gradient(circle at 75% 25%, oklch(0.42 0.14 45 / 0.48), transparent 52%), radial-gradient(circle at 25% 75%, oklch(0.36 0.12 195 / 0.45), transparent 55%), oklch(0.11 0.015 240)",
            }}
            className="h-full w-full animate-[pulse_14s_ease-in-out_infinite]"
          />
        )}
        {preset === "silk" && (
          <div
            style={{
              background:
                "radial-gradient(circle at 30% 60%, oklch(0.38 0.13 335 / 0.42), transparent 55%), radial-gradient(circle at 75% 30%, oklch(0.35 0.12 245 / 0.5), transparent 55%), oklch(0.11 0.015 260)",
            }}
            className="h-full w-full animate-[pulse_10s_ease-in-out_infinite]"
          />
        )}
      </div>
    );
  };

  const renderDesktopWidget = (id: DesktopWidgetId) => {
    const cfg = widgets[id];
    if (!cfg?.enabled) return null;
    return (
      <DesktopWidgetFrame
        key={id}
        config={cfg}
        title={WIDGET_TITLES[id]}
        onUpdate={(partial) => void updateDesktopWidget(id, partial)}
      >
        {id === "clock" && <DesktopClockWidget config={cfg} />}
        {id === "calendar" && <DesktopCalendarWidget config={cfg} />}
        {id === "weather" && <DesktopWeatherWidget config={cfg} />}
        {id === "notes" && <DesktopNotesWidget config={cfg} />}
      </DesktopWidgetFrame>
    );
  };

  return (
    <main
      ref={containerRef}
      className="fixed inset-0 h-screen w-screen overflow-hidden bg-transparent"
    >
      <div className="pointer-events-none absolute inset-0">{renderBackground()}</div>
      {(["clock", "calendar", "weather", "notes"] as DesktopWidgetId[]).map(
        renderDesktopWidget
      )}
    </main>
  );
};
