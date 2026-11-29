import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Pencil } from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import { DockAppIcon } from "./DockAppIcon";
import { DockFolderItem } from "../../types/dock";

export const FolderPopover: React.FC = () => {
  const entries = useDockStore((s) => s.entries);
  const position = useDockStore((s) => s.settings.position);
  const dockScale = useDockStore((s) => s.settings.dockScale ?? 100);
  const openFolderId = useDockStore((s) => s.openFolderId);
  const setOpenFolder = useDockStore((s) => s.setOpenFolder);
  const renameFolder = useDockStore((s) => s.renameFolder);
  const ejectAppFromFolder = useDockStore((s) => s.ejectAppFromFolder);

  const folder = entries.find(
    (e): e is DockFolderItem => e.kind === "folder" && e.id === openFolderId
  );

  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (folder) {
      setDraftName(folder.name);
      setIsEditingName(false);
    }
  }, [folder?.id, folder?.name]);

  useEffect(() => {
    if (isEditingName) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditingName]);

  const commitRename = () => {
    if (folder && draftName.trim()) {
      renameFolder(folder.id, draftName);
    }
    setIsEditingName(false);
  };

  const baseEdge = position.split("-")[0];
  const alignPart = position.split("-")[1];
  const pillOffsetPx = Math.round(62 * (dockScale / 100)) + 14;

  const alignClass =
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

  return (
    <AnimatePresence>
      {folder && (
        <motion.div
          key={folder.id}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          style={{
            background: "var(--surface-popover)",
            border: "1px solid var(--border-hairline-strong)",
            [baseEdge]: `${pillOffsetPx}px`,
          }}
          className={`fixed z-40 flex flex-col gap-2.5 rounded-[18px] px-3.5 py-3 shadow-2xl backdrop-blur-xl ${alignClass}`}
        >
          <div className="flex items-center justify-between gap-4 border-b border-[var(--divider-hairline)] pb-1.5">
            {isEditingName ? (
              <input
                ref={inputRef}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename();
                  if (e.key === "Escape") setIsEditingName(false);
                }}
                maxLength={24}
                className="w-36 rounded bg-[oklch(0.24_0.015_250)] px-1.5 py-0.5 text-xs font-medium text-[var(--text-primary)] outline-none ring-1 ring-[var(--accent-active)]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingName(true)}
                className="group flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent-active)]"
              >
                <span>{folder.name}</span>
                <Pencil className="h-3 w-3 opacity-50 transition-opacity group-hover:opacity-100" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setOpenFolder(null)}
              className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
            >
              Esc
            </button>
          </div>

          <div className="flex items-center gap-3">
            {folder.apps.map((app) => (
              <div key={app.id} className="group/item relative flex flex-col items-center gap-1">
                <DockAppIcon app={app} size="folder" />
                <span className="max-w-[52px] truncate text-[10px] text-[var(--text-secondary)]">
                  {app.name}
                </span>
                <button
                  type="button"
                  title="Remove from group"
                  onClick={() => ejectAppFromFolder(folder.id, app.id)}
                  className="absolute -right-1 -top-1 hidden h-4 w-4 cursor-pointer items-center justify-center rounded-full border border-[var(--border-hairline-strong)] bg-[oklch(0.22_0.015_250)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] group-hover/item:flex"
                >
                  <ArrowUpRight className="h-2.5 w-2.5" />
                </button>
              </div>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};