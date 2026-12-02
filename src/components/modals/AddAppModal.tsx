import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderOpen, Plus, Search } from "lucide-react";
import { isAppInEntries, useDockStore } from "../../store/useDockStore";
import type { IndexedAppItem } from "../../types/command";

export const AddAppModal: React.FC = () => {
  const activeModal = useDockStore((s) => s.activeModal);
  const setActiveModal = useDockStore((s) => s.setActiveModal);
  const setFileDialogOpen = useDockStore((s) => s.setFileDialogOpen);
  const addApp = useDockStore((s) => s.addApp);
  const entries = useDockStore((s) => s.entries);
  const settings = useDockStore((s) => s.settings);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<IndexedAppItem[]>([]);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (activeModal !== "add-app") return;
    const timer = window.setTimeout(() => {
      void invoke<IndexedAppItem[]>("search_indexed_apps", {
        query: searchQuery.trim(),
      })
        .then((res) => setSearchResults(res))
        .catch(() => setSearchResults([]));
    }, 40);
    return () => window.clearTimeout(timer);
  }, [activeModal, searchQuery]);

  if (activeModal !== "add-app") return null;

  const baseEdge = settings.position.split("-")[0];
  const alignPart = settings.position.split("-")[1];
  const dockScale = settings.dockScale ?? 100;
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

  const handleBrowse = async () => {
    setFileDialogOpen(true);
    try {
      const picked = await invoke<string | null>("pick_executable_file");
      if (picked) {
        const cleanPicked = picked.trim().replace(/^"+|"+$/g, "");
        setTarget(cleanPicked);
        if (!name.trim()) {
          const baseName = cleanPicked
            .split(/[\\/]/)
            .pop()
            ?.replace(/\.(exe|lnk|bat|cmd)$/i, "");
          if (baseName) {
            setName(baseName.charAt(0).toUpperCase() + baseName.slice(1));
          }
        }
      }
    } catch {
      // Safe no-op outside Tauri
    } finally {
      window.focus();
      window.setTimeout(() => setFileDialogOpen(false), 250);
    }
  };

  const handlePickIndexedApp = async (app: IndexedAppItem) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await addApp({
        name: app.name,
        target: app.target,
        iconKey: "terminal",
        iconDataUrl: app.iconDataUrl ?? undefined,
        accentHue: 225,
      });
      if (!res.added && res.error) {
        setErrorMsg(res.error);
      }
    } finally {
      submittingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTarget = target.trim().replace(/^"+|"+$/g, "");
    if (!cleanTarget || submittingRef.current) return;

    let resolvedName = name.trim();
    if (!resolvedName) {
      const baseName = cleanTarget
        .split(/[\\/]/)
        .pop()
        ?.replace(/\.(exe|lnk|bat|cmd)$/i, "");
      resolvedName = baseName
        ? baseName.charAt(0).toUpperCase() + baseName.slice(1)
        : "App";
    }

    submittingRef.current = true;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await addApp({
        name: resolvedName,
        target: cleanTarget,
        iconKey: "terminal",
        accentHue: 225,
      });
      if (res.added) {
        setName("");
        setTarget("");
        setSearchQuery("");
      } else if (res.error) {
        setErrorMsg(res.error);
      }
    } finally {
      submittingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        background: "var(--surface-popover)",
        border: "1px solid var(--border-hairline-strong)",
        [baseEdge]: `${pillOffsetPx}px`,
      }}
      className={`fixed z-50 w-80 max-w-[92vw] rounded-[18px] p-3.5 shadow-2xl backdrop-blur-xl ${alignClass}`}
    >
      <div className="flex items-center justify-between border-b border-[var(--divider-hairline)] pb-2">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          Add App to Dock
        </span>
        <button
          type="button"
          onClick={() => setActiveModal(null)}
          className="cursor-pointer text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          Cancel
        </button>
      </div>

      {errorMsg && (
        <div className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 py-1.5 text-[11px] text-amber-200">
          {errorMsg}
        </div>
      )}

      {/* Search Installed Apps */}
      <div className="mt-2.5 flex flex-col gap-1.5">
        <div className="flex items-center gap-2 rounded-[9px] border border-[var(--border-hairline)] bg-[oklch(0.15_0.01_250)] px-2.5 py-1.5">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--accent-active)]" />
          <input
            type="text"
            placeholder="Search installed apps..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
          />
        </div>

        <div className="max-h-36 divide-y divide-white/8 overflow-y-auto rounded-[10px] border border-[var(--border-hairline)] bg-[oklch(0.15_0.01_250)] px-1.5">
          {searchResults.length === 0 ? (
            <div className="py-3 text-center text-[11px] text-[var(--text-muted)]">
              No matching apps found.
            </div>
          ) : (
            searchResults.slice(0, 12).map((app) => {
              const alreadyAdded = isAppInEntries(entries, app.target);
              return (
                <button
                  key={app.id}
                  type="button"
                  disabled={isSaving || alreadyAdded}
                  onClick={() => void handlePickIndexedApp(app)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 py-1.5 text-left transition-colors hover:bg-white/8 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {app.iconDataUrl ? (
                      <img
                        src={app.iconDataUrl}
                        alt=""
                        className="h-5 w-5 shrink-0 rounded object-contain"
                      />
                    ) : (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-white/10 font-mono text-[9px] font-bold text-white/80">
                        {app.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <span className="truncate text-[11.5px] font-medium text-[var(--text-primary)]">
                      {app.name}
                    </span>
                  </div>
                  <span className="shrink-0 text-[10px] font-semibold text-[var(--accent-active)]">
                    {alreadyAdded ? "Added ✓" : "+ Add"}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Or Custom Path */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="mt-2.5 flex flex-col gap-2 border-t border-[var(--divider-hairline)] pt-2.5 text-xs"
      >
        <div className="flex flex-col gap-1">
          <label className="text-[10px] text-[var(--text-secondary)]">
            Or Enter Custom Path / Browse
          </label>
          <div className="flex items-center gap-1">
            <input
              type="text"
              placeholder="C:\...\app.exe or ms-settings:"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="min-w-0 flex-1 rounded-[9px] border border-[var(--border-hairline)] bg-[oklch(0.15_0.01_250)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-active)]"
            />
            <button
              type="button"
              title="Browse .exe"
              onClick={() => void handleBrowse()}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[9px] border border-[var(--border-hairline)] bg-[oklch(0.17_0.01_250)] text-[var(--text-secondary)] hover:border-[var(--accent-active)] hover:text-[var(--text-primary)]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <input
          type="text"
          placeholder="App Name (optional)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={24}
          className="rounded-[9px] border border-[var(--border-hairline)] bg-[oklch(0.15_0.01_250)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-active)]"
        />

        <button
          type="submit"
          disabled={!target.trim() || isSaving}
          className="mt-0.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-[var(--accent-active)] py-1.5 text-xs font-semibold text-[oklch(0.14_0.02_250)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{isSaving ? "Adding..." : "Pin to Dock"}</span>
        </button>
      </form>
    </div>
  );
};
