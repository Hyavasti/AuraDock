import React, { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  LayoutGrid,
  Pencil,
  Plus,
  Power,
  SlidersHorizontal,
} from "lucide-react";
import { useDockStore } from "../../store/useDockStore";

export const DockContextMenu: React.FC = () => {
  const contextMenu = useDockStore((s) => s.contextMenu);
  const position = useDockStore((s) => s.settings.position);
  const dockScale = useDockStore((s) => s.settings.dockScale ?? 100);
  const isEditing = useDockStore((s) => s.isEditing);
  const setIsEditing = useDockStore((s) => s.setIsEditing);
  const closeContextMenu = useDockStore((s) => s.closeContextMenu);
  const setActiveModal = useDockStore((s) => s.setActiveModal);
  const quitDock = useDockStore((s) => s.quitDock);

  useEffect(() => {
    if (!contextMenu.open) return;
    const handleDismiss = () => closeContextMenu();
    window.addEventListener("click", handleDismiss);
    return () => window.removeEventListener("click", handleDismiss);
  }, [contextMenu.open, closeContextMenu]);

  const baseEdge = position.split("-")[0];
  const pillOffsetPx = Math.round(62 * (dockScale / 100)) + 12;

  const posStyle: React.CSSProperties =
    baseEdge === "bottom"
      ? {
          left: Math.max(8, Math.min(contextMenu.x, window.innerWidth - 176)),
          bottom: pillOffsetPx,
        }
      : baseEdge === "top"
        ? {
            left: Math.max(8, Math.min(contextMenu.x, window.innerWidth - 176)),
            top: pillOffsetPx,
          }
        : baseEdge === "left"
          ? {
              left: pillOffsetPx,
              top: Math.max(8, Math.min(contextMenu.y, window.innerHeight - 175)),
            }
          : {
              right: pillOffsetPx,
              top: Math.max(8, Math.min(contextMenu.y, window.innerHeight - 175)),
            };

  return (
    <AnimatePresence>
      {contextMenu.open && (
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.94 }}
          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          style={{
            ...posStyle,
            background: "var(--surface-popover)",
            border: "1px solid var(--border-hairline-strong)",
          }}
          className="fixed z-50 w-44 overflow-hidden rounded-[14px] py-1 shadow-2xl backdrop-blur-xl"
        >
          <button
            type="button"
            onClick={() => setIsEditing(!isEditing)}
            className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-pill-hover)]"
          >
            {isEditing ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--accent-active)]" />
                <span className="text-[var(--accent-active)]">Done Editing</span>
              </>
            ) : (
              <>
                <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Edit Dock</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveModal("add-app")}
            className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-pill-hover)]"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Add App...</span>
          </button>

          <div className="my-1 h-px w-full bg-[var(--divider-hairline)]" />

          <button
            type="button"
            onClick={() => {
              closeContextMenu();
              void invoke("open_widget_gallery_window").catch(() => {
                setActiveModal("widgets");
              });
            }}
            className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-pill-hover)]"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Widgets...</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal("settings")}
            className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-pill-hover)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>Settings</span>
          </button>

          <div className="my-1 h-px w-full bg-[var(--divider-hairline)]" />

          <button
            type="button"
            onClick={() => void quitDock()}
            className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-[var(--danger-tint)] hover:bg-[oklch(0.24_0.04_24_/_0.45)]"
          >
            <Power className="h-3.5 w-3.5" />
            <span>Quit</span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};