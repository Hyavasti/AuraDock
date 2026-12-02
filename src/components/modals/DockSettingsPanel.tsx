import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { useDockStore } from "../../store/useDockStore";
import { DockPosition } from "../../types/dock";

const ANCHOR_ROWS: { label: string; items: { value: DockPosition; short: string }[] }[] = [
  {
    label: "Top",
    items: [
      { value: "top-left", short: "Left" },
      { value: "top", short: "Center" },
      { value: "top-right", short: "Right" },
    ],
  },
  {
    label: "Bottom",
    items: [
      { value: "bottom-left", short: "Left" },
      { value: "bottom", short: "Center" },
      { value: "bottom-right", short: "Right" },
    ],
  },
  {
    label: "Left",
    items: [
      { value: "left-top", short: "Top" },
      { value: "left", short: "Center" },
      { value: "left-bottom", short: "Bottom" },
    ],
  },
  {
    label: "Right",
    items: [
      { value: "right-top", short: "Top" },
      { value: "right", short: "Center" },
      { value: "right-bottom", short: "Bottom" },
    ],
  },
];

interface NumericStepperProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  signed?: boolean;
  onChange: (nextValue: number) => void;
}

const NumericStepper: React.FC<NumericStepperProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = "px",
  signed = false,
  onChange,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [draft, setDraft] = useState(String(value));

  const inputRef = useRef<HTMLInputElement>(null);
  const holdTimer = useRef<number | null>(null);
  const repeatInterval = useRef<number | null>(null);
  const activeHintTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!isEditing) {
      setDraft(String(value));
    }
  }, [value, isEditing]);

  const stopHold = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    if (repeatInterval.current) window.clearInterval(repeatInterval.current);
    holdTimer.current = null;
    repeatInterval.current = null;
  };

  useEffect(() => {
    return () => {
      stopHold();
      if (activeHintTimer.current) window.clearTimeout(activeHintTimer.current);
    };
  }, []);

  const flashAdjustHint = () => {
    setIsAdjusting(true);
    if (activeHintTimer.current) window.clearTimeout(activeHintTimer.current);
    activeHintTimer.current = window.setTimeout(() => {
      setIsAdjusting(false);
    }, 1400);
  };

  const clampAndCommit = (raw: string) => {
    const parsed = Number.parseInt(raw.replace(/[^\d-]/g, ""), 10);
    if (!Number.isNaN(parsed)) {
      onChange(Math.max(min, Math.min(max, parsed)));
    }
    setIsEditing(false);
  };

  const startHold = (delta: number) => {
    const nextInitial = Math.max(min, Math.min(max, value + delta));
    if (nextInitial === value) {
      flashAdjustHint();
      return;
    }
    flashAdjustHint();
    onChange(nextInitial);
    stopHold();

    let current = nextInitial;
    holdTimer.current = window.setTimeout(() => {
      repeatInterval.current = window.setInterval(() => {
        const stepped = Math.max(min, Math.min(max, current + delta));
        if (stepped === current) {
          stopHold();
          return;
        }
        current = stepped;
        flashAdjustHint();
        onChange(current);
      }, 65);
    }, 300);
  };

  const formattedValue =
    signed && value > 0 ? `+${value}${unit}` : `${value}${unit}`;
  const showLimitNote = isEditing || isAdjusting;

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-[var(--text-secondary)]">{label}</span>

        <div
          className={`flex items-center gap-0.5 rounded-[9px] border bg-[oklch(0.15_0.01_250)] p-0.5 transition-colors ${
            showLimitNote
              ? "border-[var(--accent-active)]"
              : "border-[var(--border-hairline)]"
          }`}
        >
          <button
            type="button"
            disabled={value <= min}
            onMouseDown={() => startHold(-step)}
            onMouseUp={stopHold}
            onMouseLeave={stopHold}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              inputMode="numeric"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => clampAndCommit(draft)}
              onKeyDown={(e) => {
                if (e.key === "Enter") clampAndCommit(draft);
                if (e.key === "Escape") {
                  setDraft(String(value));
                  setIsEditing(false);
                }
              }}
              className="w-[54px] bg-transparent px-1 text-center text-[11px] font-medium tabular-nums text-[var(--text-primary)] outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraft(String(value));
                setIsEditing(true);
                window.setTimeout(() => {
                  inputRef.current?.focus();
                  inputRef.current?.select();
                }, 10);
              }}
              title="Click to type exact value"
              className="min-w-[54px] cursor-text px-1 text-center text-[11px] font-medium tabular-nums text-[var(--text-primary)] hover:text-[var(--accent-active)]"
            >
              {formattedValue}
            </button>
          )}

          <button
            type="button"
            disabled={value >= max}
            onMouseDown={() => startHold(step)}
            onMouseUp={stopHold}
            onMouseLeave={stopHold}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showLimitNote && (
        <span className="text-right text-[10px] tabular-nums text-[var(--accent-active)]">
          Limit: {signed && min > 0 ? `+${min}` : min}
          {unit} to {signed && max > 0 ? `+${max}` : max}
          {unit}
        </span>
      )}
    </div>
  );
};

interface DockSettingsPanelProps {
  onClose: () => void;
}

export const DockSettingsPanel: React.FC<DockSettingsPanelProps> = ({ onClose }) => {
  const settings = useDockStore((s) => s.settings);
  const updateSettings = useDockStore((s) => s.updateSettings);
  const setActiveModal = useDockStore((s) => s.setActiveModal);
  const importDesktopApps = useDockStore((s) => s.importDesktopApps);
  const [desktopImportNote, setDesktopImportNote] = useState<string | null>(null);

  const baseEdge = settings.position.split("-")[0];
  const alignPart = settings.position.split("-")[1];
  const isVertical = baseEdge === "left" || baseEdge === "right";
  const dockScale = settings.dockScale ?? 100;
  const headerScale = settings.headerScale ?? 100;
  const servicesScale = settings.servicesScale ?? 100;
  const mediaIslandScale = settings.mediaIslandScale ?? 100;
  const islandPositions = settings.islandPositions ?? {
    media: 50,
    services: 18,
    controls: 82,
  };

  const minAxis = alignPart === "left" || alignPart === "top" ? 0 : -120;
  const maxAxis = alignPart === "right" || alignPart === "bottom" ? 0 : 120;

  return (
    <>
      <div className="flex items-center justify-between border-b border-[var(--divider-hairline)] pb-2">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          Dock Preferences
        </span>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          Done
        </button>
      </div>

      <div className="mt-2.5 flex flex-col gap-2.5 text-xs">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-[var(--text-secondary)]">
            Dock Location (or drag dock background)
          </span>
          <div className="flex flex-col gap-1 rounded-[10px] bg-[oklch(0.15_0.01_250)] p-1.5">
            {ANCHOR_ROWS.map((row) => (
              <div key={row.label} className="grid grid-cols-4 items-center gap-1">
                <span className="pl-1 text-[10px] font-medium text-[var(--text-muted)]">
                  {row.label}
                </span>
                {row.items.map((item) => {
                  const active = settings.position === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() =>
                        updateSettings({
                          position: item.value,
                          axisOffset: 0,
                        })
                      }
                      className={`cursor-pointer rounded-[6px] py-1 text-[10px] font-medium transition-colors ${
                        active
                          ? "bg-[var(--accent-active)] text-[oklch(0.14_0.02_250)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--surface-pill-hover)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {item.short}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <NumericStepper
          label="Bottom Dock Size"
          value={dockScale}
          min={75}
          max={135}
          step={5}
          unit="%"
          onChange={(nextScale) => updateSettings({ dockScale: nextScale })}
        />

        <NumericStepper
          label="Now Playing Island"
          value={mediaIslandScale}
          min={75}
          max={135}
          step={5}
          unit="%"
          onChange={(nextScale) => updateSettings({ mediaIslandScale: nextScale })}
        />

        <NumericStepper
          label="Controls Island Size"
          value={headerScale}
          min={75}
          max={135}
          step={5}
          unit="%"
          onChange={(nextScale) => updateSettings({ headerScale: nextScale })}
        />

        <NumericStepper
          label="Services Island Size"
          value={servicesScale}
          min={75}
          max={135}
          step={5}
          unit="%"
          onChange={(nextScale) => updateSettings({ servicesScale: nextScale })}
        />

        <div className="flex flex-col gap-1.5 border-t border-[var(--divider-hairline)] pt-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[var(--text-secondary)]">
              Top Island Positions (or drag islands)
            </span>
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  islandPositions: { media: 50, services: 18, controls: 82 },
                })
              }
              className="cursor-pointer text-[10px] text-[var(--accent-active)] hover:underline"
            >
              Reset
            </button>
          </div>

          <NumericStepper
            label="Now Playing X"
            value={islandPositions.media}
            min={5}
            max={95}
            step={5}
            unit="%"
            onChange={(val) =>
              updateSettings({
                islandPositions: { ...islandPositions, media: val },
              })
            }
          />
          <NumericStepper
            label="Currency & Usage X"
            value={islandPositions.services}
            min={5}
            max={95}
            step={5}
            unit="%"
            onChange={(val) =>
              updateSettings({
                islandPositions: { ...islandPositions, services: val },
              })
            }
          />
          <NumericStepper
            label="Controls & Time X"
            value={islandPositions.controls}
            min={5}
            max={98}
            step={5}
            unit="%"
            onChange={(val) =>
              updateSettings({
                islandPositions: { ...islandPositions, controls: val },
              })
            }
          />
        </div>

        <NumericStepper
          label="Edge Distance"
          value={settings.edgeOffset}
          min={4}
          max={48}
          step={2}
          onChange={(edgeOffset) => updateSettings({ edgeOffset })}
        />

        <NumericStepper
          label={isVertical ? "Fine Vertical Offset" : "Fine Horizontal Offset"}
          value={settings.axisOffset}
          min={minAxis}
          max={maxAxis}
          step={5}
          signed
          onChange={(axisOffset) => updateSettings({ axisOffset })}
        />

        <NumericStepper
          label="Corner Radius"
          value={settings.cornerRadius}
          min={10}
          max={30}
          step={2}
          onChange={(cornerRadius) => updateSettings({ cornerRadius })}
        />

        <label className="flex cursor-pointer items-center justify-between pt-0.5 text-[11px] text-[var(--text-secondary)]">
          <span>Reserve Screen Space</span>
          <input
            type="checkbox"
            checked={settings.reserveAppBar}
            onChange={(e) =>
              updateSettings({ reserveAppBar: e.target.checked })
            }
          />
        </label>

        <div className="flex flex-col gap-1.5 border-t border-[var(--divider-hairline)] pt-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              void invoke("open_widget_gallery_window").catch(() => {
                setActiveModal("widgets");
              });
            }}
            className="w-full cursor-pointer rounded-[9px] border border-[var(--border-hairline)] bg-white/8 py-1.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-white/14"
          >
            Open Widget Gallery...
          </button>

          <button
            type="button"
            onClick={async () => {
              const count = await importDesktopApps();
              await invoke("set_hardware_toggle", {
                target: "desktopIcons",
                enabled: false,
              }).catch(() => {});
              setDesktopImportNote(
                count > 0
                  ? `Moved ${count} desktop app(s) to dock & hid desktop icons.`
                  : "Desktop apps synced & desktop icons hidden."
              );
            }}
            className="w-full cursor-pointer rounded-[9px] border border-[var(--border-hairline)] bg-white/8 py-1.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-white/14"
          >
            Move Desktop Apps to Dock & Clean Screen
          </button>
          {desktopImportNote && (
            <span className="text-center text-[10px] text-sky-300">
              {desktopImportNote}
            </span>
          )}
        </div>
      </div>
    </>
  );
};
