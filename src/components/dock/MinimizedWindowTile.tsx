import React from "react";
import { invoke } from "@tauri-apps/api/core";
import { AppWindow } from "lucide-react";

export interface OpenWindowItem {
  hwnd: number;
  title: string;
  processName: string;
  minimized: boolean;
  thumbnailDataUrl?: string | null;
  iconDataUrl?: string | null;
}

interface MinimizedWindowTileProps {
  win: OpenWindowItem;
}

export const MinimizedWindowTile: React.FC<MinimizedWindowTileProps> = ({ win }) => {
  const handleClick = () => {
    void invoke("focus_or_restore_window", { hwnd: win.hwnd }).catch(() => {});
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      title={`${win.title}${win.minimized ? " (Minimized)" : ""}`}
      style={{
        background: "var(--surface-pill)",
        border: "1px solid oklch(0.92 0.01 250 / 0.14)",
      }}
      className="group relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-[13px] transition-transform duration-150 hover:-translate-y-1 hover:scale-110 active:scale-95"
    >
      {win.thumbnailDataUrl ? (
        <img
          src={win.thumbnailDataUrl}
          alt={win.title}
          draggable={false}
          className="h-full w-full object-cover opacity-90 group-hover:opacity-100"
        />
      ) : win.iconDataUrl ? (
        <img
          src={win.iconDataUrl}
          alt={win.title}
          draggable={false}
          className="h-7 w-7 object-contain drop-shadow"
        />
      ) : (
        <AppWindow className="h-5 w-5 text-white/75" />
      )}
      {win.minimized && (
        <span
          style={{ background: "var(--accent-active)" }}
          className="absolute bottom-1 h-1 w-2.5 rounded-full shadow-sm"
        />
      )}
    </button>
  );
};
