import React, { useRef, useState } from "react";
import { motion, MotionValue, useMotionValue, useSpring, useTransform } from "framer-motion";
import {
  Folder,
  Terminal,
  Compass,
  Code2,
  FileText,
  Music2,
  Mail,
  Calendar,
} from "lucide-react";
import { AppIconKey, DockAppItem } from "../../types/dock";
import { useDockStore } from "../../store/useDockStore";

const ICON_MAP: Record<AppIconKey, React.ComponentType<{ className?: string }>> = {
  explorer: Folder,
  terminal: Terminal,
  browser: Compass,
  code: Code2,
  notes: FileText,
  music: Music2,
  mail: Mail,
  calendar: Calendar,
};

interface DockAppIconProps {
  app: DockAppItem;
  size?: "dock" | "folder";
  mouseX?: MotionValue<number>;
}

export const DockAppIcon: React.FC<DockAppIconProps> = ({
  app,
  size: _size = "dock",
  mouseX,
}) => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const fallbackMouseX = useMotionValue(Infinity);
  const activeMouseX = mouseX ?? fallbackMouseX;

  const distance = useTransform(activeMouseX, (val: number) => {
    const bounds = buttonRef.current?.getBoundingClientRect();
    if (!bounds || !Number.isFinite(val)) return 9999;
    return val - (bounds.x + bounds.width / 2);
  });

  const widthSync = useTransform(distance, [-140, 0, 140], [44, 65, 44]);
  const magSize = useSpring(widthSync, { stiffness: 380, damping: 28, mass: 0.35 });
  const launchApp = useDockStore((s) => s.launchApp);
  const isEditing = useDockStore((s) => s.isEditing);
  const draggedAppId = useDockStore((s) => s.draggedAppId);
  const hoveredTargetId = useDockStore((s) => s.hoveredTargetId);
  const setDraggedApp = useDockStore((s) => s.setDraggedApp);
  const setHoveredTarget = useDockStore((s) => s.setHoveredTarget);
  const groupAppsIntoFolder = useDockStore((s) => s.groupAppsIntoFolder);

  const [vacuumMode, setVacuumMode] = useState<"idle" | "open" | "minimize">("idle");

  const IconComponent = ICON_MAP[app.iconKey] ?? Folder;
  const canGroupDrag = false;

  const isDropTarget =
    canGroupDrag &&
    draggedAppId !== null &&
    draggedAppId !== app.id &&
    hoveredTargetId === app.id;

  const handleDragStart = (e: React.DragEvent) => {
    if (!canGroupDrag) return;
    e.dataTransfer.setData("text/plain", app.id);
    e.dataTransfer.effectAllowed = "move";
    setDraggedApp(app.id);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!canGroupDrag || !draggedAppId || draggedAppId === app.id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (hoveredTargetId !== app.id) {
      setHoveredTarget(app.id);
    }
  };

  const handleDragLeave = () => {
    if (hoveredTargetId === app.id) {
      setHoveredTarget(null);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!canGroupDrag) return;
    e.preventDefault();
    const sourceId = e.dataTransfer.getData("text/plain") || draggedAppId;
    if (sourceId && sourceId !== app.id) {
      groupAppsIntoFolder(sourceId, app.id);
    }
    setDraggedApp(null);
    setHoveredTarget(null);
  };

  const handleDragEnd = () => {
    setDraggedApp(null);
    setHoveredTarget(null);
  };

  const handleLaunchClick = async () => {
    const outcome = await launchApp(app);
    if (!isEditing) {
      setVacuumMode(outcome === "minimized" ? "minimize" : "open");
      window.setTimeout(() => setVacuumMode("idle"), 480);
    }
  };

  const isAnimating = vacuumMode !== "idle";

  return (
    <motion.button
      ref={buttonRef}
      type="button"
      title={app.name}
      onClick={() => void handleLaunchClick()}
      animate={
        vacuumMode === "open"
          ? {
              scaleX: [1, 1.18, 0.46, 1.08, 1],
              scaleY: [1, 0.84, 1.38, 0.92, 1],
              y: [0, 3, -22, -4, 0],
              opacity: [1, 1, 0.68, 1, 1],
            }
          : vacuumMode === "minimize"
            ? {
                scaleX: [1, 0.52, 1.16, 1],
                scaleY: [1, 1.34, 0.84, 1],
                y: [0, -14, 6, 0],
                opacity: [1, 0.65, 0.95, 1],
              }
            : { scaleX: 1, scaleY: 1, y: 0, opacity: 1 }
      }
      whileHover={isEditing || isAnimating ? undefined : { y: -3, scale: 1.06 }}
      whileTap={isEditing ? undefined : { scale: 0.94 }}
      transition={
        isAnimating
          ? { duration: 0.46, ease: [0.22, 1, 0.36, 1] }
          : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
      }
      style={{
        width: mouseX ? magSize : 44,
        height: mouseX ? magSize : 44,
        background: app.iconDataUrl
          ? "oklch(0.20 0.015 250 / 0.78)"
          : `oklch(0.24 0.035 ${app.accentHue} / 0.85)`,
        border: isDropTarget
          ? "1.5px solid var(--accent-drop-ring)"
          : "1px solid var(--border-hairline)",
        boxShadow: isDropTarget
          ? "0 0 0 3px oklch(0.76 0.14 195 / 0.25)"
          : "inset 0 1px 0 oklch(1 0 0 / 0.12)",
      }}
      className="group relative flex shrink-0 cursor-pointer items-center justify-center rounded-[14px] focus:outline-none"
    >
      <div
        draggable={canGroupDrag}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onDragEnd={handleDragEnd}
        className="flex h-full w-full items-center justify-center"
      >
        {app.iconDataUrl ? (
          <img
            src={app.iconDataUrl}
            alt={app.name}
            draggable={false}
            className="h-7 w-7 object-contain drop-shadow transition-transform duration-150 group-hover:scale-105"
          />
        ) : (
          <IconComponent className="h-5 w-5 text-[oklch(0.95_0.01_250)] transition-transform duration-150 group-hover:scale-105" />
        )}
      </div>

      {app.isRunning && (
        <span
          aria-hidden="true"
          style={{ backgroundColor: `oklch(0.82 0.14 ${app.accentHue})` }}
          className="absolute -bottom-1.5 h-1 w-1.5 rounded-full opacity-95"
        />
      )}
    </motion.button>
  );
};