import React from "react";
import { Clock, Type } from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import { CLOCK_DESIGNS, DEFAULT_THEME, FONT_STYLES } from "../../utils/applyThemeTokens";
import type { ClockDesignId, DockThemeSettings, FontStyleId } from "../../types/dock";

export const TypographySettingsTab: React.FC = () => {
  const settings = useDockStore((s) => s.settings);
  const updateSettings = useDockStore((s) => s.updateSettings);
  const theme: DockThemeSettings = settings.theme ?? DEFAULT_THEME;

  const patchTheme = (partial: Partial<DockThemeSettings>) => {
    updateSettings({ theme: { ...theme, ...partial } });
  };

  return (
    <div className="space-y-4 text-[11.5px] text-white">
      {/* Top-Bar Clock Designs */}
      <section className="space-y-2.5 rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-3.5">
        <div className="flex items-center gap-2 font-semibold">
          <Clock className="h-4 w-4 text-sky-300" />
          <span>Top-Bar Clock Design</span>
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

      {/* Global Font Styles */}
      <section className="space-y-2.5 rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-3.5">
        <div className="flex items-center gap-2 font-semibold">
          <Type className="h-4 w-4 text-violet-300" />
          <span>Global Font Style</span>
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
                <span
                  style={{ fontFamily: f.fontFamily }}
                  className="text-[14px] font-semibold text-white"
                >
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
    </div>
  );
};
