import React, { useCallback, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useDockStore } from "../../store/useDockStore";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { useWidgetStore } from "../../store/useWidgetStore";
import { useCommandStore } from "../../store/useCommandStore";
import { MediaWidget } from "../widgets/MediaWidget";
import { WidgetStrip } from "../widgets/WidgetStrip";
import { DockSettingsPanel } from "../modals/DockSettingsPanel";
import { WidgetGalleryModal } from "../modals/WidgetGalleryModal";
import { ClockIslandDisplay } from "./ClockIslandDisplay";
import { ActiveAppMenu } from "./ActiveAppMenu";

export const HeaderBar: React.FC = () => {
  const hydrate = useDockStore((s) => s.hydrate);
  const settings = useDockStore((s) => s.settings);
  const activeModal = useDockStore((s) => s.activeModal);
  const setActiveModal = useDockStore((s) => s.setActiveModal);

  const hydrateWidgets = useWidgetStore((s) => s.hydrateWidgets);
  const widgets = useWidgetStore((s) => s.widgets);

  const activeWidgetPopover = useTelemetryStore((s) => s.activePopover);
  const setActiveWidgetPopover = useTelemetryStore((s) => s.setActivePopover);
  const refreshFastTelemetry = useTelemetryStore((s) => s.refreshFastTelemetry);
  const refreshSlowTelemetry = useTelemetryStore((s) => s.refreshSlowTelemetry);
  const weatherTemp = useTelemetryStore((s) => s.weather.temperatureC);
  const refreshFxRates = useTelemetryStore((s) => s.refreshFxRates);
  const refreshWeather = useTelemetryStore((s) => s.refreshWeather);

  const settingsOpen = activeModal === "settings";
  const galleryOpen = activeModal === "widgets";
  const hasOverlay = settingsOpen || galleryOpen || activeWidgetPopover !== null;

  const isEnabled = (id: string) => widgets.some((w) => w.id === id && w.enabled);

  useEffect(() => {
    void invoke("update_top_appbar_reservation", {
      reserve: settings.reserveTopMenuSpace ?? true,
    }).catch(() => {});
  }, [settings.reserveTopMenuSpace]);

  const dismissAll = useCallback(() => {
    if (useDockStore.getState().activeModal !== null) {
      setActiveModal(null);
    }
    if (useCommandStore.getState().aiModalOpen) {
      useCommandStore.getState().setAiModalOpen(false);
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

    const fastTimer = window.setInterval(() => void refreshFastTelemetry(), 2000);
    const slowTimer = window.setInterval(() => void refreshSlowTelemetry(), 30000);
    const fxTimer = window.setInterval(() => void refreshFxRates(), 900000);
    const weatherTimer = window.setInterval(() => void refreshWeather(), 900000);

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

    return () => {
      window.clearInterval(fastTimer);
      window.clearInterval(slowTimer);
      window.clearInterval(fxTimer);
      window.clearInterval(weatherTimer);
      if (unlistenState) unlistenState();
      if (unlistenWidgets) unlistenWidgets();
    };
  }, [
    hydrate,
    hydrateWidgets,
    refreshFastTelemetry,
    refreshSlowTelemetry,
    refreshFxRates,
    refreshWeather,
  ]);

  useEffect(() => {
    void invoke("sync_header_geometry", {
      widthLogical: 9999,
      heightLogical: 560,
      edgeOffset: 0,
      centerWidthLogical: 220,
      rightWidthLogical: 460,
      headerScale: 1,
    }).catch(() => {});
  }, []);

  useEffect(() => {
    void invoke("set_header_overlay_open", { open: hasOverlay }).catch(() => {});
  }, [hasOverlay]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        dismissAll();
      }
    };
    let unlistenDismiss: (() => void) | undefined;
    void listen("dismiss-header-overlays", () => {
      dismissAll();
    }).then((fn) => {
      unlistenDismiss = fn;
    });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (unlistenDismiss) unlistenDismiss();
    };
  }, [dismissAll]);

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          dismissAll();
        }
      }}
      className="relative h-full w-full"
    >
      {/* Seamless Screen-Integrated 30px Top Bar */}
      <header
        onMouseDown={(e) => e.stopPropagation()}
        className="fixed inset-x-0 top-0 z-30 flex h-[30px] select-none items-center justify-between bg-transparent px-3"
      >
        {/* Left Zone: Minimal System Logo + Active App */}
        <ActiveAppMenu />

        {/* Farthest Right Zone: Active Widgets + Clock */}
        <div className="ml-auto flex h-[22px] items-center gap-1 [text-shadow:0_1px_4px_oklch(0.05_0.01_250_/_0.75)]">
          {isEnabled("media") && (
            <div className="flex h-[22px] items-center rounded-md px-1 hover:bg-white/10">
              <MediaWidget islandMode />
            </div>
          )}

          <div className="flex h-[22px] items-center">
            <WidgetStrip targetFilter="services" minimal />
          </div>

          <div className="flex h-[22px] items-center rounded-md px-1 hover:bg-white/10">
            <ClockIslandDisplay
              design={settings.theme?.clockDesign}
              weatherTemp={weatherTemp}
            />
          </div>
        </div>
      </header>

      {settingsOpen && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            background: "var(--surface-popover)",
            border: "1px solid oklch(0.92 0.01 250 / 0.14)",
          }}
          className="fixed right-2.5 top-10 z-50 max-h-[380px] w-[340px] max-w-[92vw] overflow-y-auto rounded-[18px] p-3.5 shadow-2xl backdrop-blur-2xl"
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
