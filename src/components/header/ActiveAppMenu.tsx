import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { StartMenuWidget } from "../widgets/StartMenuWidget";

interface ActiveAppPayload {
  appName: string;
  windowTitle: string;
  pid: number;
  processName: string;
  hwnd: number;
}

export const ActiveAppMenu: React.FC = () => {
  const [activeApp, setActiveApp] = useState<ActiveAppPayload>({
    appName: "Finder",
    windowTitle: "Desktop",
    pid: 0,
    processName: "explorer.exe",
    hwnd: 0,
  });

  useEffect(() => {
    void invoke<ActiveAppPayload>("get_active_app")
      .then((res) => {
        if (res?.appName) setActiveApp(res);
      })
      .catch(() => {});

    let unlistenApp: (() => void) | undefined;
    void listen<ActiveAppPayload>("active-app-changed", (ev) => {
      if (ev.payload?.appName) {
        setActiveApp(ev.payload);
      }
    }).then((fn) => {
      unlistenApp = fn;
    });

    return () => {
      unlistenApp?.();
    };
  }, []);

  return (
    <div className="flex items-center gap-1.5 text-[12px]">
      <div className="flex h-[22px] items-center rounded-md px-1 hover:bg-white/10">
        <StartMenuWidget />
      </div>

      <span className="cursor-default px-1.5 font-semibold tracking-tight text-[var(--text-primary)]/95 [text-shadow:0_1px_4px_oklch(0.05_0.01_250_/_0.75)]">
        {activeApp.appName || "Finder"}
      </span>
    </div>
  );
};
