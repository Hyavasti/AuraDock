import React, { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { motion } from "framer-motion";
import { AppWindow, ChevronLeft, ChevronRight, RefreshCw, Search, X } from "lucide-react";
import {
  useLaunchpadStore,
  type InstalledAppEntry,
  type LaunchpadEntry,
  type LaunchpadFolder,
} from "../../store/useLaunchpadStore";

const PAGE_SIZE = 35; // 7 columns x 5 rows

export const LaunchpadOverlay: React.FC = () => {
  const {
    entries,
    loading,
    hydrateLaunchpad,
    refreshCatalog,
    reorderEntries,
    groupIntoFolder,
    renameFolder,
  } = useLaunchpadStore();

  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [openFolder, setOpenFolder] = useState<LaunchpadFolder | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const dismiss = () => {
    setOpenFolder(null);
    void invoke("hide_launchpad").catch(() => {});
  };

  useEffect(() => {
    void hydrateLaunchpad();
    searchRef.current?.focus();

    let unlistenOpen: (() => void) | undefined;
    void listen("launchpad-opened", () => {
      setQuery("");
      setOpenFolder(null);
      setTimeout(() => searchRef.current?.focus(), 40);
    }).then((fn) => {
      unlistenOpen = fn;
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (openFolder) {
          setOpenFolder(null);
        } else {
          dismiss();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      unlistenOpen?.();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [hydrateLaunchpad, openFolder]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    const flat: LaunchpadEntry[] = [];
    for (const item of entries) {
      if (item.kind === "app") {
        if (item.name.toLowerCase().includes(q)) flat.push(item);
      } else {
        for (const child of item.apps) {
          if (child.name.toLowerCase().includes(q)) {
            flat.push({
              kind: "app",
              id: child.id,
              name: child.name,
              target: child.target,
              iconDataUrl: child.iconDataUrl,
            });
          }
        }
      }
    }
    return flat;
  }, [entries, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const launchTarget = async (target: string) => {
    dismiss();
    await invoke("launch_app", { target }).catch(() => {});
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 1.04 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 360, damping: 32 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          if (openFolder) setOpenFolder(null);
          else dismiss();
        }
      }}
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > 25 || Math.abs(e.deltaX) > 25) {
          if (e.deltaY > 0 || e.deltaX > 0) {
            setPage((p) => Math.min(totalPages - 1, p + 1));
          } else {
            setPage((p) => Math.max(0, p - 1));
          }
        }
      }}
      style={{ background: "oklch(0.14 0.015 250 / 0.72)" }}
      className="fixed inset-0 flex h-screen w-screen flex-col items-center justify-between px-12 py-10 text-white backdrop-blur-2xl select-none"
    >
      {/* Top Search Bar */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          background: "oklch(0.20 0.015 250 / 0.55)",
          border: "1px solid oklch(0.92 0.01 250 / 0.14)",
        }}
        className="flex w-72 items-center gap-2 rounded-full px-3.5 py-1.5 shadow-xl backdrop-blur-xl"
      >
        <Search className="h-3.5 w-3.5 text-white/60" />
        <input
          ref={searchRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
          placeholder="Search Launchpad..."
          className="w-full bg-transparent text-xs text-white placeholder:text-white/45 focus:outline-none"
        />
        <button
          type="button"
          title="Rescan installed apps"
          onClick={() => void refreshCatalog()}
          className="cursor-pointer text-white/55 hover:text-white"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* 7x5 Paginated App Grid */}
      <div className="relative flex w-full max-w-5xl flex-1 items-center justify-center">
        {totalPages > 1 && safePage > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPage((p) => Math.max(0, p - 1));
            }}
            className="absolute -left-8 cursor-pointer rounded-full bg-white/10 p-2 text-white/80 hover:bg-white/20"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        <div className="grid w-full grid-cols-7 gap-x-6 gap-y-7">
          {pageItems.map((entry) => {
            if (entry.kind === "folder") {
              return (
                <div
                  key={entry.id}
                  draggable
                  onDragStart={() => setDragId(entry.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragId && dragId !== entry.id) {
                      void groupIntoFolder(dragId, entry.id);
                    }
                    setDragId(null);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenFolder(entry);
                  }}
                  className="group flex cursor-pointer flex-col items-center gap-2"
                >
                  <div
                    style={{
                      background: "oklch(0.24 0.015 250 / 0.65)",
                      border: "1px solid oklch(0.92 0.01 250 / 0.16)",
                    }}
                    className="grid h-16 w-16 grid-cols-2 gap-1 rounded-[18px] p-2 shadow-xl transition-transform group-hover:scale-105"
                  >
                    {entry.apps.slice(0, 4).map((a) =>
                      a.iconDataUrl ? (
                        <img
                          key={a.id}
                          src={a.iconDataUrl}
                          alt={a.name}
                          className="h-5 w-5 rounded object-contain"
                        />
                      ) : (
                        <AppWindow key={a.id} className="h-5 w-5 text-white/70" />
                      )
                    )}
                  </div>
                  <span className="max-w-[92px] truncate text-center text-[11.5px] font-medium text-white/90 drop-shadow">
                    {entry.name}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={entry.id}
                draggable
                onDragStart={() => setDragId(entry.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.stopPropagation();
                  if (dragId && dragId !== entry.id) {
                    if (e.shiftKey) {
                      void groupIntoFolder(dragId, entry.id);
                    } else {
                      void reorderEntries(dragId, entry.id);
                    }
                  }
                  setDragId(null);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  void launchTarget(entry.target);
                }}
                className="group flex cursor-pointer flex-col items-center gap-2"
              >
                <div
                  style={{
                    background: "oklch(0.22 0.015 250 / 0.6)",
                    border: "1px solid oklch(0.92 0.01 250 / 0.14)",
                  }}
                  className="flex h-16 w-16 items-center justify-center rounded-[18px] shadow-xl transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                >
                  {entry.iconDataUrl ? (
                    <img
                      src={entry.iconDataUrl}
                      alt={entry.name}
                      draggable={false}
                      className="h-11 w-11 object-contain drop-shadow-md"
                    />
                  ) : (
                    <AppWindow className="h-8 w-8 text-white/80" />
                  )}
                </div>
                <span className="max-w-[96px] truncate text-center text-[11.5px] font-medium text-white/90 drop-shadow">
                  {entry.name}
                </span>
              </div>
            );
          })}
        </div>

        {totalPages > 1 && safePage < totalPages - 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPage((p) => Math.min(totalPages - 1, p + 1));
            }}
            className="absolute -right-8 cursor-pointer rounded-full bg-white/10 p-2 text-white/80 hover:bg-white/20"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Page Indicator Dots */}
      <div className="flex items-center gap-2">
        {Array.from({ length: totalPages }).map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPage(i);
            }}
            className={`h-2 w-2 cursor-pointer rounded-full transition-all ${
              i === safePage ? "w-5 bg-white" : "bg-white/30 hover:bg-white/60"
            }`}
          />
        ))}
      </div>

      {/* Expanded Folder Popover */}
      {openFolder && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            background: "oklch(0.18 0.015 250 / 0.88)",
            border: "1px solid oklch(0.92 0.01 250 / 0.16)",
          }}
          className="fixed top-1/2 left-1/2 z-50 w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-3xl p-5 shadow-2xl backdrop-blur-2xl"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <input
              type="text"
              value={openFolder.name}
              onChange={(e) => {
                const name = e.target.value;
                setOpenFolder({ ...openFolder, name });
                void renameFolder(openFolder.id, name);
              }}
              className="bg-transparent text-sm font-semibold text-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setOpenFolder(null)}
              className="cursor-pointer rounded-full p-1 text-white/65 hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-4 gap-4">
            {openFolder.apps.map((app: InstalledAppEntry) => (
              <button
                key={app.id}
                type="button"
                onClick={() => void launchTarget(app.target)}
                className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl p-2 hover:bg-white/10"
              >
                {app.iconDataUrl ? (
                  <img src={app.iconDataUrl} alt={app.name} className="h-10 w-10 object-contain" />
                ) : (
                  <AppWindow className="h-8 w-8 text-white/80" />
                )}
                <span className="max-w-[80px] truncate text-[10.5px] text-white/90">
                  {app.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
};
