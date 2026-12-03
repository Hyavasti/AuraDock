import React from "react";
import { Palette, RotateCcw } from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import { DEFAULT_THEME } from "../../utils/applyThemeTokens";
import type { DockThemeSettings } from "../../types/dock";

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

export const ColorsSettingsTab: React.FC = () => {
  const settings = useDockStore((s) => s.settings);
  const updateSettings = useDockStore((s) => s.updateSettings);
  const theme: DockThemeSettings = settings.theme ?? DEFAULT_THEME;

  const patchTheme = (partial: Partial<DockThemeSettings>) => {
    updateSettings({ theme: { ...theme, ...partial } });
  };

  return (
    <div className="space-y-4 text-[11.5px] text-white">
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
    </div>
  );
};
