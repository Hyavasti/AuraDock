import React, { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useDockStore } from "./store/useDockStore";
import { useWidgetStore } from "./store/useWidgetStore";
import { useTelemetryStore } from "./store/useTelemetryStore";
import { useDesktopWidgetsStore } from "./store/useDesktopWidgetsStore";
import { DockContainer } from "./components/dock/DockContainer";
import { MinimalStartMenu } from "./components/dock/MinimalStartMenu";
import { AddAppModal } from "./components/modals/AddAppModal";
import { DockSettingsPanel } from "./components/modals/DockSettingsPanel";
import { WidgetGalleryModal } from "./components/modals/WidgetGalleryModal";
import { HeaderBar } from "./components/header/HeaderBar";
import { SpotlightModal } from "./components/spotlight/SpotlightModal";
import { AiUpdatesModal } from "./components/modals/AiUpdatesModal";
import { LiveWallpaperWindow } from "./components/wallpaper/LiveWallpaperWindow";
import { MacWindowFrame } from "./components/common/MacWindowFrame";
import { LaunchpadOverlay } from "./components/launchpad/LaunchpadOverlay";
import { BottomRightControls } from "./components/controls/BottomRightControls";

function getWindowLabel(): string {
  try {
    return getCurrentWebviewWindow().label;
  } catch {
    return "dock";
  }
}

export const App: React.FC = () => {
  const windowLabel = getWindowLabel();

  if (windowLabel === "header") {
    return (
      <main className="relative h-screen w-screen overflow-hidden bg-transparent">
        <HeaderBar />
        <AiUpdatesModal />
      </main>
    );
  }

  if (windowLabel === "gallery") {
    return <GalleryAppView />;
  }

  if (windowLabel === "command") {
    return <SpotlightModal />;
  }

  if (windowLabel === "wallpaper") {
    return <LiveWallpaperWindow />;
  }

  if (windowLabel === "launchpad") {
    return <LaunchpadOverlay />;
  }

  if (windowLabel === "controls") {
    return <BottomRightControls />;
  }

  return <DockAppView />;
};

const GalleryAppView: React.FC = () => {
  const hydrateDock = useDockStore((s) => s.hydrate);
  const hydrateWidgets = useWidgetStore((s) => s.hydrateWidgets);
  const refreshFastTelemetry = useTelemetryStore((s) => s.refreshFastTelemetry);
  const refreshSlowTelemetry = useTelemetryStore((s) => s.refreshSlowTelemetry);
  const refreshFxRates = useTelemetryStore((s) => s.refreshFxRates);
  const refreshWeather = useTelemetryStore((s) => s.refreshWeather);

  useEffect(() => {
    void hydrateDock();
    void hydrateWidgets();
    void refreshFastTelemetry();
    void refreshSlowTelemetry();
    void refreshFxRates();
    void refreshWeather();
  }, [
    hydrateDock,
    hydrateWidgets,
    refreshFastTelemetry,
    refreshSlowTelemetry,
    refreshFxRates,
    refreshWeather,
  ]);

  return (
    <MacWindowFrame
      title="AuraDock — Widget Gallery"
      onClose={() => {
        void getCurrentWebviewWindow().close();
      }}
    >
      <WidgetGalleryModal
        open
        standaloneWindow
        onClose={() => {
          void getCurrentWebviewWindow().close();
        }}
      />
    </MacWindowFrame>
  );
};

const DockAppView: React.FC = () => {
  const hydrate = useDockStore((s) => s.hydrate);
  const hydrateWidgets = useWidgetStore((s) => s.hydrateWidgets);
  const hydrateDesktopWidgets = useDesktopWidgetsStore((s) => s.hydrateDesktopWidgets);
  const activeModal = useDockStore((s) => s.activeModal);
  const setActiveModal = useDockStore((s) => s.setActiveModal);
  const settings = useDockStore((s) => s.settings);

  useEffect(() => {
    void hydrate();
    void hydrateWidgets();
    void hydrateDesktopWidgets().then(() => {
      const dw = useDesktopWidgetsStore.getState().widgets;
      const hasWidgets = Object.values(dw).some((w) => w.enabled);
      if (hasWidgets) {
        void invoke("sync_wallpaper_canvas", { hasWidgets: true }).catch(() => {});
      }
    });
    void invoke("mark_dock_ready").catch(() => {});

    void invoke<string | null>("load_kv_state", { key: "auradock_live_wallpaper_v1" })
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw) as { active?: boolean; source?: string };
          if (parsed.active && parsed.source) {
            void invoke("set_live_wallpaper", {
              active: true,
              source: parsed.source,
            }).catch(() => {});
          }
        }
      })
      .catch(() => {});

    const hbTimer = window.setInterval(() => {
      void invoke("heartbeat_ping").catch(() => {});
    }, 1000);

    let unlistenWidgets: (() => void) | undefined;
    void listen<{ source?: string }>("widgets-state-updated", (event) => {
      if (event.payload?.source !== "dock") {
        void hydrateWidgets();
      }
    }).then((fn) => {
      unlistenWidgets = fn;
    });

    return () => {
      window.clearInterval(hbTimer);
      if (unlistenWidgets) unlistenWidgets();
    };
  }, [hydrate, hydrateWidgets]);

  const baseEdge = settings.position.split("-")[0];
  const alignPart = settings.position.split("-")[1];
  const dockScale = settings.dockScale ?? 100;
  const pillOffsetPx = Math.round(62 * (dockScale / 100)) + 14;

  const alignClass =
    baseEdge === "bottom" || baseEdge === "top"
      ? alignPart === "left"
        ? "left-3"
        : alignPart === "right"
          ? "right-3"
          : "left-1/2 -translate-x-1/2"
      : alignPart === "top"
        ? "top-3"
        : alignPart === "bottom"
          ? "bottom-3"
          : "top-1/2 -translate-y-1/2";

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-transparent">
      <DockContainer />
      <AddAppModal />
      <AiUpdatesModal />
      <WidgetGalleryModal
        open={activeModal === "widgets"}
        onClose={() => setActiveModal(null)}
      />

      {activeModal === "settings" && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            background: "var(--surface-popover)",
            border: "1px solid var(--border-hairline-strong)",
            [baseEdge]: `${pillOffsetPx}px`,
          }}
          className={`fixed z-50 max-h-[82vh] w-[340px] max-w-[92vw] overflow-y-auto rounded-[18px] p-3.5 shadow-2xl backdrop-blur-xl transition-[bottom,top,left,right] duration-200 ease-out ${alignClass}`}
        >
          <DockSettingsPanel onClose={() => setActiveModal(null)} />
        </div>
      )}

      {activeModal === "start-menu" && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            background: "oklch(0.16 0.015 250 / 0.36)",
            border: "1px solid oklch(1 0 0 / 0.16)",
            [baseEdge]: `${pillOffsetPx}px`,
          }}
          className={`fixed z-50 rounded-[22px] p-3.5 shadow-2xl backdrop-blur-2xl transition-[bottom,top,left,right] duration-200 ease-out ${alignClass}`}
        >
          <MinimalStartMenu onClose={() => setActiveModal(null)} />
        </div>
      )}
    </main>
  );
};

export default App;
