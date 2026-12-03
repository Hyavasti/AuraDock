import React from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

interface MacWindowFrameProps {
  title: string;
  onClose?: () => void;
  children: React.ReactNode;
}

export const MacWindowFrame: React.FC<MacWindowFrameProps> = ({
  title,
  onClose,
  children,
}) => {
  const handleClose = () => {
    if (onClose) {
      onClose();
      return;
    }
    void getCurrentWebviewWindow().close().catch(() => {});
  };

  const handleMinimize = () => {
    void getCurrentWebviewWindow().minimize().catch(() => {});
  };

  const handleZoom = async () => {
    const win = getCurrentWebviewWindow();
    const isMax = await win.isMaximized().catch(() => false);
    if (isMax) {
      await win.unmaximize().catch(() => {});
    } else {
      await win.maximize().catch(() => {});
    }
  };

  return (
    <div
      style={{
        background: "var(--surface-popover)",
        border: "1px solid oklch(0.92 0.01 250 / 0.14)",
      }}
      className="flex h-screen w-screen flex-col overflow-hidden rounded-2xl text-[var(--text-primary)] shadow-2xl backdrop-blur-2xl"
    >
      {/* Frameless macOS Title Bar with Traffic Lights */}
      <div
        data-tauri-drag-region
        style={{ borderBottom: "1px solid oklch(0.92 0.01 250 / 0.10)" }}
        className="flex h-9 shrink-0 items-center justify-between px-3.5 select-none"
      >
        <div className="group/lights flex items-center gap-2">
          <button
            type="button"
            title="Close"
            onClick={handleClose}
            style={{ background: "oklch(0.65 0.21 25)" }}
            className="flex h-3 w-3 cursor-pointer items-center justify-center rounded-full text-[8px] font-bold text-black/0 transition-transform hover:scale-110 group-hover/lights:text-black/70"
          >
            ×
          </button>
          <button
            type="button"
            title="Minimize"
            onClick={handleMinimize}
            style={{ background: "oklch(0.79 0.16 80)" }}
            className="flex h-3 w-3 cursor-pointer items-center justify-center rounded-full text-[8px] font-bold text-black/0 transition-transform hover:scale-110 group-hover/lights:text-black/70"
          >
            –
          </button>
          <button
            type="button"
            title="Zoom"
            onClick={() => void handleZoom()}
            style={{ background: "oklch(0.72 0.18 145)" }}
            className="flex h-3 w-3 cursor-pointer items-center justify-center rounded-full text-[8px] font-bold text-black/0 transition-transform hover:scale-110 group-hover/lights:text-black/70"
          >
            +
          </button>
        </div>

        <span
          data-tauri-drag-region
          className="pointer-events-none text-[11.5px] font-semibold tracking-tight text-white/85"
        >
          {title}
        </span>

        <div className="w-12" />
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
    </div>
  );
};
