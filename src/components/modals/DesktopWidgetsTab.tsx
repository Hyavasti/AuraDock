import React, { useEffect, useState } from "react";
import { Calendar, CloudSun, Grid, Lock, RotateCcw, StickyNote, Unlock } from "lucide-react";
import { useDesktopWidgetsStore } from "../../store/useDesktopWidgetsStore";
import type { DesktopWidgetId } from "../../types/desktopWidgets";
import { DesktopCalendarWidget } from "../wallpaper/widgets/DesktopCalendarWidget";
import { DesktopWeatherWidget } from "../wallpaper/widgets/DesktopWeatherWidget";
import { DesktopNotesWidget } from "../wallpaper/widgets/DesktopNotesWidget";

type DesktopWidgetCardId = Exclude<DesktopWidgetId, "clock">;

const WIDGET_META: {
  id: DesktopWidgetCardId;
  label: string;
  description: string;
  icon: React.FC<{ className?: string }>;
  styles: { id: string; label: string }[];
}[] = [
  {
    id: "calendar",
    label: "Desktop Calendar",
    description: "Interactive monthly grid & upcoming SQLite agenda",
    icon: Calendar,
    styles: [
      { id: "compact-agenda", label: "Compact Agenda" },
      { id: "monthly-grid", label: "Monthly Grid" },
      { id: "full-planner", label: "Full Planner" },
    ],
  },
  {
    id: "weather",
    label: "Desktop Weather",
    description: "Live weather conditions & multi-day outlook",
    icon: CloudSun,
    styles: [
      { id: "compact-pill", label: "Compact Pill" },
      { id: "detailed-card", label: "Detailed Card" },
      { id: "maximized-forecast", label: "Forecast Board" },
    ],
  },
  {
    id: "notes",
    label: "Desktop Notes",
    description: "Sticky scratchpad & interactive checklist on desktop",
    icon: StickyNote,
    styles: [
      { id: "sticky-card", label: "Sticky Card" },
      { id: "checklist-board", label: "Checklist" },
      { id: "maximized-board", label: "Note Board" },
    ],
  },
];

export const DesktopWidgetsTab: React.FC = () => {
  const {
    widgets,
    hydrateDesktopWidgets,
    updateDesktopWidget,
    resetWidgetPosition,
  } = useDesktopWidgetsStore();

  const [previewStyles, setPreviewStyles] = useState<Partial<Record<DesktopWidgetCardId, string>>>({});

  useEffect(() => {
    void hydrateDesktopWidgets();
  }, [hydrateDesktopWidgets]);

  return (
    <div className="space-y-3 text-[11.5px] text-white">
      <div className="rounded-xl border border-white/12 bg-white/5 px-3 py-2 text-[10.5px] text-white/75">
        Hover or click any style below to preview the widget live before pinning it onto your desktop. (Clock designs are in the <span className="font-semibold text-white">Clocks</span> tab.)
      </div>

      {WIDGET_META.map((meta) => {
        const cfg = widgets[meta.id];
        const Icon = meta.icon;
        const activePreviewStyle = previewStyles[meta.id] ?? cfg.style;
        const previewConfig = { ...cfg, style: activePreviewStyle, sizeMode: "compact" as const };

        return (
          <section
            key={meta.id}
            className="space-y-2.5 rounded-2xl border border-white/15 bg-[oklch(0.16_0.015_250_/_0.52)] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon className="h-4 w-4 text-[var(--accent-active)]" />
                <div>
                  <div className="font-semibold text-white">{meta.label}</div>
                  <div className="text-[10px] text-white/60">{meta.description}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  void updateDesktopWidget(meta.id, {
                    enabled: !cfg.enabled,
                    style: activePreviewStyle,
                  })
                }
                className={`cursor-pointer rounded-lg px-3 py-1 text-[10.5px] font-semibold transition-colors ${
                  cfg.enabled
                    ? "bg-[var(--accent-active)] text-black"
                    : "bg-white/15 text-white hover:bg-white/25"
                }`}
              >
                {cfg.enabled ? "Pinned" : "Pin to Desktop"}
              </button>
            </div>

            {/* Style Selector (always visible so users can preview before enabling) */}
            <div className="flex flex-wrap gap-1.5">
              {meta.styles.map((st) => {
                const isApplied = cfg.style === st.id;
                const isPreviewing = activePreviewStyle === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onMouseEnter={() =>
                      setPreviewStyles((prev) => ({ ...prev, [meta.id]: st.id }))
                    }
                    onClick={() => {
                      setPreviewStyles((prev) => ({ ...prev, [meta.id]: st.id }));
                      void updateDesktopWidget(meta.id, { style: st.id });
                    }}
                    className={`cursor-pointer rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${
                      isApplied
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

            {/* Live Widget Preview */}
            <div
              style={{
                background: `oklch(0.16 0.015 250 / ${cfg.opacity.toFixed(2)})`,
                border: "1px solid oklch(1 0 0 / 0.14)",
              }}
              className="pointer-events-none max-h-48 overflow-hidden rounded-xl p-3 shadow-inner backdrop-blur-xl"
            >
              <div className="mb-1.5 text-[9.5px] font-medium uppercase tracking-wider text-white/45">
                Preview • {meta.styles.find((s) => s.id === activePreviewStyle)?.label}
              </div>
              {meta.id === "calendar" && <DesktopCalendarWidget config={previewConfig} />}
              {meta.id === "weather" && <DesktopWeatherWidget config={previewConfig} />}
              {meta.id === "notes" && <DesktopNotesWidget config={previewConfig} />}
            </div>

            {cfg.enabled && (
              <div className="space-y-2 border-t border-white/10 pt-2">
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    title={cfg.locked ? "Unlock position" : "Lock position"}
                    onClick={() =>
                      void updateDesktopWidget(meta.id, { locked: !cfg.locked })
                    }
                    className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[10px] ${
                      cfg.locked
                        ? "border-[var(--accent-active)] bg-white/15 text-white"
                        : "border-white/12 bg-white/6 text-white/75"
                    }`}
                  >
                    {cfg.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    <span>{cfg.locked ? "Locked" : "Unlocked"}</span>
                  </button>

                  <button
                    type="button"
                    title="Snap to 16px grid"
                    onClick={() =>
                      void updateDesktopWidget(meta.id, { snapToGrid: !cfg.snapToGrid })
                    }
                    className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[10px] ${
                      cfg.snapToGrid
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
                    onClick={() => void resetWidgetPosition(meta.id)}
                    className="cursor-pointer rounded-lg border border-white/12 bg-white/6 p-1 text-white/75 hover:bg-white/15 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>

                {/* Opacity Slider */}
                <label className="flex items-center gap-3 text-[10.5px] text-white/80">
                  <span className="w-20 shrink-0">Glass Opacity</span>
                  <input
                    type="range"
                    min={20}
                    max={92}
                    value={Math.round(cfg.opacity * 100)}
                    onChange={(e) =>
                      void updateDesktopWidget(meta.id, {
                        opacity: Number(e.target.value) / 100,
                      })
                    }
                    className="h-1.5 flex-1 cursor-pointer accent-[var(--accent-active)]"
                  />
                  <span className="w-9 text-right font-mono tabular-nums">
                    {Math.round(cfg.opacity * 100)}%
                  </span>
                </label>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
