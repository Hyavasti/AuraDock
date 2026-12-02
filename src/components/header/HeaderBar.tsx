import React, { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { motion } from "framer-motion";
import {
  LayoutGrid,
  Pencil,
  Plus,
  Power,
  Settings2,
  SlidersHorizontal,
} from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { useWidgetStore } from "../../store/useWidgetStore";
import { MediaWidget } from "../widgets/MediaWidget";
import { WidgetStrip } from "../widgets/WidgetStrip";
import { QuickTogglesWidget } from "../widgets/QuickTogglesWidget";
import { VolumeWidget } from "../widgets/VolumeWidget";
import { NotificationsWidget } from "../widgets/NotificationsWidget";
import { StartMenuWidget } from "../widgets/StartMenuWidget";
import { DockSettingsPanel } from "../modals/DockSettingsPanel";
import { WidgetGalleryModal } from "../modals/WidgetGalleryModal";

function formatMinimalTime(date: Date): string {
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

type IslandKey = "media" | "services" | "controls";

const TRANSLUCENT_ISLAND_STYLE: React.CSSProperties = {
  background: "oklch(0.14 0.01 250 / 0.24)",
  border: "1px solid oklch(1 0 0 / 0.08)",
  boxShadow: "0 4px 16px oklch(0.04 0.01 250 / 0.16)",
};

function anchorTransform(pct: number): string {
  return pct >= 88 ? "translateX(-100%)" : pct <= 12 ? "translateX(0%)" : "translateX(-50%)";
}

function anchorOrigin(pct: number): string {
  return pct >= 88 ? "top right" : pct <= 12 ? "top left" : "top center";
}

function getIntervalPx(pct: number, width: number, winW: number): [number, number] {
  const x = (pct / 100) * winW;
  if (pct >= 88) return [x - width, x];
  if (pct <= 12) return [x, x + width];
  return [x - width / 2, x + width / 2];
}

export const HeaderBar: React.FC = () => {
  const hydrate = useDockStore((s) => s.hydrate);
  const settings = useDockStore((s) => s.settings);
  const updateSettings = useDockStore((s) => s.updateSettings);
  const activeModal = useDockStore((s) => s.activeModal);
  const setActiveModal = useDockStore((s) => s.setActiveModal);

  const hydrateWidgets = useWidgetStore((s) => s.hydrateWidgets);
  const widgets = useWidgetStore((s) => s.widgets);

  const activeWidgetPopover = useTelemetryStore((s) => s.activePopover);
  const setActiveWidgetPopover = useTelemetryStore((s) => s.setActivePopover);
  const refreshFastTelemetry = useTelemetryStore((s) => s.refreshFastTelemetry);
  const refreshSlowTelemetry = useTelemetryStore((s) => s.refreshSlowTelemetry);
  const refreshFxRates = useTelemetryStore((s) => s.refreshFxRates);
  const refreshWeather = useTelemetryStore((s) => s.refreshWeather);
  const refreshNotifications = useTelemetryStore((s) => s.refreshNotifications);

  const [menuOpen, setMenuOpen] = useState(false);
  const [isHeaderHovered, setIsHeaderHovered] = useState(false);
  const [draggingIsland, setDraggingIsland] = useState<IslandKey | null>(null);
  const [dragPct, setDragPct] = useState<number | null>(null);
  const [clockText, setClockText] = useState(() => formatMinimalTime(new Date()));
  const [displayTick, setDisplayTick] = useState(0);

  const hoverHideTimer = useRef<number | null>(null);
  const mediaIslandRef = useRef<HTMLDivElement>(null);
  const servicesIslandRef = useRef<HTMLDivElement>(null);
  const controlsIslandRef = useRef<HTMLDivElement>(null);

  const settingsOpen = activeModal === "settings";
  const galleryOpen = activeModal === "widgets";
  const hasOverlay =
    menuOpen ||
    settingsOpen ||
    galleryOpen ||
    activeWidgetPopover !== null ||
    draggingIsland !== null;
  const headerVisible = isHeaderHovered || hasOverlay;

  const isEnabled = (id: string) => widgets.some((w) => w.id === id && w.enabled);

  const mediaScale = (settings.mediaIslandScale ?? 100) / 100;
  const servicesScale = (settings.servicesScale ?? 100) / 100;
  const headerScale = (settings.headerScale ?? 100) / 100;
  const storedPositions = settings.islandPositions ?? {
    media: 50,
    services: 18,
    controls: 82,
  };

  const getIslandPct = (key: IslandKey) =>
    draggingIsland === key && dragPct !== null ? dragPct : storedPositions[key];

  const dismissAll = useCallback(() => {
    setMenuOpen(false);
    if (useDockStore.getState().activeModal !== null) {
      setActiveModal(null);
    }
    if (useTelemetryStore.getState().activePopover !== null) {
      void setActiveWidgetPopover(null);
    }
  }, [setActiveModal, setActiveWidgetPopover]);

  useEffect(() => {
    void hydrate();
    void hydrateWidgets();
    void invoke("mark_header_ready").catch(() => {});

    void refreshFastTelemetry();
    void refreshSlowTelemetry();
    void refreshFxRates();
    void refreshWeather();
    void refreshNotifications();

    const fastTimer = window.setInterval(() => void refreshFastTelemetry(), 2000);
    const slowTimer = window.setInterval(() => {
      void refreshSlowTelemetry();
      void refreshNotifications();
    }, 30000);
    const fxTimer = window.setInterval(() => void refreshFxRates(), 900000);
    const weatherTimer = window.setInterval(() => void refreshWeather(), 900000);
    const clockTimer = window.setInterval(() => {
      setClockText(formatMinimalTime(new Date()));
    }, 15000);

    let unlistenState: (() => void) | undefined;
    void listen<{ source?: string }>("dock-state-updated", (event) => {
      if (event.payload?.source !== "header") {
        void hydrate();
      }
    }).then((fn) => {
      unlistenState = fn;
    });

    let unlistenWidgets: (() => void) | undefined;
    void listen<{ source?: string }>("widgets-state-updated", (event) => {
      if (event.payload?.source !== "header") {
        void hydrateWidgets();
      }
    }).then((fn) => {
      unlistenWidgets = fn;
    });

    let unlistenMetrics: (() => void) | undefined;
    void listen("display-metrics-changed", () => {
      setDisplayTick((t) => t + 1);
    }).then((fn) => {
      unlistenMetrics = fn;
    });

    let unlistenHover: (() => void) | undefined;
    void listen<boolean>("header-hover", (event) => {
      if (hoverHideTimer.current) {
        window.clearTimeout(hoverHideTimer.current);
        hoverHideTimer.current = null;
      }
      if (event.payload) {
        setIsHeaderHovered(true);
      } else {
        hoverHideTimer.current = window.setTimeout(() => {
          setIsHeaderHovered(false);
        }, 320);
      }
    }).then((fn) => {
      unlistenHover = fn;
    });

    return () => {
      window.clearInterval(fastTimer);
      window.clearInterval(slowTimer);
      window.clearInterval(fxTimer);
      window.clearInterval(weatherTimer);
      window.clearInterval(clockTimer);
      if (hoverHideTimer.current) window.clearTimeout(hoverHideTimer.current);
      if (unlistenState) unlistenState();
      if (unlistenWidgets) unlistenWidgets();
      if (unlistenMetrics) unlistenMetrics();
      if (unlistenHover) unlistenHover();
    };
  }, [
    hydrate,
    hydrateWidgets,
    refreshFastTelemetry,
    refreshSlowTelemetry,
    refreshFxRates,
    refreshWeather,
    refreshNotifications,
  ]);

  const reportIslandRects = useCallback(() => {
    const rects: [number, number, number, number][] = [];
    for (const ref of [mediaIslandRef, servicesIslandRef, controlsIslandRef]) {
      const el = ref.current;
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          rects.push([r.left, 0, r.width, r.bottom + 4]);
        }
      }
    }
    if (rects.length > 0) {
      void invoke("sync_header_island_rects", { rects }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const syncAndReport = async () => {
      try {
        await invoke("sync_header_geometry", {
          widthLogical: 9999,
          heightLogical: 560,
          edgeOffset: 0,
          centerWidthLogical: 220,
          rightWidthLogical: 460,
          headerScale: Math.max(mediaScale, servicesScale, headerScale),
        });
      } catch {
        // Ignore outside Tauri
      }
      if (!cancelled) {
        requestAnimationFrame(() => reportIslandRects());
      }
    };

    void syncAndReport();

    const observer = new ResizeObserver(() => {
      reportIslandRects();
    });
    for (const ref of [mediaIslandRef, servicesIslandRef, controlsIslandRef]) {
      if (ref.current) observer.observe(ref.current);
    }
    window.addEventListener("resize", reportIslandRects);

    return () => {
      cancelled = true;
      observer.disconnect();
      window.removeEventListener("resize", reportIslandRects);
    };
  }, [
    mediaScale,
    servicesScale,
    headerScale,
    storedPositions.media,
    storedPositions.services,
    storedPositions.controls,
    displayTick,
    reportIslandRects,
  ]);

  useEffect(() => {
    void invoke("set_header_overlay_open", { open: hasOverlay }).catch(() => {});
  }, [hasOverlay]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && hasOverlay) {
        dismissAll();
      }
    };
    const onBlur = () => {
      if (!draggingIsland) dismissAll();
    };
    let unlistenDismiss: (() => void) | undefined;
    void listen("dismiss-header-overlays", () => {
      if (!draggingIsland) dismissAll();
    }).then((fn) => {
      unlistenDismiss = fn;
    });

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onBlur);
      if (unlistenDismiss) unlistenDismiss();
    };
  }, [dismissAll, hasOverlay, draggingIsland]);

  const clampNonOverlappingPct = useCallback(
    (key: IslandKey, rawPct: number): number => {
      const winW = Math.max(window.innerWidth, 400);
      const refs: Record<IslandKey, React.RefObject<HTMLDivElement | null>> = {
        media: mediaIslandRef,
        services: servicesIslandRef,
        controls: controlsIslandRef,
      };
      const scales: Record<IslandKey, number> = {
        media: mediaScale,
        services: servicesScale,
        controls: headerScale,
      };
      const widthOf = (k: IslandKey) =>
        (refs[k].current?.offsetWidth ?? 180) * scales[k];

      const myW = widthOf(key);
      const safeLeftPx = 12;
      const safeRightPx = winW - 155; // Keep top-right window close/min/max clear
      const gap = 12;

      let candidate = Math.max(3, Math.min(92, rawPct));
      const [myL0, myR0] = getIntervalPx(candidate, myW, winW);
      if (myL0 < safeLeftPx) {
        candidate = ((safeLeftPx + (candidate <= 12 ? 0 : myW / 2)) / winW) * 100;
      } else if (myR0 > safeRightPx) {
        candidate =
          ((safeRightPx - (candidate >= 88 ? 0 : myW / 2)) / winW) * 100;
      }

      const [myL, myR] = getIntervalPx(candidate, myW, winW);
      const myCenter = (myL + myR) / 2;

      const others = (["media", "services", "controls"] as IslandKey[]).filter(
        (k) => k !== key
      );
      for (const other of others) {
        const [oL, oR] = getIntervalPx(
          storedPositions[other],
          widthOf(other),
          winW
        );
        if (myR + gap > oL && myL - gap < oR) {
          const oCenter = (oL + oR) / 2;
          if (myCenter < oCenter) {
            const targetRight = oL - gap;
            const newCenter = targetRight - myW / 2;
            if (newCenter - myW / 2 >= safeLeftPx) {
              candidate = (newCenter / winW) * 100;
            } else {
              return storedPositions[key];
            }
          } else {
            const targetLeft = oR + gap;
            const newCenter = targetLeft + myW / 2;
            if (newCenter + myW / 2 <= safeRightPx) {
              candidate = (newCenter / winW) * 100;
            } else {
              return storedPositions[key];
            }
          }
        }
      }

      return Math.max(3, Math.min(92, candidate));
    },
    [mediaScale, servicesScale, headerScale, storedPositions]
  );

  const startIslandDrag = (e: React.MouseEvent, key: IslandKey) => {
    if (e.button !== 0) return;
    const targetEl = e.target as HTMLElement | null;
    if (
      targetEl &&
      targetEl.closest("input, select, textarea, [data-no-island-drag]")
    ) {
      return;
    }
    if (menuOpen || settingsOpen || galleryOpen || activeWidgetPopover !== null) {
      return;
    }

    const startX = e.clientX;
    let dragStarted = false;
    let latestPct = storedPositions[key];
    let rafId: number | null = null;

    const onMouseMove = (moveEvt: MouseEvent) => {
      if (!dragStarted) {
        if (Math.abs(moveEvt.clientX - startX) < 5) return;
        dragStarted = true;
        dismissAll();
        setDraggingIsland(key);
        setDragPct(latestPct);
      }

      const winW = Math.max(window.innerWidth, 1);
      const rawPct = (moveEvt.clientX / winW) * 100;
      latestPct = clampNonOverlappingPct(key, rawPct);
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          setDragPct(latestPct);
        });
      }
    };

    const stopDrag = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", stopDrag);
      window.removeEventListener("blur", stopDrag);

      if (!dragStarted) return;

      const suppressClick = (clickEvt: MouseEvent) => {
        clickEvt.preventDefault();
        clickEvt.stopPropagation();
      };
      window.addEventListener("click", suppressClick, { capture: true, once: true });
      window.setTimeout(
        () => window.removeEventListener("click", suppressClick, { capture: true }),
        60
      );

      const finalPct = Math.round(latestPct);
      const current = useDockStore.getState().settings.islandPositions ?? {
        media: 50,
        services: 18,
        controls: 82,
      };
      setDraggingIsland(null);
      setDragPct(null);
      updateSettings({
        islandPositions: { ...current, [key]: finalPct },
      });
      requestAnimationFrame(() => reportIslandRects());
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", stopDrag);
    window.addEventListener("blur", stopDrag);
  };

  const sendDockAction = (type: "add-app" | "toggle-edit") => {
    setMenuOpen(false);
    setActiveModal(null);
    void setActiveWidgetPopover(null);
    void emit("dock-action", { type });
  };

  const mediaPct = getIslandPct("media");
  const servicesPct = getIslandPct("services");
  const controlsPct = getIslandPct("controls");

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          dismissAll();
        }
      }}
      className="relative h-full w-full"
    >
      {/* 1. Music / Now Playing Island */}
      {isEnabled("media") && (
        <div
          ref={mediaIslandRef}
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            left: `${mediaPct}%`,
            transform: anchorTransform(mediaPct),
          }}
          className="fixed top-1.5 z-30 will-change-[left]"
        >
          <motion.div
            onMouseDown={(e) => startIslandDrag(e, "media")}
            animate={
              headerVisible
                ? { scale: mediaScale, y: 0, opacity: 1 }
                : { scale: mediaScale, y: -44, opacity: 0 }
            }
            transition={{ type: "spring", stiffness: 420, damping: 32, mass: 0.7 }}
            style={{ transformOrigin: anchorOrigin(mediaPct) }}
            className={`flex items-center gap-0.5 rounded-full transition-shadow ${
              draggingIsland === "media" ? "cursor-grabbing ring-1 ring-[var(--accent-active)]" : ""
            }`}
          >
            <MediaWidget islandMode />
          </motion.div>
        </div>
      )}

      {/* 2. Special Services Island (Dynamic slots from Widget Gallery) */}
      <div
        ref={servicesIslandRef}
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          left: `${servicesPct}%`,
          transform: anchorTransform(servicesPct),
        }}
        className="fixed top-1.5 z-30 will-change-[left]"
      >
        <motion.div
          onMouseDown={(e) => startIslandDrag(e, "services")}
          animate={
            headerVisible
              ? { scale: servicesScale, y: 0, opacity: 1 }
              : { scale: servicesScale, y: -44, opacity: 0 }
          }
          transition={{ type: "spring", stiffness: 420, damping: 32, mass: 0.7 }}
          style={{
            ...TRANSLUCENT_ISLAND_STYLE,
            transformOrigin: anchorOrigin(servicesPct),
          }}
          className={`flex h-8 select-none items-center gap-1 rounded-full px-2 backdrop-blur-xl ${
            draggingIsland === "services" ? "cursor-grabbing ring-1 ring-[var(--accent-active)]" : ""
          }`}
        >
          <WidgetStrip targetFilter="services" minimal />
        </motion.div>
      </div>

      {/* 3. Minimal Controls Island: Wi-Fi, Bluetooth, DND, Volume, Notifications, Time, Settings & Quit */}
      <div
        ref={controlsIslandRef}
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          left: `${controlsPct}%`,
          transform: anchorTransform(controlsPct),
        }}
        className="fixed top-1.5 z-30 will-change-[left]"
      >
        <motion.header
          onMouseDown={(e) => startIslandDrag(e, "controls")}
          animate={
            headerVisible
              ? { scale: headerScale, y: 0, opacity: 1 }
              : { scale: headerScale, y: -44, opacity: 0 }
          }
          transition={{ type: "spring", stiffness: 420, damping: 32, mass: 0.7 }}
          style={{
            ...TRANSLUCENT_ISLAND_STYLE,
            transformOrigin: anchorOrigin(controlsPct),
          }}
          className={`relative flex h-8 select-none items-center gap-1 rounded-full px-2 backdrop-blur-xl ${
            draggingIsland === "controls" ? "cursor-grabbing ring-1 ring-[var(--accent-active)]" : ""
          }`}
        >

          {isEnabled("toggles") && <QuickTogglesWidget minimalIsland />}
          {isEnabled("volume") && <VolumeWidget />}
          {isEnabled("notifications") && <NotificationsWidget />}

          <span className="px-1 text-[11px] font-medium tabular-nums text-[var(--text-primary)]/90 drop-shadow-sm">
            {clockText}
          </span>

          <div className="relative">
            <button
              type="button"
              title="AuraDock Settings & Menu"
              onClick={() => {
                const next = !menuOpen;
                if (activeWidgetPopover !== null) void setActiveWidgetPopover(null);
                if (settingsOpen) setActiveModal(null);
                setMenuOpen(next);
              }}
              style={{
                background: menuOpen || settingsOpen ? "var(--surface-pill-hover)" : "transparent",
              }}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-white/10 hover:text-[var(--text-primary)]"
            >
              <Settings2 className="h-3.5 w-3.5" />
            </button>

            {menuOpen && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                style={{
                  background: "var(--surface-popover)",
                  border: "1px solid var(--border-hairline-strong)",
                }}
                className="absolute right-0 top-full z-50 mt-2.5 w-48 overflow-hidden rounded-2xl py-1.5 shadow-2xl backdrop-blur-2xl"
              >
                <button
                  type="button"
                  onClick={() => sendDockAction("add-app")}
                  className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-pill-hover)]"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--accent-active)]" />
                  <span>Add App to Dock...</span>
                </button>

                <button
                  type="button"
                  onClick={() => sendDockAction("toggle-edit")}
                  className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-pill-hover)]"
                >
                  <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Edit Dock Apps</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    if (activeWidgetPopover !== null) void setActiveWidgetPopover(null);
                    setActiveModal(null);
                    void invoke("open_widget_gallery_window").catch(() => {
                      setActiveModal("widgets");
                    });
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-pill-hover)]"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-[var(--accent-active)]" />
                  <span>Widgets...</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    if (activeWidgetPopover !== null) void setActiveWidgetPopover(null);
                    setActiveModal("settings");
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-pill-hover)]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Island Sizes & Positions...</span>
                </button>

                <div className="my-1 h-px w-full bg-[var(--divider-hairline)]" />

                <button
                  type="button"
                  onClick={() => void invoke("quit_dock_cleanly")}
                  className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-red-300 hover:bg-red-500/15"
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>Quit AuraDock</span>
                </button>
              </div>
            )}
          </div>

          {isEnabled("start") && <StartMenuWidget />}
        </motion.header>
      </div>

      {/* Island & Dock Size / Preferences Popover */}
      {settingsOpen && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            background: "var(--surface-popover)",
            border: "1px solid var(--border-hairline-strong)",
          }}
          className="fixed right-2.5 top-12 z-50 max-h-[370px] w-72 overflow-y-auto rounded-[18px] p-3.5 shadow-2xl backdrop-blur-2xl"
        >
          <DockSettingsPanel onClose={() => setActiveModal(null)} />
        </div>
      )}

      <WidgetGalleryModal
        open={galleryOpen}
        onClose={() => setActiveModal(null)}
      />
    </div>
  );
};
