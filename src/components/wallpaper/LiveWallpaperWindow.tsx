import React, { useEffect, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

const LIVE_WALLPAPER_KV = "auradock_live_wallpaper_v1";

export const LiveWallpaperWindow: React.FC = () => {
  const [source, setSource] = useState<string>("preset:aurora");

  useEffect(() => {
    void invoke<string | null>("load_kv_state", { key: LIVE_WALLPAPER_KV })
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw) as { active?: boolean; source?: string };
          if (parsed.source) setSource(parsed.source);
        }
      })
      .catch(() => {});

    let unlisten: (() => void) | undefined;
    void listen<string>("live-wallpaper-updated", (event) => {
      if (event.payload) setSource(event.payload);
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      unlisten?.();
    };
  }, []);

  if (!source.startsWith("preset:")) {
    const isGif = source.toLowerCase().endsWith(".gif");
    const mediaUrl = convertFileSrc(source);
    if (isGif) {
      return (
        <main className="fixed inset-0 h-screen w-screen overflow-hidden bg-[oklch(0.12_0.01_250)]">
          <img src={mediaUrl} alt="" className="h-full w-full object-cover" />
        </main>
      );
    }
    return (
      <main className="fixed inset-0 h-screen w-screen overflow-hidden bg-[oklch(0.12_0.01_250)]">
        <video
          src={mediaUrl}
          autoPlay
          loop
          muted
          playsInline
          className="h-full w-full object-cover"
        />
      </main>
    );
  }

  const preset = source.replace("preset:", "");

  return (
    <main className="fixed inset-0 h-screen w-screen overflow-hidden bg-[oklch(0.11_0.015_250)]">
      {preset === "aurora" && (
        <div
          style={{
            background:
              "radial-gradient(circle at 20% 30%, oklch(0.38 0.14 210 / 0.55), transparent 55%), radial-gradient(circle at 80% 70%, oklch(0.34 0.14 155 / 0.45), transparent 55%), radial-gradient(circle at 50% 50%, oklch(0.24 0.08 255 / 0.6), oklch(0.10 0.015 250))",
          }}
          className="h-full w-full animate-[pulse_12s_ease-in-out_infinite]"
        />
      )}
      {preset === "topography" && (
        <div
          style={{
            background:
              "radial-gradient(circle at 75% 25%, oklch(0.42 0.14 45 / 0.48), transparent 52%), radial-gradient(circle at 25% 75%, oklch(0.36 0.12 195 / 0.45), transparent 55%), oklch(0.11 0.015 240)",
          }}
          className="h-full w-full animate-[pulse_14s_ease-in-out_infinite]"
        />
      )}
      {preset === "silk" && (
        <div
          style={{
            background:
              "radial-gradient(circle at 30% 60%, oklch(0.38 0.13 335 / 0.42), transparent 55%), radial-gradient(circle at 75% 30%, oklch(0.35 0.12 245 / 0.5), transparent 55%), oklch(0.11 0.015 260)",
          }}
          className="h-full w-full animate-[pulse_10s_ease-in-out_infinite]"
        />
      )}
    </main>
  );
};
