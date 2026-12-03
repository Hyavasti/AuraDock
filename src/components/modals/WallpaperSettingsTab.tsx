import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Film, Image, Square } from "lucide-react";

const LIVE_WALLPAPER_KV = "auradock_live_wallpaper_v1";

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

export const WallpaperSettingsTab: React.FC = () => {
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

  const handlePickStill = async () => {
    try {
      const path = await invoke<string | null>("pick_wallpaper_file", { kind: "image" });
      if (!path) return;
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

      {/* Still Desktop Wallpaper */}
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

      {/* Moving (Live) Wallpaper */}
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
