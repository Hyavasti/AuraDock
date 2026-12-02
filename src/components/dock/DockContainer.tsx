import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { motion } from "framer-motion";
import { Check, GripHorizontal, GripVertical, Plus, X } from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { DockAppIcon } from "./DockAppIcon";
import { FolderPill } from "./FolderPill";
import { FolderPopover } from "./FolderPopover";
import { DockContextMenu } from "../menus/DockContextMenu";
import { DockPosition } from "../../types/dock";

export const DockContainer: React.FC = () => {
  const entries = useDockStore((s) => s.entries);
  const settings = useDockStore((s) => s.settings);
  const isEditing = useDockStore((s) => s.isEditing);
  const isFileDialogOpen = useDockStore((s) => s.isFileDialogOpen);
  const setIsEditing = useDockStore((s) => s.setIsEditing);
  const removeEntry = useDockStore((s) => s.removeEntry);
  const reorderEntries = useDockStore((s) => s.reorderEntries);
  const setActiveModal = useDockStore((s) => s.setActiveModal);
  const openFolderId = useDockStore((s) => s.openFolderId);
  const contextMenuOpen = useDockStore((s) => s.contextMenu.open);
  const activeModal = useDockStore((s) => s.activeModal);
  const openContextMenu = useDockStore((s) => s.openContextMenu);
  const dismissDockOverlays = useDockStore((s) => s.dismissOverlays);
  const updateSettings = useDockStore((s) => s.updateSettings);

  const activeWidgetPopover = useTelemetryStore((s) => s.activePopover);
  const setActiveWidgetPopover = useTelemetryStore((s) => s.setActivePopover);
  const hydrate = useDockStore((s) => s.hydrate);
  const syncRunningApps = useDockStore((s) => s.syncRunningApps);

  const pillRef = useRef<HTMLElement>(null);
  const [displayTick, setDisplayTick] = useState(0);
  const [isDraggingDock, setIsDraggingDock] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [isDockHovered, setIsDockHovered] = useState(false);
  const hoverHideTimer = useRef<number | null>(null);

  const baseEdge = settings.position.split("-")[0];
  const alignPart = settings.position.split("-")[1];
  const isVertical = baseEdge === "left" || baseEdge === "right";
  const hasOverlay =
    openFolderId !== null ||
    contextMenuOpen ||
    activeModal !== null ||
    activeWidgetPopover !== null;
  const scaleRatio = (settings.dockScale ?? 100) / 100;
  const pillOffsetPx = Math.round(62 * scaleRatio) + 12;

  const dismissAllOverlays = React.useCallback(() => {
    dismissDockOverlays();
    if (useTelemetryStore.getState().activePopover !== null) {
      void setActiveWidgetPopover(null);
    }
  }, [dismissDockOverlays, setActiveWidgetPopover]);

  // Listen for live DPI/display changes, cross-window state sync, and HeaderBar actions
  useEffect(() => {
    let unlistenMetrics: (() => void) | undefined;
    void listen("display-metrics-changed", () => {
      setDisplayTick((t) => t + 1);
    }).then((fn) => {
      unlistenMetrics = fn;
    });

    let unlistenState: (() => void) | undefined;
    void listen<{ source?: string }>("dock-state-updated", (event) => {
      if (event.payload?.source !== "dock") {
        void hydrate();
      }
    }).then((fn) => {
      unlistenState = fn;
    });

    let unlistenAction: (() => void) | undefined;
    void listen<{ type: string }>("dock-action", (event) => {
      const actionType = event.payload?.type;
      if (actionType === "add-app") {
        setActiveModal("add-app");
      } else if (actionType === "toggle-edit") {
        setIsEditing(!useDockStore.getState().isEditing);
      }
    }).then((fn) => {
      unlistenAction = fn;
    });

    let unlistenHover: (() => void) | undefined;
    void listen<boolean>("dock-hover", (event) => {
      if (hoverHideTimer.current) {
        window.clearTimeout(hoverHideTimer.current);
        hoverHideTimer.current = null;
      }
      if (event.payload) {
        setIsDockHovered(true);
      } else {
        hoverHideTimer.current = window.setTimeout(() => {
          setIsDockHovered(false);
        }, 320);
      }
    }).then((fn) => {
      unlistenHover = fn;
    });

    const onResize = () => setDisplayTick((t) => t + 1);
    window.addEventListener("resize", onResize);

    void syncRunningApps();
    const runningTimer = window.setInterval(() => void syncRunningApps(), 3000);

    return () => {
      window.removeEventListener("resize", onResize);
      window.clearInterval(runningTimer);
      if (hoverHideTimer.current) window.clearTimeout(hoverHideTimer.current);
      if (unlistenMetrics) unlistenMetrics();
      if (unlistenState) unlistenState();
      if (unlistenAction) unlistenAction();
      if (unlistenHover) unlistenHover();
    };
  }, [hydrate, setActiveModal, setIsEditing, syncRunningApps]);

  // 1. Keep native HWND sized to max scale (1.35x) including popover/modal envelope
  useEffect(() => {
    if (isDraggingDock) return;
    const itemCount = entries.length + (isEditing ? 1 : 0);

    const basePillLength = Math.max(360, itemCount * 56 + 68);
    const maxPillLength = Math.round(basePillLength * 1.35);
    const maxPillThickness = Math.round(62 * 1.35);

    const widthLogical = isVertical
      ? Math.max(360, maxPillThickness + 340)
      : Math.max(420, maxPillLength);
    const heightLogical = isVertical
      ? Math.max(540, maxPillLength)
      : Math.max(560, maxPillThickness + 470);

    void invoke("sync_dock_geometry", {
      widthLogical,
      heightLogical,
      position: settings.position,
      edgeOffset: settings.edgeOffset,
      axisOffset: settings.axisOffset,
      dockScale: scaleRatio,
    }).catch(() => {});
  }, [
    entries.length,
    isEditing,
    isVertical,
    isDraggingDock,
    settings.position,
    settings.edgeOffset,
    settings.axisOffset,
    scaleRatio,
    displayTick,
  ]);

  // 2. Update Windows desktop AppBar reservation when setting, edge, scale, or DPI changes
  useEffect(() => {
    void invoke("update_appbar_reservation", {
      reserveAppbar: settings.reserveAppBar && !settings.autoHide,
      position: baseEdge,
      edgeOffset: settings.edgeOffset,
      dockScale: scaleRatio,
    }).catch(() => {});
  }, [
    settings.reserveAppBar,
    settings.autoHide,
    baseEdge,
    settings.edgeOffset,
    scaleRatio,
    displayTick,
  ]);

  // 3. Tell Rust whether any popover/menu/modal/edit banner is open for upper/inner click-through
  useEffect(() => {
    void invoke("set_dock_overlay_open", {
      open: hasOverlay || isDraggingDock || isEditing,
    }).catch(() => {});
  }, [hasOverlay, isDraggingDock, isEditing, isFileDialogOpen]);

  // 4. Auto-collapse overlays on Escape, window blur, OR global desktop click outside the dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (hasOverlay) {
          dismissAllOverlays();
        } else if (isEditing) {
          setIsEditing(false);
        }
      }
    };
    const onWindowBlur = () => {
      if (!isDraggingDock && !isFileDialogOpen) dismissAllOverlays();
    };

    let unlisten: (() => void) | undefined;
    void listen("dismiss-overlays", () => {
      if (!isDraggingDock && !isFileDialogOpen) dismissAllOverlays();
    }).then((fn) => {
      unlisten = fn;
    });

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onWindowBlur);
      if (unlisten) unlisten();
    };
  }, [
    dismissAllOverlays,
    isDraggingDock,
    isFileDialogOpen,
    hasOverlay,
    isEditing,
    setIsEditing,
  ]);

  // 5. Smooth dock background drag -> snaps to nearest of the 12 edge/corner anchors
  const handleDockBackgroundMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || isEditing) return;
    const target = e.target as HTMLElement;
    if (
      target.closest("button") ||
      target.closest("input") ||
      target.closest("[data-dock-item]") ||
      target.closest("[data-widget-strip]")
    ) {
      return;
    }

    e.preventDefault();
    dismissAllOverlays();
    setIsDraggingDock(true);

    const startScreenX = e.screenX;
    const startScreenY = e.screenY;
    let moved = false;

    const onMouseMove = (moveEvt: MouseEvent) => {
      const dx = moveEvt.screenX - startScreenX;
      const dy = moveEvt.screenY - startScreenY;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      void invoke("drag_dock_to_cursor", {
        cursorX: moveEvt.screenX,
        cursorY: moveEvt.screenY,
      }).catch(() => {});
    };

    const onMouseUp = (upEvt: MouseEvent) => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("blur", onDragAbort);
      setIsDraggingDock(false);

      if (moved) {
        void invoke<DockPosition>("snap_dock_to_cursor", {
          cursorX: upEvt.screenX,
          cursorY: upEvt.screenY,
          edgeOffset: settings.edgeOffset,
        })
          .then((snappedPosition) => {
            if (snappedPosition) {
              updateSettings({ position: snappedPosition, axisOffset: 0 });
            }
          })
          .catch(() => {});
      }
    };

    const onDragAbort = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("blur", onDragAbort);
      setIsDraggingDock(false);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("blur", onDragAbort);
  };

  // 6. Pointer-based dock item reordering in Edit Mode (isolated from × remove button)
  const handleEntryPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    startIdx: number
  ) => {
    if (!isEditing || e.button !== 0) return;

    e.preventDefault();
    e.stopPropagation();

    setDragIndex(startIdx);
    setDropTargetIndex(startIdx);
    let currentTarget = startIdx;

    const onPointerMove = (moveEvt: PointerEvent) => {
      const hit = document.elementFromPoint(moveEvt.clientX, moveEvt.clientY);
      const slot = hit?.closest("[data-entry-slot]") as HTMLElement | null;
      if (slot) {
        const idx = Number(slot.dataset.entrySlot);
        if (!Number.isNaN(idx) && idx !== currentTarget) {
          currentTarget = idx;
          setDropTargetIndex(idx);
        }
      }
    };

    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      if (currentTarget !== startIdx) {
        reorderEntries(startIdx, currentTarget);
      }
      setDragIndex(null);
      setDropTargetIndex(null);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (activeWidgetPopover !== null) {
      void setActiveWidgetPopover(null);
    }
    openContextMenu(e.clientX, e.clientY);
  };

  const containerAlignment =
    baseEdge === "bottom"
      ? `items-end pb-1 ${
          alignPart === "left"
            ? "justify-start pl-1"
            : alignPart === "right"
              ? "justify-end pr-1"
              : "justify-center"
        }`
      : baseEdge === "top"
        ? `items-start pt-1 ${
            alignPart === "left"
              ? "justify-start pl-1"
              : alignPart === "right"
                ? "justify-end pr-1"
                : "justify-center"
          }`
        : baseEdge === "left"
          ? `items-center justify-start pl-1 ${
              alignPart === "top"
                ? "!items-start pt-1"
                : alignPart === "bottom"
                  ? "!items-end pb-1"
                  : ""
            }`
          : `items-center justify-end pr-1 ${
              alignPart === "top"
                ? "!items-start pt-1"
                : alignPart === "bottom"
                  ? "!items-end pb-1"
                  : ""
            }`;

  const transformOrigin =
    baseEdge === "bottom"
      ? alignPart === "left"
        ? "bottom left"
        : alignPart === "right"
          ? "bottom right"
          : "bottom center"
      : baseEdge === "top"
        ? alignPart === "left"
          ? "top left"
          : alignPart === "right"
            ? "top right"
            : "top center"
        : baseEdge === "left"
          ? alignPart === "top"
            ? "top left"
            : alignPart === "bottom"
              ? "bottom left"
              : "left center"
          : alignPart === "top"
            ? "top right"
            : alignPart === "bottom"
              ? "bottom right"
              : "right center";

  const bannerAlignClass =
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

  const dockVisible = isDockHovered || hasOverlay || isEditing || isDraggingDock;
  const hiddenOffset =
    baseEdge === "top"
      ? { y: -88, x: 0 }
      : baseEdge === "left"
        ? { x: -88, y: 0 }
        : baseEdge === "right"
          ? { x: 88, y: 0 }
          : { y: 88, x: 0 };

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isFileDialogOpen) {
          dismissAllOverlays();
        }
      }}
      className={`relative flex h-full w-full ${containerAlignment}`}
    >
      <div onMouseDown={(e) => e.stopPropagation()}>
        <FolderPopover />
        <DockContextMenu />
      </div>

      {/* Floating Edit Mode Pill */}
      {isEditing && !hasOverlay && (
        <div
          style={{
            background: "var(--surface-popover)",
            border: "1px solid var(--border-hairline-strong)",
            [baseEdge]: `${pillOffsetPx}px`,
          }}
          className={`fixed z-40 flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] shadow-xl backdrop-blur-xl ${bannerAlignClass}`}
        >
          <span className="text-[var(--text-secondary)]">
            Drag to reorder • × to remove
          </span>
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className="flex cursor-pointer items-center gap-1 rounded-full bg-[var(--accent-active)] px-2.5 py-0.5 text-[11px] font-semibold text-[oklch(0.14_0.02_250)] transition-opacity hover:opacity-90"
          >
            <Check className="h-3 w-3" />
            <span>Done</span>
          </button>
        </div>
      )}

      <motion.nav
        ref={pillRef}
        aria-label="Smart Dock"
        onMouseDown={handleDockBackgroundMouseDown}
        onContextMenu={handleContextMenu}
        animate={
          dockVisible
            ? { scale: scaleRatio, x: 0, y: 0, opacity: 1 }
            : { scale: scaleRatio, x: hiddenOffset.x, y: hiddenOffset.y, opacity: 0 }
        }
        transition={{
          type: "spring",
          stiffness: 420,
          damping: 32,
          mass: 0.7,
        }}
        style={{
          transformOrigin,
          background: isEditing || isDraggingDock ? "var(--surface-dock)" : "oklch(0.14 0.01 250 / 0.24)",
          border: isEditing
            ? "1px solid var(--accent-active)"
            : isDraggingDock
              ? "1px solid var(--border-hairline-strong)"
              : "1px solid oklch(1 0 0 / 0.08)",
          borderRadius: `${settings.cornerRadius}px`,
          boxShadow: isDraggingDock
            ? "0 20px 44px oklch(0.05 0.01 250 / 0.72), 0 0 0 1.5px var(--accent-active)"
            : "0 4px 18px oklch(0.04 0.01 250 / 0.18)",
        }}
        className={`flex select-none items-center gap-2 backdrop-blur-xl will-change-transform ${
          isDraggingDock
            ? "cursor-grabbing"
            : isEditing
              ? "cursor-default"
              : "cursor-grab"
        } ${isVertical ? "w-[62px] flex-col py-2.5" : "h-[62px] flex-row px-2.5"}`}
      >
        {!isEditing && (
          <div
            title="Drag to move dock location • Right-click for menu"
            className={`flex shrink-0 cursor-grab items-center justify-center rounded-full text-white/30 transition-colors hover:bg-white/10 hover:text-white/75 active:cursor-grabbing ${
              isVertical ? "h-4 w-7" : "h-7 w-4"
            }`}
          >
            {isVertical ? (
              <GripHorizontal className="h-3.5 w-3.5" />
            ) : (
              <GripVertical className="h-3.5 w-3.5" />
            )}
          </div>
        )}

        <div
          data-dock-item="true"
          className={`flex items-center gap-2 ${
            isVertical ? "flex-col" : "flex-row"
          }`}
        >
          {entries.map((entry, idx) => {
            const isBeingDragged = dragIndex === idx;
            const isDropTarget =
              dropTargetIndex === idx && dragIndex !== null && dragIndex !== idx;

            return (
              <div
                key={entry.id}
                data-entry-slot={idx}
                className={`relative rounded-[14px] transition-transform ${
                  isBeingDragged ? "scale-95 opacity-45" : ""
                } ${isDropTarget ? "ring-2 ring-[var(--accent-active)]" : ""}`}
              >
                <div
                  onPointerDown={(e) => handleEntryPointerDown(e, idx)}
                  className={
                    isEditing
                      ? "cursor-grab active:cursor-grabbing [&_*]:pointer-events-none"
                      : ""
                  }
                >
                  {entry.kind === "app" ? (
                    <DockAppIcon app={entry} />
                  ) : (
                    <FolderPill folder={entry} />
                  )}
                </div>

                {isEditing && (
                  <button
                    type="button"
                    data-remove-entry="true"
                    title={`Remove ${entry.name}`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      removeEntry(entry.id);
                    }}
                    className="absolute -right-1.5 -top-1.5 z-30 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-[oklch(0.45_0.18_25)] text-white shadow-md transition-transform hover:scale-110"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            );
          })}

          {isEditing && (
            <button
              type="button"
              title="Add App to Dock"
              onClick={() => setActiveModal("add-app")}
              style={{
                background: "var(--surface-pill)",
                border: "1px dashed var(--accent-active)",
              }}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-[14px] text-[var(--accent-active)] transition-colors hover:bg-[var(--surface-pill-hover)]"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
        </div>
      </motion.nav>
    </div>
  );
};