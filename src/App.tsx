import React, { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useDockStore } from "./store/useDockStore";
import { DockContainer } from "./components/dock/DockContainer";
import { AddAppModal } from "./components/modals/AddAppModal";
import { DockSettingsPanel } from "./components/modals/DockSettingsPanel";
import { HeaderBar } from "./components/header/HeaderBar";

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
      </main>
    );
  }

  return <DockAppView />;
};

const DockAppView: React.FC = () => {
  const hydrate = useDockStore((s) => s.hydrate);
  const activeModal = useDockStore((s) => s.activeModal);
  const setActiveModal = useDockStore((s) => s.setActiveModal);
  const settings = useDockStore((s) => s.settings);

  useEffect(() => {
    void hydrate();
    void invoke("mark_dock_ready").catch(() => {});
  }, [hydrate]);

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

      {activeModal === "settings" && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            background: "var(--surface-popover)",
            border: "1px solid var(--border-hairline-strong)",
            [baseEdge]: `${pillOffsetPx}px`,
          }}
          className={`fixed z-50 w-72 rounded-[18px] p-3.5 shadow-2xl backdrop-blur-xl transition-[bottom,top,left,right] duration-200 ease-out ${alignClass}`}
        >
          <DockSettingsPanel onClose={() => setActiveModal(null)} />
        </div>
      )}
    </main>
  );
};

export default App;
