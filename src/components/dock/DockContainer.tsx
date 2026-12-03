import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { motion, useMotionValue } from "framer-motion";
import { FolderOpen, GripHorizontal, GripVertical, LayoutGrid, Pin, Rocket, Trash2 } from "lucide-react";
import { MinimizedWindowTile, type OpenWindowItem } from "./MinimizedWindowTile";
import { RecycleBinTile } from "./RecycleBinTile";
import { MinimizeOverlay } from "./MinimizeOverlay";
import { useDockStore } from "../../store/useDockStore";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { useCommandStore } from "../../store/useCommandStore";
import { DockAppIcon } from "./DockAppIcon";
import { FolderPill } from "./FolderPill";
import { FolderPopover } from "./FolderPopover";
import { DockContextMenu } from "../menus/DockContextMenu";
import { DockAppItem, DockEntry, DockPosition } from "../../types/dock";
import type { IndexedAppItem } from "../../types/command";

const PINNED_START_APPS_KV = "auradock_start_pinned_apps_v2";

interface DockEntryContextState {
  entry: DockEntry;
  x: number;
  y: number;
}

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
  const aiModalOpen = useCommandStore((s) => s.aiModalOpen);
  const hydrate = useDockStore((s) => s.hydrate);
  const syncRunningApps = useDockStore((s) => s.syncRunningApps);

  const pillRef = useRef<HTMLElement>(null);
  const [displayTick, setDisplayTick] = useState(0);
  const [isDraggingDock, setIsDraggingDock] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [appCtxMenu, setAppCtxMenu] = useState<DockEntryContextState | null>(null);
  const [isDockHovered, setIsDockHovered] = useState(false);
  const [startupPeek, setStartupPeek] = useState(true);
  const [openWindows, setOpenWindows] = useState<OpenWindowItem[]>([]);
  const hoverHideTimer = useRef<number | null>(null);
  const mouseX = useMotionValue(Infinity);

  useEffect(() => {
    const fetchWindows = () => {
      void invoke<OpenWindowItem[]>("list_open_windows")
        .then((res) => setOpenWindows(res))
        .catch(() => {});
    };
    fetchWindows();
    const t = window.setInterval(fetchWindows, 3000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setStartupPeek(false), 3000);
    return () => window.clearTimeout(t);
  }, []);

  const baseEdge = settings.position.split("-")[0];
  const alignPart = settings.position.split("-")[1];
  const isVertical = baseEdge === "left" || baseEdge === "right";
  const hasOverlay =
    openFolderId !== null ||
    contextMenuOpen ||
    appCtxMenu !== null ||
    activeModal !== null ||
    aiModalOpen ||
    activeWidgetPopover !== null;
  const scaleRatio = (settings.dockScale ?? 100) / 100;
  const pillOffsetPx = Math.round(62 * scaleRatio) + 12;

  const dismissAllOverlays = React.useCallback(() => {
    dismissDockOverlays();
    setAppCtxMenu(null);
    if (useCommandStore.getState().aiModalOpen) {
      useCommandStore.getState().setAiModalOpen(false);
    }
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
    const itemCount =
      entries.length + openWindows.length + 4 + (isEditing ? 1 : 0);

    const basePillLength = Math.max(
      aiModalOpen ? 520 : activeModal === "start-menu" ? 420 : 380,
      itemCount * 56 + 68
    );
    const maxPillLength = Math.round(basePillLength * 1.35);
    const maxPillThickness = Math.round(62 * 1.35);

    const widthLogical = isVertical
      ? Math.max(360, maxPillThickness + 340)
      : Math.max(420, maxPillLength);
    const heightLogical = isVertical
      ? Math.max(540, maxPillLength)
      : Math.max(560, maxPillThickness + 470);

    const effectiveEdgeOffset =
      baseEdge === "top" ? settings.edgeOffset + 44 : settings.edgeOffset;

    void invoke("sync_dock_geometry", {
      widthLogical,
      heightLogical,
      position: settings.position,
      edgeOffset: effectiveEdgeOffset,
      axisOffset: settings.axisOffset,
      dockScale: scaleRatio,
    }).catch(() => {});
  }, [
    entries.length,
    openWindows.length,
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

  // 6. Always-on pointer-based dock item reordering (6px threshold prevents accidental drag on click)
  const handleEntryPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    startIdx: number
  ) => {
    if (e.button !== 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    let dragStarted = false;
    let currentTarget = startIdx;

    const onPointerMove = (moveEvt: PointerEvent) => {
      if (!dragStarted) {
        if (Math.hypot(moveEvt.clientX - startX, moveEvt.clientY - startY) < 6) {
          return;
        }
        dragStarted = true;
        setAppCtxMenu(null);
        setDragIndex(startIdx);
        setDropTargetIndex(startIdx);
      }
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

      if (dragStarted) {
        const suppressClick = (clickEvt: MouseEvent) => {
          clickEvt.preventDefault();
          clickEvt.stopPropagation();
        };
        window.addEventListener("click", suppressClick, { capture: true, once: true });
        window.setTimeout(
          () => window.removeEventListener("click", suppressClick, { capture: true }),
          80
        );
        if (currentTarget !== startIdx) {
          reorderEntries(startIdx, currentTarget);
        }
      }
      setDragIndex(null);
      setDropTargetIndex(null);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  };

  const handlePinToStartMenu = async (app: DockAppItem) => {
    setAppCtxMenu(null);
    try {
      const raw = await invoke<string | null>("load_kv_state", { key: PINNED_START_APPS_KV });
      const list: IndexedAppItem[] = raw ? (JSON.parse(raw) as IndexedAppItem[]) : [];
      if (!list.some((a) => a.target.toLowerCase() === app.target.toLowerCase())) {
        list.push({
          id: app.id,
          name: app.name,
          target: app.target,
          iconDataUrl: app.iconDataUrl ?? null,
          source: "start_pinned",
        });
        await invoke("save_kv_state", {
          key: PINNED_START_APPS_KV,
          payload: JSON.stringify(list),
        });
      }
    } catch {
      // Safe no-op
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setAppCtxMenu(null);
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

  const dockVisible = isDockHovered || hasOverlay || startupPeek || isEditing || isDraggingDock;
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
        <MinimizeOverlay />
        <FolderPopover />
        <DockContextMenu />
        {appCtxMenu && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              left: Math.max(8, Math.min(appCtxMenu.x, window.innerWidth - 196)),
              ...(baseEdge === "top"
                ? { top: pillOffsetPx + 44 }
                : { bottom: pillOffsetPx }),
              background: "oklch(0.16 0.015 250 / 0.94)",
              border: "1px solid oklch(1 0 0 / 0.18)",
            }}
            className="fixed z-50 w-48 rounded-xl p-1 text-[11px] shadow-2xl backdrop-blur-2xl"
          >
            <button
              type="button"
              onClick={() => {
                removeEntry(appCtxMenu.entry.id);
                setAppCtxMenu(null);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white/90 hover:bg-white/12"
            >
              <Trash2 className="h-3.5 w-3.5 text-white/75" />
              <span>
                {appCtxMenu.entry.kind === "folder"
                  ? "Remove Folder from Dock"
                  : "Remove from Dock"}
              </span>
            </button>
            {appCtxMenu.entry.kind === "app" && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (appCtxMenu.entry.kind === "app") {
                      void handlePinToStartMenu(appCtxMenu.entry);
                    }
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white/90 hover:bg-white/12"
                >
                  <Pin className="h-3.5 w-3.5 text-sky-300" />
                  <span>Pin to Start Menu</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target =
                      appCtxMenu.entry.kind === "app" ? appCtxMenu.entry.target : "";
                    setAppCtxMenu(null);
                    if (target) {
                      void invoke("open_file_location", { target }).catch(() => {});
                    }
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white/90 hover:bg-white/12"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-amber-300" />
                  <span>Open File Location</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAppCtxMenu(null);
                    void invoke("open_uninstall_settings").catch(() => {});
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-red-200 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5 text-red-300" />
                  <span>Uninstall</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <motion.nav
        ref={pillRef}
        aria-label="Smart Dock"
        onMouseDown={handleDockBackgroundMouseDown}
        onMouseMove={(e) => {
          if (!isVertical) mouseX.set(e.clientX);
        }}
        onMouseLeave={() => mouseX.set(Infinity)}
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
          background: "var(--surface-dock)",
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
          {/* Minimalist Start Menu Button */}
          <button
            type="button"
            title="Start Menu"
            onClick={() =>
              setActiveModal(activeModal === "start-menu" ? null : "start-menu")
            }
            style={{
              background:
                activeModal === "start-menu"
                  ? "oklch(0.78 0.12 230 / 0.24)"
                  : "var(--surface-pill)",
              border:
                activeModal === "start-menu"
                  ? "1px solid var(--accent-active)"
                  : "1px solid var(--border-hairline)",
            }}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[14px] text-sky-300 transition-transform hover:scale-105 hover:bg-[var(--surface-pill-hover)] active:scale-95"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
              <path d="M3 3h8.5v8.5H3V3Zm9.5 0H21v8.5h-8.5V3ZM3 12.5h8.5V21H3v-8.5Zm9.5 0H21V21h-8.5v-8.5Z" />
            </svg>
          </button>

          {/* Launchpad Button (2nd item on dock, F4) */}
          <button
            type="button"
            title="Launchpad (F4)"
            onClick={() => {
              void invoke("toggle_launchpad").catch(() => {});
            }}
            style={{
              background: "var(--surface-pill)",
              border: "1px solid var(--border-hairline)",
            }}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[14px] text-emerald-300 transition-transform hover:scale-105 hover:bg-[var(--surface-pill-hover)] active:scale-95"
          >
            <Rocket className="h-4.5 w-4.5" />
          </button>

          {/* Widget Gallery Button */}
          <button
            type="button"
            title="Open Widget Gallery"
            onClick={() => {
              void invoke("open_widget_gallery_window").catch(() => {
                setActiveModal("widgets");
              });
            }}
            style={{
              background: "var(--surface-pill)",
              border: "1px solid var(--border-hairline)",
            }}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[14px] text-white/90 transition-transform hover:scale-105 hover:bg-[var(--surface-pill-hover)] active:scale-95"
          >
            <LayoutGrid className="h-4.5 w-4.5 text-[var(--accent-active)]" />
          </button>

          <div
            className={
              isVertical ? "h-px w-7 bg-white/12" : "h-7 w-px bg-white/12"
            }
          />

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
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dismissDockOverlays();
                    setAppCtxMenu({ entry, x: e.clientX, y: e.clientY });
                  }}
                >
                  {entry.kind === "app" ? (
                    <DockAppIcon app={entry} mouseX={isVertical ? undefined : mouseX} />
                  ) : (
                    <FolderPill folder={entry} />
                  )}
                </div>
              </div>
            );
          })}

          {openWindows.length > 0 && (
            <>
              <div
                className={
                  isVertical
                    ? "h-px w-7 bg-[oklch(0.92_0.01_250_/_0.14)]"
                    : "h-7 w-px bg-[oklch(0.92_0.01_250_/_0.14)]"
                }
              />
              {openWindows.map((w) => (
                <MinimizedWindowTile key={w.hwnd} win={w} />
              ))}
            </>
          )}

          <div
            className={
              isVertical
                ? "h-px w-7 bg-[oklch(0.92_0.01_250_/_0.14)]"
                : "h-7 w-px bg-[oklch(0.92_0.01_250_/_0.14)]"
            }
          />
          <RecycleBinTile />
        </div>
      </motion.nav>
    </div>
  );
};