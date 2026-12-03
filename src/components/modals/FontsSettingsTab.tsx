import React from "react";
import { Type } from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import { DEFAULT_THEME, FONT_STYLES } from "../../utils/applyThemeTokens";
import type { DockThemeSettings, FontStyleId } from "../../types/dock";

export const FontsSettingsTab: React.FC = () => {
  const settings = useDockStore((s) => s.settings);
  const updateSettings = useDockStore((s) => s.updateSettings);
  const theme: DockThemeSettings = settings.theme ?? DEFAULT_THEME;
  const activeFont = theme.fontStyle ?? "modern-sans";
  const activeMeta = FONT_STYLES.find((f) => f.id === activeFont) ?? FONT_STYLES[0];

  const patchTheme = (partial: Partial<DockThemeSettings>) => {
    updateSettings({ theme: { ...theme, ...partial } });
  };

  return (
    <div className="space-y-4 text-[11.5px] text-white">
      {/* Live Font Preview Banner */}
      <section className="rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <Type className="h-4 w-4 text-violet-300" />
            <span>Global Font Preview</span>
          </div>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/75">
            {activeMeta.label}
          </span>
        </div>
        <div
          style={{ fontFamily: activeMeta.fontFamily }}
          className="rounded-xl border border-white/10 bg-black/25 p-3.5"
        >
          <div className="text-lg font-semibold text-white">
            AuraDock • 10:34 AM
          </div>
          <div className="mt-1 text-xs text-white/70">
            The quick brown fox jumps over the lazy dog — 0123456789
          </div>
        </div>
      </section>

      {/* Font Picker */}
      <section className="space-y-2.5 rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-3.5">
        <div className="text-[11px] font-semibold text-white/90">
          Select Global Font Style
        </div>
        <div className="grid grid-cols-2 gap-2">
          {FONT_STYLES.map((f) => {
            const active = activeFont === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => patchTheme({ fontStyle: f.id as FontStyleId })}
                className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-all hover:-translate-y-0.5 ${
                  active
                    ? "border-[var(--accent-active)] bg-white/15 ring-1 ring-[var(--accent-active)]"
                    : "border-white/12 bg-white/5 hover:bg-white/10"
                }`}
              >
                <div>
                  <div className="text-[11px] font-semibold text-white">{f.label}</div>
                  <div className="text-[10px] text-white/60">{f.sample}</div>
                </div>
                <span
                  style={{ fontFamily: f.fontFamily }}
                  className="text-base font-semibold text-[var(--accent-active)]"
                >
                  Aa
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
