import React, { useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { GripHorizontal, Lock, Unlock, X } from "lucide-react";
import type { DesktopWidgetConfig } from "../../types/desktopWidgets";

interface DesktopWidgetFrameProps {
  config: DesktopWidgetConfig;
  title: string;
  onUpdate: (partial: Partial<DesktopWidgetConfig>) => void;
  children: React.ReactNode;
}

const GRID_STEP = 16;

function snap(val: number, enabled: boolean): number {
  if (!enabled) return Math.round(val);
  return Math.round(val / GRID_STEP) * GRID_STEP;
}

export const DesktopWidgetFrame: React.FC<DesktopWidgetFrameProps> = ({
  config,
  title,
  onUpdate,
  children,
}) => {
  const frameRef = useRef<HTMLDivElement>(null);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || config.locked) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input, textarea, select, [data-no-widget-drag]")) {
      return;
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = config.x;
    const origY = config.y;
    let moved = false;
    void invoke("set_wallpaper_dragging", { dragging: true }).catch(() => {});

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      const maxX = Math.max(0, window.innerWidth - config.width);
      const maxY = Math.max(0, window.innerHeight - config.height);
      const nextX = Math.max(0, Math.min(maxX, snap(origX + dx, config.snapToGrid)));
      const nextY = Math.max(40, Math.min(maxY, snap(origY + dy, config.snapToGrid)));
      onUpdate({ x: nextX, y: nextY });
    };

    const onUp = () => {
      void invoke("set_wallpaper_dragging", { dragging: false }).catch(() => {});
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || config.locked) return;
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = config.width;
    const origH = config.height;
    void invoke("set_wallpaper_dragging", { dragging: true }).catch(() => {});

    const onMove = (ev: PointerEvent) => {
      const nextW = Math.max(200, Math.min(window.innerWidth - 40, snap(origW + ev.clientX - startX, config.snapToGrid)));
      const nextH = Math.max(110, Math.min(window.innerHeight - 80, snap(origH + ev.clientY - startY, config.snapToGrid)));
      onUpdate({ width: nextW, height: nextH });
    };

    const onUp = () => {
      void invoke("set_wallpaper_dragging", { dragging: false }).catch(() => {});
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const boxStyle: React.CSSProperties = {
    left: 0,
    top: 0,
    transform: `translate3d(${config.x}px, ${config.y}px, 0)`,
    willChange: "transform",
    width: config.width,
    height: config.height,
    background: `oklch(0.16 0.015 250 / ${config.opacity.toFixed(2)})`,
    border: "1px solid oklch(1 0 0 / 0.14)",
  };

  return (
    <div
      ref={frameRef}
      data-desktop-widget={config.id}
      onPointerDown={startDrag}
      style={boxStyle}
      className={`group fixed z-20 flex flex-col overflow-hidden rounded-2xl text-white shadow-2xl backdrop-blur-2xl transition-shadow hover:ring-1 hover:ring-white/25 ${
        config.locked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
      }`}
    >
      {/* Hover Floating Control Bar */}
      <div className="flex items-center justify-between border-b border-white/8 bg-black/20 px-2.5 py-1 opacity-0 transition-opacity group-hover:opacity-100">
        <div className="flex items-center gap-1.5 text-[10px] font-medium text-white/75">
          {!config.locked && <GripHorizontal className="h-3 w-3 text-white/45" />}
          <span>{title}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title={config.locked ? "Unlock position" : "Lock position"}
            onClick={() => onUpdate({ locked: !config.locked })}
            className={`cursor-pointer rounded p-1 hover:bg-white/15 ${
              config.locked ? "text-[var(--accent-active)]" : "text-white/70 hover:text-white"
            }`}
          >
            {config.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
          </button>
          <button
            type="button"
            title="Remove from Desktop"
            onClick={() => onUpdate({ enabled: false })}
            className="cursor-pointer rounded p-1 text-white/70 hover:bg-red-500/25 hover:text-red-200"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Widget Content */}
      <div className="flex-1 overflow-auto p-3 pt-2">{children}</div>

      {/* Corner Resize Handle */}
      {!config.locked && (
        <div
          onPointerDown={startResize}
          title="Drag to resize"
          className="absolute right-0 bottom-0 h-4 w-4 cursor-nwse-resize opacity-0 transition-opacity group-hover:opacity-100"
        >
          <div className="absolute right-1 bottom-1 h-2 w-2 rounded-br border-r-2 border-b-2 border-white/50" />
        </div>
      )}
    </div>
  );
};
