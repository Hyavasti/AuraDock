import React, { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderOpen, Plus } from "lucide-react";
import { isAppInEntries, useDockStore } from "../../store/useDockStore";
import { AppIconKey } from "../../types/dock";

const QUICK_PRESETS: {
  name: string;
  target: string;
  iconKey: AppIconKey;
  accentHue: number;
}[] = [
  { name: "Chrome", target: "chrome.exe", iconKey: "browser", accentHue: 210 },
  { name: "VS Code", target: "code", iconKey: "code", accentHue: 215 },
  { name: "Spotify", target: "spotify:", iconKey: "music", accentHue: 145 },
  { name: "Notepad", target: "notepad.exe", iconKey: "notes", accentHue: 75 },
  { name: "Settings", target: "ms-settings:", iconKey: "explorer", accentHue: 235 },
  { name: "Calculator", target: "calc.exe", iconKey: "terminal", accentHue: 165 },
];

const ICON_OPTIONS: { key: AppIconKey; label: string }[] = [
  { key: "browser", label: "Web" },
  { key: "code", label: "Code" },
  { key: "terminal", label: "Term" },
  { key: "explorer", label: "Files" },
  { key: "notes", label: "Notes" },
  { key: "music", label: "Media" },
  { key: "mail", label: "Mail" },
  { key: "calendar", label: "Cal" },
];

const COLOR_HUES = [235, 205, 160, 145, 75, 25, 345, 280];

export const AddAppModal: React.FC = () => {
  const activeModal = useDockStore((s) => s.activeModal);
  const setActiveModal = useDockStore((s) => s.setActiveModal);
  const setFileDialogOpen = useDockStore((s) => s.setFileDialogOpen);
  const addApp = useDockStore((s) => s.addApp);
  const entries = useDockStore((s) => s.entries);
  const settings = useDockStore((s) => s.settings);

  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [iconKey, setIconKey] = useState<AppIconKey>("browser");
  const [accentHue, setAccentHue] = useState(215);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const submittingRef = useRef(false);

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

  const commitApp = async () => {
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
      const res = await addApp({ name: resolvedName, target: cleanTarget, iconKey, accentHue });
      if (res.added) {
        setName("");
        setTarget("");
      } else if (res.error) {
        setErrorMsg(res.error);
      }
    } finally {
      submittingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await commitApp();
  };

  const handlePresetClick = async (preset: (typeof QUICK_PRESETS)[number]) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await addApp(preset);
      if (!res.added && res.error) {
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
      className={`fixed z-50 w-76 rounded-[18px] p-3.5 shadow-2xl backdrop-blur-xl ${alignClass}`}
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

      {/* Quick Presets */}
      <div className="mt-2.5 flex flex-col gap-1">
        <span className="text-[10px] font-medium text-[var(--text-muted)]">
          Quick Add
        </span>
        <div className="grid grid-cols-3 gap-1">
          {QUICK_PRESETS.map((preset) => {
            const alreadyAdded = isAppInEntries(entries, preset.target);
            return (
              <button
                key={preset.name}
                type="button"
                disabled={isSaving || alreadyAdded}
                title={alreadyAdded ? `${preset.name} is already in your dock` : `Add ${preset.name}`}
                onClick={() => void handlePresetClick(preset)}
                className="flex cursor-pointer items-center justify-center gap-1 rounded-[8px] border border-[var(--border-hairline)] bg-[oklch(0.16_0.01_250)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-active)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {!alreadyAdded && <Plus className="h-2.5 w-2.5 text-[var(--accent-active)]" />}
                <span className="truncate">
                  {alreadyAdded ? `${preset.name} ✓` : preset.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="mt-2.5 flex flex-col gap-2 text-xs"
      >
        <div className="flex flex-col gap-1">
          <label className="text-[10px] text-[var(--text-secondary)]">
            App Name
          </label>
          <input
            type="text"
            placeholder="e.g. Discord"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            className="rounded-[9px] border border-[var(--border-hairline)] bg-[oklch(0.15_0.01_250)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-active)]"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[10px] text-[var(--text-secondary)]">
            Executable Path or Command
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

        {/* Icon Style */}
        <div className="flex flex-col gap-1">
          <span className="text-[10px] text-[var(--text-secondary)]">
            Fallback Icon Style
          </span>
          <div className="grid grid-cols-4 gap-1">
            {ICON_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setIconKey(opt.key)}
                className={`cursor-pointer rounded-[7px] py-1 text-[10px] font-medium transition-colors ${
                  iconKey === opt.key
                    ? "bg-[var(--accent-active)] text-[oklch(0.14_0.02_250)]"
                    : "bg-[oklch(0.15_0.01_250)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Accent Color */}
        <div className="flex items-center justify-between pt-0.5">
          <span className="text-[10px] text-[var(--text-secondary)]">
            Tile Tint
          </span>
          <div className="flex items-center gap-1.5">
            {COLOR_HUES.map((hue) => (
              <button
                key={hue}
                type="button"
                onClick={() => setAccentHue(hue)}
                style={{ backgroundColor: `oklch(0.65 0.16 ${hue})` }}
                className={`h-4 w-4 cursor-pointer rounded-full transition-transform ${
                  accentHue === hue
                    ? "scale-125 ring-2 ring-white"
                    : "opacity-75 hover:opacity-100"
                }`}
              />
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={!target.trim() || isSaving}
          className="mt-1 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-[var(--accent-active)] py-1.5 text-xs font-semibold text-[oklch(0.14_0.02_250)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{isSaving ? "Extracting Icon..." : "Pin to Dock"}</span>
        </button>
      </form>
    </div>
  );
};