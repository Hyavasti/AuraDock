import React from "react";
import { motion } from "framer-motion";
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
import { AppIconKey, DockFolderItem } from "../../types/dock";
import { useDockStore } from "../../store/useDockStore";

const MINI_ICONS: Record<AppIconKey, React.ComponentType<{ className?: string }>> = {
  explorer: Folder,
  terminal: Terminal,
  browser: Compass,
  code: Code2,
  notes: FileText,
  music: Music2,
  mail: Mail,
  calendar: Calendar,
};

interface FolderPillProps {
  folder: DockFolderItem;
}

export const FolderPill: React.FC<FolderPillProps> = ({ folder }) => {
  const openFolderId = useDockStore((s) => s.openFolderId);
  const setOpenFolder = useDockStore((s) => s.setOpenFolder);
  const draggedAppId = useDockStore((s) => s.draggedAppId);
  const hoveredTargetId = useDockStore((s) => s.hoveredTargetId);
  const setHoveredTarget = useDockStore((s) => s.setHoveredTarget);
  const setDraggedApp = useDockStore((s) => s.setDraggedApp);
  const groupAppsIntoFolder = useDockStore((s) => s.groupAppsIntoFolder);

  const isOpen = openFolderId === folder.id;
  const isDropTarget = draggedAppId !== null && hoveredTargetId === folder.id;
  const hasRunningChild = folder.apps.some((a) => a.isRunning);

  const handleDragOver = (e: React.DragEvent) => {
    if (!draggedAppId) return;
    e.preventDefault();
    if (hoveredTargetId !== folder.id) {
      setHoveredTarget(folder.id);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const sourceId = e.dataTransfer.getData("text/plain") || draggedAppId;
    if (sourceId) {
      groupAppsIntoFolder(sourceId, folder.id);
    }
    setDraggedApp(null);
    setHoveredTarget(null);
  };

  return (
    <motion.button
      type="button"
      title={folder.name}
      onDragOver={handleDragOver}
      onDragLeave={() => hoveredTargetId === folder.id && setHoveredTarget(null)}
      onDrop={handleDrop}
      onClick={() => setOpenFolder(isOpen ? null : folder.id)}
      whileHover={{ y: -3, scale: 1.05 }}
      whileTap={{ scale: 0.95 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      style={{
        background: isOpen ? "var(--surface-pill-hover)" : "var(--surface-pill)",
        border: isDropTarget
          ? "1.5px solid var(--accent-drop-ring)"
          : "1px solid var(--border-hairline)",
      }}
      className="relative grid h-11 w-11 shrink-0 cursor-pointer grid-cols-2 gap-1 rounded-[14px] p-1.5 focus:outline-none"
    >
      {folder.apps.slice(0, 4).map((app) => {
        const MiniIcon = MINI_ICONS[app.iconKey] ?? Folder;
        return (
          <span
            key={app.id}
            style={{ background: `oklch(0.28 0.04 ${app.accentHue} / 0.9)` }}
            className="flex h-full w-full items-center justify-center rounded-[5px]"
          >
            <MiniIcon className="h-2.5 w-2.5 text-[oklch(0.95_0.01_250)]" />
          </span>
        );
      })}

      {hasRunningChild && (
        <span
          aria-hidden="true"
          className="absolute -bottom-1.5 left-1/2 h-1 w-2 -translate-x-1/2 rounded-full bg-[var(--accent-active)]"
        />
      )}
    </motion.button>
  );
};