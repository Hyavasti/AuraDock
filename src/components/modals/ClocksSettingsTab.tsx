import React, { useEffect, useState } from "react";
import { Check, Clock, Grid, Lock, RotateCcw, Unlock } from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import { useDesktopWidgetsStore } from "../../store/useDesktopWidgetsStore";
import { CLOCK_DESIGNS, DEFAULT_THEME } from "../../utils/applyThemeTokens";
import type { ClockDesignId, DockThemeSettings } from "../../types/dock";
import { ClockIslandDisplay } from "../header/ClockIslandDisplay";
import { DesktopClockWidget } from "../wallpaper/widgets/DesktopClockWidget";

const DESKTOP_CLOCK_STYLES: { id: string; label: string }[] = [
  { id: "flip-clock", label: "Flip Clock" },
  { id: "minimal-typography", label: "Minimal Type" },
  { id: "analog-dial", label: "Analog Dial" },
  { id: "glass-ring", label: "Glass Ring" },
  { id: "world-trio", label: "World Trio" },
  { id: "neon-cyber", label: "Neon Cyber" },
  { id: "vertical-stack", label: "Vertical Stack" },
  { id: "binary-dots", label: "Binary Dots" },
  { id: "editorial-serif", label: "Editorial Serif" },
];

export const ClocksSettingsTab: React.FC = () => {
  const settings = useDockStore((s) => s.settings);
  const updateSettings = useDockStore((s) => s.updateSettings);
  const theme: DockThemeSettings = settings.theme ?? DEFAULT_THEME;

  const {
    widgets,
    hydrateDesktopWidgets,
    updateDesktopWidget,
    resetWidgetPosition,
  } = useDesktopWidgetsStore();

  const desktopClock = widgets.clock;
  const [previewIslandClock, setPreviewIslandClock] = useState<ClockDesignId>(
    theme.clockDesign ?? "minimal-digital"
  );
  const [previewDesktopStyle, setPreviewDesktopStyle] = useState<string>(
    desktopClock.style || "minimal-typography"
  );

  useEffect(() => {
    void hydrateDesktopWidgets();
  }, [hydrateDesktopWidgets]);

  useEffect(() => {
    setPreviewDesktopStyle(desktopClock.style || "minimal-typography");
  }, [desktopClock.style]);

  const appliedIsland = theme.clockDesign ?? "minimal-digital";

  return (
    <div className="space-y-4 text-[11.5px] text-white">
      {/* 1. Top-Bar Island Clock */}
      <section className="space-y-3 rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <Clock className="h-4 w-4 text-sky-300" />
            <span>Top-Bar Island Clock</span>
          </div>
          {previewIslandClock !== appliedIsland && (
            <button
              type="button"
              onClick={() =>
                updateSettings({ theme: { ...theme, clockDesign: previewIslandClock } })
              }
              className="flex cursor-pointer items-center gap-1 rounded-lg bg-[var(--accent-active)] px-2.5 py-1 text-[10.5px] font-semibold text-black hover:opacity-90"
            >
              <Check className="h-3 w-3" />
              <span>Apply to Island</span>
            </button>
          )}
        </div>

        {/* Live Island Preview Stage */}
        <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-white/55">
            Live Preview
          </span>
          <div
            style={{
              background: "var(--surface-dock)",
              border: "1px solid oklch(1 0 0 / 0.14)",
            }}
            className="flex h-8 items-center rounded-full px-2.5 shadow-lg backdrop-blur-xl"
          >
            <ClockIslandDisplay design={previewIslandClock} weatherTemp={28} />
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {CLOCK_DESIGNS.map((c) => {
            const isPreviewing = previewIslandClock === c.id;
            const isApplied = appliedIsland === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setPreviewIslandClock(c.id);
                  updateSettings({ theme: { ...theme, clockDesign: c.id } });
                }}
                onMouseEnter={() => setPreviewIslandClock(c.id)}
                className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border p-2 text-center transition-all ${
                  isApplied
                    ? "border-[var(--accent-active)] bg-white/15 ring-1 ring-[var(--accent-active)]"
                    : isPreviewing
                      ? "border-white/35 bg-white/10"
                      : "border-white/12 bg-white/5 hover:bg-white/10"
                }`}
              >
                <span className="text-[10px] font-semibold text-white">{c.label}</span>
                <span className="text-[9px] text-white/55">{c.description}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Desktop Clock Widget */}
      <section className="space-y-3 rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <Clock className="h-4 w-4 text-emerald-300" />
            <div>
              <div>Desktop Clock Widget</div>
              <div className="text-[10px] font-normal text-white/60">
                Preview styles below before pinning onto your wallpaper
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              void updateDesktopWidget("clock", {
                enabled: !desktopClock.enabled,
                style: previewDesktopStyle,
              })
            }
            className={`cursor-pointer rounded-lg px-3 py-1 text-[10.5px] font-semibold transition-colors ${
              desktopClock.enabled
                ? "bg-[var(--accent-active)] text-black"
                : "bg-white/15 text-white hover:bg-white/25"
            }`}
          >
            {desktopClock.enabled ? "Pinned on Desktop" : "Pin to Desktop"}
          </button>
        </div>

        {/* Live Desktop Clock Preview */}
        <div
          style={{
            background: `oklch(0.16 0.015 250 / ${desktopClock.opacity.toFixed(2)})`,
            border: "1px solid oklch(1 0 0 / 0.14)",
          }}
          className="relative flex h-32 items-center justify-center overflow-hidden rounded-2xl p-3 shadow-inner backdrop-blur-xl"
        >
          <span className="absolute top-2 left-3 text-[9.5px] font-medium uppercase tracking-wider text-white/45">
            Preview • {DESKTOP_CLOCK_STYLES.find((s) => s.id === previewDesktopStyle)?.label}
          </span>
          <DesktopClockWidget
            config={{ ...desktopClock, style: previewDesktopStyle }}
          />
        </div>

        {/* Style Grid */}
        <div className="flex flex-wrap gap-1.5">
          {DESKTOP_CLOCK_STYLES.map((st) => {
            const isSelected = desktopClock.style === st.id;
            const isPreviewing = previewDesktopStyle === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onMouseEnter={() => setPreviewDesktopStyle(st.id)}
                onClick={() => {
                  setPreviewDesktopStyle(st.id);
                  void updateDesktopWidget("clock", { style: st.id });
                }}
                className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[10px] font-medium transition-colors ${
                  isSelected
                    ? "border-[var(--accent-active)] bg-white/15 text-white"
                    : isPreviewing
                      ? "border-white/35 bg-white/10 text-white"
                      : "border-white/12 bg-white/6 text-white/75 hover:bg-white/12"
                }`}
              >
                {st.label}
              </button>
            );
          })}
        </div>

        {desktopClock.enabled && (
          <div className="space-y-2 border-t border-white/10 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="flex flex-1 items-center gap-2 text-[10.5px] text-white/80">
                <span className="shrink-0">Opacity</span>
                <input
                  type="range"
                  min={20}
                  max={92}
                  value={Math.round(desktopClock.opacity * 100)}
                  onChange={(e) =>
                    void updateDesktopWidget("clock", {
                      opacity: Number(e.target.value) / 100,
                    })
                  }
                  className="h-1.5 flex-1 cursor-pointer accent-[var(--accent-active)]"
                />
                <span className="w-8 text-right font-mono tabular-nums">
                  {Math.round(desktopClock.opacity * 100)}%
                </span>
              </label>

              <button
                type="button"
                onClick={() =>
                  void updateDesktopWidget("clock", { locked: !desktopClock.locked })
                }
                className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[10px] ${
                  desktopClock.locked
                    ? "border-[var(--accent-active)] bg-white/15 text-white"
                    : "border-white/12 bg-white/6 text-white/75"
                }`}
              >
                {desktopClock.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                <span>{desktopClock.locked ? "Locked" : "Unlocked"}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void updateDesktopWidget("clock", { snapToGrid: !desktopClock.snapToGrid })
                }
                className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[10px] ${
                  desktopClock.snapToGrid
                    ? "border-[var(--accent-active)] bg-white/15 text-white"
                    : "border-white/12 bg-white/6 text-white/75"
                }`}
              >
                <Grid className="h-3 w-3" />
                <span>Snap</span>
              </button>

              <button
                type="button"
                title="Reset position & size"
                onClick={() => void resetWidgetPosition("clock")}
                className="cursor-pointer rounded-lg border border-white/12 bg-white/6 p-1 text-white/75 hover:bg-white/15 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
