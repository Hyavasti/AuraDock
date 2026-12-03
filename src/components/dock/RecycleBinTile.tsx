import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderOpen, Trash2 } from "lucide-react";

interface RecycleBinStatus {
  itemCount: number;
  sizeBytes: number;
}

export const RecycleBinTile: React.FC = () => {
  const [status, setStatus] = useState<RecycleBinStatus>({
    itemCount: 0,
    sizeBytes: 0,
  });
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);

  const refresh = () => {
    void invoke<RecycleBinStatus>("get_recycle_bin_status")
      .then((res) => setStatus(res))
      .catch(() => {});
  };

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 5000);
    const closeMenu = () => setMenuPos(null);
    window.addEventListener("mousedown", closeMenu);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("mousedown", closeMenu);
    };
  }, []);

  const isFull = status.itemCount > 0;

  return (
    <div className="relative">
      <button
        type="button"
        title={
          isFull
            ? `Trash (${status.itemCount} item${status.itemCount === 1 ? "" : "s"})`
            : "Trash (Empty)"
        }
        onClick={() => void invoke("open_recycle_bin").catch(() => {})}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setMenuPos({ x: e.clientX, y: e.clientY });
        }}
        style={{
          background: isFull
            ? "oklch(0.24 0.03 250 / 0.72)"
            : "var(--surface-pill)",
          border: "1px solid oklch(0.92 0.01 250 / 0.14)",
        }}
        className="relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[14px] text-white/85 transition-transform duration-150 hover:-translate-y-1 hover:scale-110 active:scale-95"
      >
        <Trash2
          className={`h-5 w-5 ${
            isFull ? "text-[var(--accent-active)]" : "text-white/65"
          }`}
        />
        {isFull && (
          <span
            style={{ background: "var(--accent-active)" }}
            className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[9px] font-bold text-black"
          >
            {status.itemCount > 99 ? "99+" : status.itemCount}
          </span>
        )}
      </button>

      {menuPos && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            left: Math.max(8, Math.min(menuPos.x - 70, window.innerWidth - 170)),
            bottom: 78,
            background: "var(--surface-popover)",
            border: "1px solid oklch(0.92 0.01 250 / 0.14)",
          }}
          className="fixed z-50 w-40 rounded-xl p-1 text-[11px] shadow-2xl backdrop-blur-2xl"
        >
          <button
            type="button"
            onClick={() => {
              setMenuPos(null);
              void invoke("open_recycle_bin").catch(() => {});
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white/90 hover:bg-white/12"
          >
            <FolderOpen className="h-3.5 w-3.5 text-sky-300" />
            <span>Open Trash</span>
          </button>
          <button
            type="button"
            disabled={!isFull}
            onClick={() => {
              setMenuPos(null);
              void invoke("empty_recycle_bin")
                .then(() => refresh())
                .catch(() => {});
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-red-200 hover:bg-red-500/20 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5 text-red-300" />
            <span>Empty Trash...</span>
          </button>
        </div>
      )}
    </div>
  );
};
