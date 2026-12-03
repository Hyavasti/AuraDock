import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Clock, Film, Image, Palette, RotateCcw, Square, Type } from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import { CLOCK_DESIGNS, DEFAULT_THEME, FONT_STYLES } from "../../utils/applyThemeTokens";
import type { ClockDesignId, DockThemeSettings, FontStyleId } from "../../types/dock";

const LIVE_WALLPAPER_KV = "auradock_live_wallpaper_v1";

const CONTAINER_PRESETS: { label: string; hue: number; chroma: number }[] = [
  { label: "Obsidian", hue: 250, chroma: 0.015 },
  { label: "Sapphire", hue: 235, chroma: 0.055 },
  { label: "Emerald", hue: 160, chroma: 0.055 },
  { label: "Rose", hue: 345, chroma: 0.055 },
  { label: "Amber", hue: 65, chroma: 0.055 },
  { label: "Slate", hue: 215, chroma: 0.01 },
];

const ACCENT_PRESETS: { label: string; hue: number }[] = [
  { label: "Sky", hue: 230 },
  { label: "Mint", hue: 160 },
  { label: "Coral", hue: 25 },
  { label: "Rose", hue: 345 },
  { label: "Gold", hue: 75 },
];

const LIVE_PRESETS: { id: string; label: string; preview: string }[] = [
  {
    id: "preset:aurora",
    label: "Aurora Obsidian",
    preview: "linear-gradient(135deg, oklch(0.32 0.12 210), oklch(0.24 0.1 155))",
  },
  {
    id: "preset:topography",
    label: "Solar Ember",
    preview: "linear-gradient(135deg, oklch(0.38 0.13 45), oklch(0.28 0.1 195))",
  },
  {
    id: "preset:silk",
    label: "Rose Silk",
    preview: "linear-gradient(135deg, oklch(0.34 0.12 335), oklch(0.28 0.1 245))",
  },
];

export const AppearanceSettingsTab: React.FC = () => {
  const settings = useDockStore((s) => s.settings);
  const updateSettings = useDockStore((s) => s.updateSettings);
  const theme: DockThemeSettings = settings.theme ?? DEFAULT_THEME;

  const [stillPath, setStillPath] = useState<string>("");
  const [liveActive, setLiveActive] = useState(false);
  const [liveSource, setLiveSource] = useState("preset:aurora");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    void invoke<string | null>("load_kv_state", { key: LIVE_WALLPAPER_KV })
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw) as { active?: boolean; source?: string };
          if (typeof parsed.active === "boolean") setLiveActive(parsed.active);
          if (parsed.source) setLiveSource(parsed.source);
        }
      })
      .catch(() => {});
  }, []);

  const patchTheme = (partial: Partial<DockThemeSettings>) => {
    updateSettings({ theme: { ...theme, ...partial } });
  };

  const handlePickStill = async () => {
    try {
      const path = await invoke<string | null>("pick_wallpaper_file", { kind: "image" });
      if (!path) return;
      // Automatically stop any active live video wallpaper before applying a static image
      setLiveActive(false);
      await invoke("save_kv_state", {
        key: LIVE_WALLPAPER_KV,
        payload: JSON.stringify({ active: false, source: liveSource }),
      }).catch(() => {});
      await invoke("set_live_wallpaper", { active: false, source: liveSource }).catch(() => {});

      setStillPath(path);
      await invoke("set_still_wallpaper", { path });
      setStatusMsg("Desktop still wallpaper updated.");
    } catch (err) {
      setStatusMsg(String(err));
    }
  };

  const applyLiveWallpaper = async (active: boolean, source: string) => {
    setLiveActive(active);
    setLiveSource(source);
    await invoke("save_kv_state", {
      key: LIVE_WALLPAPER_KV,
      payload: JSON.stringify({ active, source }),
    }).catch(() => {});
    await invoke("set_live_wallpaper", { active, source }).catch((err) => {
      setStatusMsg(String(err));
    });
    setStatusMsg(active ? "Live moving wallpaper active." : "Live wallpaper stopped.");
  };

  const handlePickVideo = async () => {
    try {
      const path = await invoke<string | null>("pick_wallpaper_file", { kind: "video" });
      if (!path) return;
      await applyLiveWallpaper(true, path);
    } catch (err) {
      setStatusMsg(String(err));
    }
  };

  return (
    <div className="space-y-4 text-[11.5px] text-white">
      {statusMsg && (
        <div className="rounded-xl border border-sky-400/30 bg-sky-500/15 px-3 py-2 text-[11px] text-sky-100">
          {statusMsg}
        </div>
      )}

      {/* 1. Container & Dock Colors */}
      <section className="space-y-3 rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <Palette className="h-4 w-4 text-[var(--accent-active)]" />
            <span>Container & Dock Colors</span>
          </div>
          <button
            type="button"
            onClick={() => updateSettings({ theme: DEFAULT_THEME })}
            className="flex cursor-pointer items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-medium text-white/85 hover:bg-white/20"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-[10.5px] text-white/80">Container Tint Presets</div>
          <div className="flex flex-wrap gap-1.5">
            {CONTAINER_PRESETS.map((p) => {
              const selected =
                Math.abs(theme.containerHue - p.hue) < 8 &&
                Math.abs(theme.containerChroma - p.chroma) < 0.015;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() =>
                    patchTheme({ containerHue: p.hue, containerChroma: p.chroma })
                  }
                  className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10.5px] font-medium transition-colors ${
                    selected
                      ? "border-[var(--accent-active)] bg-white/15 text-white"
                      : "border-white/15 bg-white/6 text-white/85 hover:bg-white/12"
                  }`}
                >
                  <span
                    style={{ background: `oklch(0.45 ${p.chroma * 2.5} ${p.hue})` }}
                    className="h-2.5 w-2.5 rounded-full"
                  />
                  <span>{p.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <div className="flex justify-between text-[10.5px] text-white/80">
              <span>Custom Hue</span>
              <span className="font-mono tabular-nums">{theme.containerHue}°</span>
            </div>
            <input
              type="range"
              min={0}
              max={360}
              value={theme.containerHue}
              onChange={(e) =>
                patchTheme({
                  containerHue: Number(e.target.value),
                  containerChroma: Math.max(0.035, theme.containerChroma),
                })
              }
              className="h-1.5 w-full cursor-pointer accent-[var(--accent-active)]"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[10.5px] text-white/80">
              <span>Glass Opacity</span>
              <span className="font-mono tabular-nums">
                {Math.round(theme.containerOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={90}
              value={Math.round(theme.containerOpacity * 100)}
              onChange={(e) =>
                patchTheme({ containerOpacity: Number(e.target.value) / 100 })
              }
              className="h-1.5 w-full cursor-pointer accent-[var(--accent-active)]"
            />
          </label>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-[10.5px] text-white/80">Accent Color</span>
          <div className="flex items-center gap-2">
            {ACCENT_PRESETS.map((a) => (
              <button
                key={a.label}
                type="button"
                title={a.label}
                onClick={() => patchTheme({ accentHue: a.hue })}
                style={{ background: `oklch(0.78 0.14 ${a.hue})` }}
                className={`h-4 w-4 cursor-pointer rounded-full transition-transform ${
                  theme.accentHue === a.hue
                    ? "scale-125 ring-2 ring-white"
                    : "opacity-80 hover:opacity-100"
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* 2. Clock Designs */}
      <section className="space-y-2.5 rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-3.5">
        <div className="flex items-center gap-2 font-semibold">
          <Clock className="h-4 w-4 text-sky-300" />
          <span>Desktop Clock Design</span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {CLOCK_DESIGNS.map((c) => {
            const active = (theme.clockDesign ?? "minimal-digital") === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => patchTheme({ clockDesign: c.id as ClockDesignId })}
                className={`flex cursor-pointer flex-col items-center justify-between gap-1.5 rounded-xl border p-2 text-center transition-all hover:-translate-y-0.5 ${
                  active
                    ? "border-[var(--accent-active)] bg-white/15 ring-1 ring-[var(--accent-active)]"
                    : "border-white/12 bg-white/5 hover:bg-white/10"
                }`}
              >
                <div className="flex h-7 items-center justify-center text-[10px] font-semibold text-white">
                  {c.id === "minimal-digital" && <span className="tabular-nums">10:34</span>}
                  {c.id === "stacked-hero" && (
                    <span className="flex flex-col leading-[0.9] font-bold">
                      <span>10</span>
                      <span className="text-[var(--accent-active)]">34</span>
                    </span>
                  )}
                  {c.id === "analog-glass" && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full border border-white/40 bg-white/10 text-[8px]">
                      ◔
                    </span>
                  )}
                  {c.id === "split-pill" && (
                    <span className="flex items-center gap-0.5">
                      <span className="rounded bg-white/15 px-1 text-[8px]">Thu</span>
                      <span className="rounded bg-white/25 px-1 text-[8px]">10:34</span>
                    </span>
                  )}
                  {c.id === "retro-matrix" && (
                    <span className="font-mono text-[9px] tracking-widest text-[var(--accent-active)]">
                      10:34
                    </span>
                  )}
                </div>
                <div className="text-[9.5px] font-medium leading-tight text-white/85">
                  {c.label}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Font Styles */}
      <section className="space-y-2.5 rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-3.5">
        <div className="flex items-center gap-2 font-semibold">
          <Type className="h-4 w-4 text-violet-300" />
          <span>Font Style</span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {FONT_STYLES.map((f) => {
            const active = (theme.fontStyle ?? "modern-sans") === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => patchTheme({ fontStyle: f.id as FontStyleId })}
                className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border p-2 text-center transition-all hover:-translate-y-0.5 ${
                  active
                    ? "border-[var(--accent-active)] bg-white/15 ring-1 ring-[var(--accent-active)]"
                    : "border-white/12 bg-white/5 hover:bg-white/10"
                }`}
              >
                <span style={{ fontFamily: f.fontFamily }} className="text-[14px] font-semibold text-white">
                  Aa 12
                </span>
                <span className="text-[9.5px] font-medium leading-tight text-white/85">
                  {f.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Still Desktop Wallpaper */}
      <section className="space-y-2.5 rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <Image className="h-4 w-4 text-amber-300" />
            <span>High-Quality Still Wallpaper</span>
          </div>
          <button
            type="button"
            onClick={() => void handlePickStill()}
            className="cursor-pointer rounded-lg bg-[var(--accent-active)] px-3 py-1 text-[10.5px] font-semibold text-[oklch(0.14_0.02_250)] hover:opacity-90"
          >
            Choose Image...
          </button>
        </div>
        <div className="truncate text-[10.5px] text-white/75">
          {stillPath
            ? `Applied: ${stillPath}`
            : "Select any .png, .jpg, or .webp image to set as your Windows 11 wallpaper."}
        </div>
      </section>

      {/* 3. Moving (Live) Wallpaper */}
      <section className="space-y-2.5 rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <Film className="h-4 w-4 text-emerald-300" />
            <span>Moving (Live) Wallpaper</span>
          </div>
          <div className="flex items-center gap-1.5">
            {liveActive && (
              <button
                type="button"
                onClick={() => void applyLiveWallpaper(false, liveSource)}
                className="flex cursor-pointer items-center gap-1 rounded-lg bg-red-500/25 px-2.5 py-1 text-[10.5px] font-medium text-red-100 hover:bg-red-500/35"
              >
                <Square className="h-3 w-3" />
                <span>Stop</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handlePickVideo()}
              className="cursor-pointer rounded-lg bg-white/15 px-3 py-1 text-[10.5px] font-semibold text-white hover:bg-white/25"
            >
              Choose Video (.mp4/.gif)...
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {LIVE_PRESETS.map((p) => {
            const active = liveActive && liveSource === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => void applyLiveWallpaper(true, p.id)}
                className={`cursor-pointer overflow-hidden rounded-xl border text-left transition-transform hover:-translate-y-0.5 ${
                  active
                    ? "border-[var(--accent-active)] ring-1 ring-[var(--accent-active)]"
                    : "border-white/15"
                }`}
              >
                <div style={{ background: p.preview }} className="h-12 w-full" />
                <div className="bg-black/30 px-2 py-1 text-[10px] font-medium text-white">
                  {p.label}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
