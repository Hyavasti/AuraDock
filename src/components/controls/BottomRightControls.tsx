import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { LayoutGrid, Settings2, SlidersHorizontal } from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { useWidgetStore } from "../../store/useWidgetStore";
import { QuickTogglesWidget } from "../widgets/QuickTogglesWidget";
import { VolumeWidget } from "../widgets/VolumeWidget";
import { NotificationsWidget } from "../widgets/NotificationsWidget";
import { DockSettingsPanel } from "../modals/DockSettingsPanel";

export const BottomRightControls: React.FC = () => {
  const hydrate = useDockStore((s) => s.hydrate);
  const activeModal = useDockStore((s) => s.activeModal);
  const setActiveModal = useDockStore((s) => s.setActiveModal);

  const hydrateWidgets = useWidgetStore((s) => s.hydrateWidgets);
  const widgets = useWidgetStore((s) => s.widgets);

  const activePopover = useTelemetryStore((s) => s.activePopover);
  const setActivePopover = useTelemetryStore((s) => s.setActivePopover);
  const refreshFastTelemetry = useTelemetryStore((s) => s.refreshFastTelemetry);
  const refreshSlowTelemetry = useTelemetryStore((s) => s.refreshSlowTelemetry);
  const refreshNotifications = useTelemetryStore((s) => s.refreshNotifications);

  const [menuOpen, setMenuOpen] = useState(false);

  const settingsOpen = activeModal === "settings";
  const hasOverlay = menuOpen || settingsOpen || activePopover !== null;
  const isEnabled = (id: string) => widgets.some((w) => w.id === id && w.enabled);

  useEffect(() => {
    void hydrate();
    void hydrateWidgets();
    void refreshFastTelemetry();
    void refreshSlowTelemetry();
    void refreshNotifications();

    const fastTimer = window.setInterval(() => void refreshFastTelemetry(), 2000);
    const slowTimer = window.setInterval(() => {
      void refreshSlowTelemetry();
      void refreshNotifications();
    }, 30000);

    let unlistenDismiss: (() => void) | undefined;
    void listen("dismiss-controls-overlays", () => {
      setMenuOpen(false);
      setActiveModal(null);
      void setActivePopover(null);
    }).then((fn) => {
      unlistenDismiss = fn;
    });

    return () => {
      window.clearInterval(fastTimer);
      window.clearInterval(slowTimer);
      unlistenDismiss?.();
    };
  }, [
    hydrate,
    hydrateWidgets,
    refreshFastTelemetry,
    refreshSlowTelemetry,
    refreshNotifications,
    setActiveModal,
    setActivePopover,
  ]);

  useEffect(() => {
    void invoke("set_controls_overlay_open", { open: hasOverlay }).catch(() => {});
  }, [hasOverlay]);

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          setMenuOpen(false);
          setActiveModal(null);
          void setActivePopover(null);
        }
      }}
      className="relative h-screen w-screen bg-transparent"
    >
      {/* Minimal Bottom-Right Controls Pill */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          background: "oklch(0.16 0.015 250 / 0.42)",
          border: "1px solid oklch(0.92 0.01 250 / 0.14)",
        }}
        className="fixed right-3 bottom-2.5 z-40 flex h-8 items-center gap-1 rounded-full px-2 shadow-xl backdrop-blur-2xl"
      >
        {isEnabled("toggles") && <QuickTogglesWidget minimalIsland />}
        {isEnabled("volume") && <VolumeWidget />}
        {isEnabled("notifications") && <NotificationsWidget />}

        <div className="relative">
          <button
            type="button"
            title="AuraDock Settings & Menu"
            onClick={() => {
              const next = !menuOpen;
              if (activePopover !== null) void setActivePopover(null);
              if (settingsOpen) setActiveModal(null);
              setMenuOpen(next);
            }}
            style={{
              background:
                menuOpen || settingsOpen ? "var(--surface-pill-hover)" : "transparent",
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
                border: "1px solid oklch(0.92 0.01 250 / 0.14)",
              }}
              className="absolute right-0 bottom-full z-50 mb-2 w-52 overflow-hidden rounded-2xl p-1.5 shadow-2xl backdrop-blur-2xl"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void setActivePopover(null);
                  setActiveModal(null);
                  void invoke("open_widget_gallery_window").catch(() => {});
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-pill-hover)]"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[var(--accent-active)]" />
                <span>Widgets & Appearance...</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void setActivePopover(null);
                  setActiveModal("settings");
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-pill-hover)]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Dock Preferences...</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {settingsOpen && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            background: "var(--surface-popover)",
            border: "1px solid oklch(0.92 0.01 250 / 0.14)",
          }}
          className="fixed right-3 bottom-12 z-50 max-h-[340px] w-[340px] overflow-y-auto rounded-[18px] p-3.5 shadow-2xl backdrop-blur-2xl"
        >
          <DockSettingsPanel onClose={() => setActiveModal(null)} />
        </div>
      )}
    </div>
  );
};
